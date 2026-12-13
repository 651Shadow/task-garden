(() => {
  'use strict';

  const API_URL = 'api/tasks.php';
  const STORAGE_KEY = 'task_garden_tasks_v1';
  const CACHE_META_KEY = 'task_garden_cache_meta_v1';
  const THEME_KEY = 'task_garden_theme_v1';
  const AUTO_SYNC_MS = 4000;
  const Plants = window.TaskGardenPlants;

  const GARDEN_STAGES = [
    { min: 6, badge: 'Botanical Sanctuary', subtitle: '>full bloom achieved >certified /gdn/ master' },
    { min: 3, badge: 'Blooming Board', subtitle: '>catalog filling up nicely >based productivity' },
    { min: 1, badge: 'Sprouting Patch', subtitle: '>plants are sprouting >keep clearing threads to grow /gdn/' },
    { min: 0, badge: 'Seedling Bed', subtitle: '>complete a task on the left to sprout your first plant' }
  ];

  const SYNC_CLASSES = ['sync-pill--loading', 'sync-pill--synced', 'sync-pill--offline'];

  let tasks = [];
  let activeFilter = 'all';
  let searchQuery = '';
  let pendingDeleteId = null;
  let dbEngine = null;
  let cachedEtag = null;
  let isSyncing = false;
  let inFlightMutations = 0;
  const knownGrownIds = new Set();

  const byId = (id) => document.getElementById(id);

  const dom = {
    addForm: byId('addTaskForm'),
    taskTitle: byId('taskTitle'),
    taskCategory: byId('taskCategory'),
    taskPlant: byId('taskPlant'),
    taskPriority: byId('taskPriority'),
    taskNotes: byId('taskNotes'),
    selectedPlantLabel: byId('selectedPlantLabel'),
    taskList: byId('taskList'),
    taskEmptyState: byId('taskEmptyState'),
    taskSearch: byId('taskSearch'),
    filterButtons: document.querySelectorAll('[data-filter]'),
    clearCompletedBtn: byId('clearCompletedBtn'),

    statTotal: byId('statTotal'),
    statActive: byId('statActive'),
    statCompleted: byId('statCompleted'),
    statPercent: byId('statPercent'),
    statProgressBar: byId('statProgressBar'),

    gardenBed: byId('gardenBed'),
    gardenEmptyState: byId('gardenEmptyState'),
    gardenStageBadge: byId('gardenStageBadge'),
    gardenSubtitle: byId('gardenSubtitle'),
    gardenPlantSummary: byId('gardenPlantSummary'),
    gardenSpeciesSummary: byId('gardenSpeciesSummary'),
    gardenSun: byId('gardenSun'),

    syncStatusBadge: byId('syncStatusBadge'),
    syncStatusText: byId('syncStatusText'),
    syncNowBtn: byId('syncNowBtn'),
    themeToggleBtn: byId('themeToggleBtn'),

    editForm: byId('editTaskForm'),
    editTaskId: byId('editTaskId'),
    editTaskTitle: byId('editTaskTitle'),
    editTaskNotes: byId('editTaskNotes'),
    editTaskCategory: byId('editTaskCategory'),
    editTaskPlant: byId('editTaskPlant'),
    editTaskPriority: byId('editTaskPriority'),
    editTaskCompleted: byId('editTaskCompleted'),

    deleteTaskTitlePreview: byId('deleteTaskTitlePreview'),
    deletePlantWarning: byId('deletePlantWarning'),
    confirmDeleteBtn: byId('confirmDeleteBtn'),

    plantDetailIllustration: byId('plantDetailIllustration'),
    plantDetailSpecies: byId('plantDetailSpecies'),
    plantDetailTitle: byId('plantDetailModalLabel'),
    plantDetailNotes: byId('plantDetailNotes'),
    plantDetailMeta: byId('plantDetailMeta'),

    toastBody: byId('appToastBody')
  };

  const editModal = new bootstrap.Modal(byId('editTaskModal'));
  const deleteModal = new bootstrap.Modal(byId('deleteTaskModal'));
  const plantDetailModal = new bootstrap.Modal(byId('plantDetailModal'));
  const appToast = new bootstrap.Toast(byId('appToast'), { delay: 2600 });

  const findTask = (id) => tasks.find((t) => Number(t.id) === Number(id));
  const findTaskIndex = (id) => tasks.findIndex((t) => Number(t.id) === Number(id));

  function formatGreentext(text) {
    if (!text) return '';
    return text.startsWith('>') ? text : `>${text}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message) {
    dom.toastBody.textContent = message;
    appToast.show();
  }

  function setSyncState(state, detail) {
    dom.syncStatusBadge.classList.remove(...SYNC_CLASSES);
    const mode = state === 'synced' || state === 'offline' ? state : 'loading';
    dom.syncStatusBadge.classList.add(`sync-pill--${mode}`);

    if (detail) {
      dom.syncStatusText.textContent = detail;
    } else if (mode === 'synced') {
      dom.syncStatusText.textContent = `Synced (${(dbEngine || 'db').toUpperCase()}) · 4s`;
    } else if (mode === 'offline') {
      dom.syncStatusText.textContent = 'Offline (cached)';
    } else {
      dom.syncStatusText.textContent = 'Syncing…';
    }
  }

  function saveToLocalStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      localStorage.setItem(CACHE_META_KEY, JSON.stringify({
        etag: cachedEtag,
        engine: dbEngine,
        cachedAt: Date.now()
      }));
    } catch (err) {
      console.warn('localStorage write failed:', err);
    }
  }

  function loadFromLocalStorage() {
    try {
      const meta = JSON.parse(localStorage.getItem(CACHE_META_KEY) || '{}');
      if (meta && typeof meta === 'object') {
        cachedEtag = typeof meta.etag === 'string' ? meta.etag : null;
        dbEngine = typeof meta.engine === 'string' ? meta.engine : null;
      }
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async function apiRequest(method, body = null, query = '', extraHeaders = {}) {
    const options = {
      method,
      headers: { 'Content-Type': 'application/json', ...extraHeaders }
    };
    if (body !== null) {
      options.body = JSON.stringify(body);
    }
    const response = await fetch(`${API_URL}${query}`, options);
    if (response.status === 304) {
      return { ok: true, notModified: true };
    }
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.error || `Request failed (${response.status})`);
    }
    const etag = response.headers.get('ETag');
    if (etag) {
      cachedEtag = etag;
    }
    if (data.engine) {
      dbEngine = data.engine;
    }
    return data;
  }

  function commitLocalState() {
    saveToLocalStorage();
    renderAll();
  }

  async function syncWithServer({ pushLocalIfEmpty = false, silent = false, force = false } = {}) {
    if (isSyncing || inFlightMutations > 0) return;
    isSyncing = true;
    if (!silent) {
      setSyncState('loading', 'Syncing with database…');
    }

    try {
      const headers = !force && cachedEtag ? { 'If-None-Match': cachedEtag } : {};
      const data = await apiRequest('GET', null, '', headers);

      if (data.notModified) {
        setSyncState('synced');
        return;
      }

      const serverTasks = data.tasks || [];
      if (pushLocalIfEmpty && serverTasks.length === 0 && tasks.length > 0) {
        const created = await Promise.all(
          tasks.map((t) => apiRequest('POST', {
            title: t.title,
            notes: t.notes,
            category: t.category,
            plant_type: t.plant_type,
            priority: t.priority,
            completed: t.completed,
            completed_at: t.completed_at
          }))
        );
        tasks = created.map((res) => res.task);
        cachedEtag = null;
      } else {
        tasks = serverTasks;
      }

      setSyncState('synced');
      commitLocalState();
    } catch (err) {
      if (!silent) {
        console.warn('Database sync unavailable, using localStorage cache:', err);
      }
      setSyncState('offline');
      if (!silent) {
        renderAll();
      }
    } finally {
      isSyncing = false;
    }
  }

  async function createTask(payload) {
    inFlightMutations += 1;
    try {
      setSyncState('loading', 'Saving task…');
      const { task } = await apiRequest('POST', payload);
      tasks.unshift(task);
      cachedEtag = null;
      setSyncState('synced');
      commitLocalState();
      showToast(`Planted "${task.title}" in your task list.`);
    } catch {
      const now = new Date().toISOString();
      const localTask = {
        id: Date.now(),
        title: payload.title,
        notes: payload.notes || '',
        category: payload.category || 'Personal',
        plant_type: payload.plant_type || 'sunflower',
        priority: payload.priority || 'medium',
        completed: false,
        completed_at: null,
        created_at: now,
        updated_at: now
      };
      tasks.unshift(localTask);
      cachedEtag = null;
      setSyncState('offline', 'Saved locally (offline)');
      commitLocalState();
      showToast(`Saved "${localTask.title}" locally.`);
    } finally {
      inFlightMutations -= 1;
    }
  }

  async function updateTask(id, updates) {
    const idx = findTaskIndex(id);
    if (idx === -1) return;

    const previous = tasks[idx];
    const nextCompletedAt = updates.completed
      ? (previous.completed_at || new Date().toISOString())
      : (updates.completed === false ? null : previous.completed_at);

    tasks[idx] = {
      ...previous,
      ...updates,
      completed_at: nextCompletedAt,
      updated_at: new Date().toISOString()
    };
    cachedEtag = null;
    commitLocalState();

    inFlightMutations += 1;
    try {
      setSyncState('loading', 'Syncing update…');
      const { task } = await apiRequest('PUT', { id: Number(id), ...updates });
      const liveIdx = findTaskIndex(id);
      if (liveIdx !== -1) {
        tasks[liveIdx] = task;
      }
      setSyncState('synced');
      commitLocalState();
    } catch {
      setSyncState('offline', 'Updated locally (offline)');
    } finally {
      inFlightMutations -= 1;
    }
  }

  async function deleteTask(id) {
    const idx = findTaskIndex(id);
    if (idx === -1) return;

    const [removed] = tasks.splice(idx, 1);
    knownGrownIds.delete(Number(id));
    cachedEtag = null;
    commitLocalState();

    inFlightMutations += 1;
    try {
      setSyncState('loading', 'Removing task…');
      await apiRequest('DELETE', null, `?id=${encodeURIComponent(id)}`);
      setSyncState('synced');
      showToast(`Deleted "${removed.title}".`);
    } catch {
      setSyncState('offline', 'Deleted locally (offline)');
      showToast(`Removed "${removed.title}" locally.`);
    } finally {
      inFlightMutations -= 1;
    }
  }

  async function clearCompletedTasks() {
    const completed = tasks.filter((t) => t.completed);
    if (completed.length === 0) return;

    for (const t of completed) {
      knownGrownIds.delete(Number(t.id));
    }
    tasks = tasks.filter((t) => !t.completed);
    cachedEtag = null;
    commitLocalState();

    inFlightMutations += 1;
    try {
      setSyncState('loading', 'Pruning completed…');
      await apiRequest('DELETE', null, '?completed=1');
      setSyncState('synced');
      showToast(`Pruned ${completed.length} completed ${completed.length === 1 ? 'thread' : 'threads'}.`);
    } catch {
      setSyncState('offline', 'Pruned locally (offline)');
      showToast(`Pruned ${completed.length} completed locally.`);
    } finally {
      inFlightMutations -= 1;
    }
  }

  function renderStats() {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.completed).length;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

    dom.statTotal.textContent = String(total);
    dom.statActive.textContent = String(total - completed);
    dom.statCompleted.textContent = String(completed);
    dom.statPercent.textContent = `${percent}%`;
    dom.statProgressBar.style.width = `${percent}%`;
    dom.statProgressBar.parentElement.setAttribute('aria-valuenow', String(percent));
    dom.clearCompletedBtn.classList.toggle('d-none', completed === 0);
  }

  function getFilteredTasks() {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (activeFilter === 'active' && task.completed) return false;
      if (activeFilter === 'completed' && !task.completed) return false;
      if (!q) return true;
      return `${task.title} ${task.notes} ${task.category} ${task.plant_type}`.toLowerCase().includes(q);
    });
  }

  function renderTaskList() {
    const visibleTasks = getFilteredTasks();
    dom.taskList.innerHTML = '';

    if (visibleTasks.length === 0) {
      dom.taskEmptyState.classList.remove('d-none');
      return;
    }

    dom.taskEmptyState.classList.add('d-none');
    const fragment = document.createDocumentFragment();

    visibleTasks.forEach((task, index) => {
      const plantLabel = Plants.getLabel(task.plant_type);
      const priority = task.priority || 'medium';
      const formattedNotes = formatGreentext(task.notes);

      const item = document.createElement('article');
      item.className = `task-item${task.completed ? ' task-item--completed' : ''}`;
      item.dataset.taskId = String(task.id);
      item.innerHTML = `
        <div class="task-vote-rail">
          <span class="task-rank">${index + 1}</span>
          <button
            type="button"
            class="task-check-btn"
            data-action="toggle"
            data-id="${task.id}"
            title="${task.completed ? 'Uncomplete task' : 'Complete task & grow plant'}"
            aria-label="${task.completed ? 'Mark task as active' : 'Complete task and grow plant'}"
            aria-pressed="${task.completed ? 'true' : 'false'}"
          >
            ${task.completed ? '✓' : '▲'}
          </button>
        </div>
        <div class="task-body">
          <div class="post-header-line">
            <span class="post-subject">${escapeHtml(task.title)}</span>
            <span class="post-anon">Anonymous</span>
            <span class="post-no">No.${escapeHtml(task.id)}</span>
            <span class="post-tag">/${escapeHtml(task.category.toLowerCase())}/</span>
            <span class="post-tag post-tag--${escapeHtml(priority)}">[${escapeHtml(priority)}]</span>
            <span class="post-tag">[${escapeHtml(plantLabel)}]</span>
          </div>
          ${formattedNotes ? `<div class="post-comment">${escapeHtml(formattedNotes)}</div>` : ''}
          <div class="post-actions-row">
            <button type="button" class="btn btn-outline-primary btn-sm retro-action-btn" data-action="toggle" data-id="${task.id}">
              ${task.completed ? '[unplant]' : '[complete & grow]'}
            </button>
            <button type="button" class="btn btn-outline-secondary btn-sm retro-action-btn" data-action="edit" data-id="${task.id}" aria-label="Edit ${escapeHtml(task.title)}">
              [edit]
            </button>
            <button type="button" class="btn btn-outline-danger btn-sm retro-action-btn" data-action="delete" data-id="${task.id}" aria-label="Delete ${escapeHtml(task.title)}">
              [delete]
            </button>
          </div>
        </div>
      `;
      fragment.appendChild(item);
    });

    dom.taskList.appendChild(fragment);
  }

  function createPlantTile(task, alreadyGrown) {
    const taskId = Number(task.id);
    const plantLabel = Plants.getLabel(task.plant_type);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.plantTaskId = String(taskId);
    btn.dataset.plantType = task.plant_type;
    btn.title = `${task.title} (${plantLabel})`;
    btn.className = [
      'group relative flex flex-col items-center justify-end',
      'w-28 border border-[#B7C5D9] dark:border-[#373B41] bg-[#EEF2FF] dark:bg-[#1D1F21] px-2 pt-2 pb-1.5 text-center',
      'cursor-pointer transition-all duration-700 ease-out transform',
      'hover:-translate-y-1 hover:bg-white dark:hover:bg-[#32363C] hover:border-[#5F99CF] dark:hover:border-[#81A2BE]',
      alreadyGrown ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-50 translate-y-6'
    ].join(' ');

    btn.innerHTML = `
      <span class="self-end font-mono text-[10px] text-[#555] dark:text-[#969896]">No.${taskId}</span>
      <div class="transition-transform duration-500 ease-out group-hover:scale-105" data-plant-svg>
        ${Plants.svg(task.plant_type, 74)}
      </div>
      <span class="mt-1 w-full truncate text-[11px] font-bold text-[#0F0C5D] dark:text-[#B294BB]" data-plant-title>
        ${escapeHtml(task.title)}
      </span>
      <span class="font-mono text-[10px] font-bold text-[#117743] dark:text-[#5FD787]" data-plant-species>
        [${escapeHtml(plantLabel)}]
      </span>
    `;

    btn.addEventListener('click', () => openPlantDetailModal(taskId));
    return btn;
  }

  function renderGarden() {
    const completedTasks = tasks
      .filter((t) => t.completed)
      .sort((a, b) => String(a.completed_at || a.updated_at).localeCompare(String(b.completed_at || b.updated_at)));

    const count = completedTasks.length;
    const stage = GARDEN_STAGES.find((s) => count >= s.min);
    const uniqueSpecies = new Set(completedTasks.map((t) => t.plant_type)).size;

    dom.gardenStageBadge.textContent = stage.badge;
    dom.gardenSubtitle.textContent = stage.subtitle;
    dom.gardenPlantSummary.textContent = `${count} ${count === 1 ? 'plant' : 'plants'} thriving`;
    dom.gardenSpeciesSummary.textContent = count > 0
      ? `${uniqueSpecies} ${uniqueSpecies === 1 ? 'variety' : 'varieties'} grown`
      : `${Plants.count} varieties available`;

    dom.gardenSun.classList.toggle('scale-110', count >= 3 && count < 6);
    dom.gardenSun.classList.toggle('scale-125', count >= 6);
    dom.gardenEmptyState.classList.toggle('hidden', count > 0);
    dom.gardenBed.classList.toggle('hidden', count === 0);

    const currentIds = new Set(completedTasks.map((t) => Number(t.id)));
    for (const node of Array.from(dom.gardenBed.children)) {
      const nodeId = Number(node.dataset.plantTaskId);
      if (!currentIds.has(nodeId)) {
        node.remove();
        knownGrownIds.delete(nodeId);
      }
    }

    for (const task of completedTasks) {
      const taskId = Number(task.id);
      const plantLabel = Plants.getLabel(task.plant_type);
      const existing = dom.gardenBed.querySelector(`[data-plant-task-id="${taskId}"]`);

      if (!existing) {
        const alreadyGrown = knownGrownIds.has(taskId);
        const tile = createPlantTile(task, alreadyGrown);
        dom.gardenBed.appendChild(tile);

        if (!alreadyGrown) {
          knownGrownIds.add(taskId);
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              tile.classList.remove('opacity-0', 'scale-50', 'translate-y-6');
              tile.classList.add('opacity-100', 'scale-100', 'translate-y-0');
            });
          });
        }
        continue;
      }

      if (existing.dataset.plantType !== task.plant_type) {
        existing.querySelector('[data-plant-svg]').innerHTML = Plants.svg(task.plant_type, 74);
        existing.dataset.plantType = task.plant_type;
      }
      existing.querySelector('[data-plant-title]').textContent = task.title;
      existing.querySelector('[data-plant-species]').textContent = `[${plantLabel}]`;
      existing.title = `${task.title} (${plantLabel})`;
    }
  }

  function renderAll() {
    renderStats();
    renderTaskList();
    renderGarden();
  }

  function openEditModal(id) {
    const task = findTask(id);
    if (!task) return;

    dom.editTaskId.value = String(task.id);
    dom.editTaskTitle.value = task.title;
    dom.editTaskNotes.value = task.notes || '';
    dom.editTaskCategory.value = task.category || 'Personal';
    dom.editTaskPlant.value = task.plant_type || 'sunflower';
    dom.editTaskPriority.value = task.priority || 'medium';
    dom.editTaskCompleted.checked = Boolean(task.completed);
    dom.editForm.classList.remove('was-validated');
    editModal.show();
  }

  function openDeleteModal(id) {
    const task = findTask(id);
    if (!task) return;

    pendingDeleteId = Number(id);
    dom.deleteTaskTitlePreview.textContent = task.title;
    dom.deletePlantWarning.classList.toggle('d-none', !task.completed);
    deleteModal.show();
  }

  function openPlantDetailModal(id) {
    const task = findTask(id);
    if (!task) return;

    dom.plantDetailIllustration.innerHTML = Plants.svg(task.plant_type, 92);
    dom.plantDetailSpecies.textContent = Plants.getLabel(task.plant_type);
    dom.plantDetailTitle.textContent = task.title;
    dom.plantDetailNotes.textContent = formatGreentext(task.notes) || '>no comment posted for this thread';

    const completedDate = task.completed_at
      ? new Date(task.completed_at.replace(' ', 'T') + (task.completed_at.includes('T') ? '' : 'Z')).toLocaleString()
      : 'Just now';
    dom.plantDetailMeta.textContent = `${task.category} • Bloomed ${completedDate}`;
    plantDetailModal.show();
  }

  dom.taskPlant.addEventListener('change', () => {
    dom.selectedPlantLabel.textContent = Plants.getLabel(dom.taskPlant.value);
  });

  dom.addForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const title = dom.taskTitle.value.trim();
    if (!title) {
      dom.addForm.classList.add('was-validated');
      dom.taskTitle.focus();
      return;
    }

    dom.addForm.classList.remove('was-validated');
    const payload = {
      title,
      notes: dom.taskNotes.value.trim(),
      category: dom.taskCategory.value,
      plant_type: dom.taskPlant.value,
      priority: dom.taskPriority.value
    };

    dom.taskTitle.value = '';
    dom.taskNotes.value = '';
    await createTask(payload);
    dom.taskTitle.focus();
  });

  dom.taskList.addEventListener('click', async (event) => {
    const actionBtn = event.target.closest('[data-action]');
    if (!actionBtn) return;

    const id = Number(actionBtn.dataset.id);
    const task = findTask(id);
    if (!task) return;

    switch (actionBtn.dataset.action) {
      case 'toggle': {
        const nextCompleted = !task.completed;
        await updateTask(id, { completed: nextCompleted });
        showToast(nextCompleted
          ? `New ${Plants.getLabel(task.plant_type)} sprouted in your garden!`
          : `Moved "${task.title}" back to active tasks.`);
        break;
      }
      case 'edit':
        openEditModal(id);
        break;
      case 'delete':
        openDeleteModal(id);
        break;
    }
  });

  dom.editForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const title = dom.editTaskTitle.value.trim();
    if (!title) {
      dom.editForm.classList.add('was-validated');
      dom.editTaskTitle.focus();
      return;
    }

    const id = Number(dom.editTaskId.value);
    editModal.hide();
    await updateTask(id, {
      title,
      notes: dom.editTaskNotes.value.trim(),
      category: dom.editTaskCategory.value,
      plant_type: dom.editTaskPlant.value,
      priority: dom.editTaskPriority.value,
      completed: dom.editTaskCompleted.checked
    });
    showToast('Task updated.');
  });

  dom.confirmDeleteBtn.addEventListener('click', async () => {
    if (pendingDeleteId === null) return;
    const idToDelete = pendingDeleteId;
    pendingDeleteId = null;
    deleteModal.hide();
    await deleteTask(idToDelete);
  });

  dom.filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      dom.filterButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeFilter = btn.dataset.filter;
      renderTaskList();
    });
  });

  dom.taskSearch.addEventListener('input', (event) => {
    searchQuery = event.target.value;
    renderTaskList();
  });

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.toggleAttribute('data-theme', isDark);
    if (isDark) {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
    dom.themeToggleBtn.textContent = isDark ? '[light]' : '[dark]';
    dom.themeToggleBtn.setAttribute('aria-pressed', String(isDark));
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors in private mode.
    }
  }

  dom.clearCompletedBtn.addEventListener('click', clearCompletedTasks);
  dom.syncNowBtn.addEventListener('click', () => syncWithServer({ pushLocalIfEmpty: true, force: true }));
  dom.themeToggleBtn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      syncWithServer({ silent: true });
    }
  });

  setInterval(() => {
    if (!document.hidden) {
      syncWithServer({ silent: true });
    }
  }, AUTO_SYNC_MS);

  applyTheme(localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light');
  tasks = loadFromLocalStorage();
  tasks.filter((t) => t.completed).forEach((t) => knownGrownIds.add(Number(t.id)));
  renderAll();
  syncWithServer({ pushLocalIfEmpty: true });
})();
