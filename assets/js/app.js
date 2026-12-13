(() => {
  'use strict';

  const API_URL = 'api/tasks.php';
  const STORAGE_KEY = 'task_garden_tasks_v1';

  const PLANT_CATALOG = {
    sunflower: { label: 'Sunflower', accent: 'text-amber-700', pot: '#C86D51' },
    lavender:  { label: 'Lavender', accent: 'text-purple-700', pot: '#B96B5A' },
    tulip:     { label: 'Tulip', accent: 'text-rose-700', pot: '#C86D51' },
    fern:      { label: 'Emerald Fern', accent: 'text-emerald-700', pot: '#B56248' },
    bonsai:    { label: 'Blossom Bonsai', accent: 'text-pink-700', pot: '#6E4C3E' },
    cactus:    { label: 'Desert Cactus', accent: 'text-teal-700', pot: '#D27A58' }
  };

  // Application State
  let tasks = [];
  let activeFilter = 'all';
  let searchQuery = '';
  let pendingDeleteId = null;
  let knownGrownIds = new Set();
  let dbEngine = null;

  // DOM References
  const dom = {
    addForm: document.getElementById('addTaskForm'),
    taskTitle: document.getElementById('taskTitle'),
    taskCategory: document.getElementById('taskCategory'),
    taskPlant: document.getElementById('taskPlant'),
    taskPriority: document.getElementById('taskPriority'),
    taskNotes: document.getElementById('taskNotes'),
    selectedPlantLabel: document.getElementById('selectedPlantLabel'),
    taskList: document.getElementById('taskList'),
    taskEmptyState: document.getElementById('taskEmptyState'),
    taskSearch: document.getElementById('taskSearch'),
    filterButtons: document.querySelectorAll('[data-filter]'),
    clearCompletedBtn: document.getElementById('clearCompletedBtn'),

    // Stats
    statTotal: document.getElementById('statTotal'),
    statActive: document.getElementById('statActive'),
    statCompleted: document.getElementById('statCompleted'),
    statPercent: document.getElementById('statPercent'),
    statProgressBar: document.getElementById('statProgressBar'),

    // Garden
    gardenCanvas: document.getElementById('gardenCanvas'),
    gardenBed: document.getElementById('gardenBed'),
    gardenEmptyState: document.getElementById('gardenEmptyState'),
    gardenStageBadge: document.getElementById('gardenStageBadge'),
    gardenSubtitle: document.getElementById('gardenSubtitle'),
    gardenPlantSummary: document.getElementById('gardenPlantSummary'),
    gardenSpeciesSummary: document.getElementById('gardenSpeciesSummary'),
    gardenSun: document.getElementById('gardenSun'),

    // Sync
    syncStatusBadge: document.getElementById('syncStatusBadge'),
    syncStatusText: document.getElementById('syncStatusText'),
    syncNowBtn: document.getElementById('syncNowBtn'),

    // Edit Modal
    editModalEl: document.getElementById('editTaskModal'),
    editForm: document.getElementById('editTaskForm'),
    editTaskId: document.getElementById('editTaskId'),
    editTaskTitle: document.getElementById('editTaskTitle'),
    editTaskNotes: document.getElementById('editTaskNotes'),
    editTaskCategory: document.getElementById('editTaskCategory'),
    editTaskPlant: document.getElementById('editTaskPlant'),
    editTaskPriority: document.getElementById('editTaskPriority'),
    editTaskCompleted: document.getElementById('editTaskCompleted'),

    // Delete Modal
    deleteModalEl: document.getElementById('deleteTaskModal'),
    deleteTaskTitlePreview: document.getElementById('deleteTaskTitlePreview'),
    deletePlantWarning: document.getElementById('deletePlantWarning'),
    confirmDeleteBtn: document.getElementById('confirmDeleteBtn'),

    // Plant Detail Modal
    plantDetailModalEl: document.getElementById('plantDetailModal'),
    plantDetailIllustration: document.getElementById('plantDetailIllustration'),
    plantDetailSpecies: document.getElementById('plantDetailSpecies'),
    plantDetailTitle: document.getElementById('plantDetailModalLabel'),
    plantDetailNotes: document.getElementById('plantDetailNotes'),
    plantDetailMeta: document.getElementById('plantDetailMeta'),

    // Toast
    toastEl: document.getElementById('appToast'),
    toastBody: document.getElementById('appToastBody')
  };

  const editModal = new bootstrap.Modal(dom.editModalEl);
  const deleteModal = new bootstrap.Modal(dom.deleteModalEl);
  const plantDetailModal = new bootstrap.Modal(dom.plantDetailModalEl);
  const appToast = new bootstrap.Toast(dom.toastEl, { delay: 2600 });

  // ---------- Utility Helpers ----------

  function showToast(message) {
    dom.toastBody.textContent = message;
    appToast.show();
  }

  function setSyncState(state, detail) {
    dom.syncStatusBadge.classList.remove('sync-pill--loading', 'sync-pill--synced', 'sync-pill--offline');
    if (state === 'synced') {
      dom.syncStatusBadge.classList.add('sync-pill--synced');
      dom.syncStatusText.textContent = detail || 'Synced with DB';
    } else if (state === 'offline') {
      dom.syncStatusBadge.classList.add('sync-pill--offline');
      dom.syncStatusText.textContent = detail || 'Offline (localStorage)';
    } else {
      dom.syncStatusBadge.classList.add('sync-pill--loading');
      dom.syncStatusText.textContent = detail || 'Syncing…';
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getPlantInfo(type) {
    return PLANT_CATALOG[type] || PLANT_CATALOG.sunflower;
  }

  // ---------- localStorage Persistence ----------

  function saveToLocalStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch (err) {
      console.warn('localStorage write failed:', err);
    }
  }

  function loadFromLocalStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.warn('localStorage read failed:', err);
      return [];
    }
  }

  // ---------- AJAX API Sync ----------

  async function apiRequest(method, body = null, query = '') {
    const options = {
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (body !== null) {
      options.body = JSON.stringify(body);
    }
    const response = await fetch(`${API_URL}${query}`, options);
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.error || `Request failed (${response.status})`);
    }
    if (data.engine) {
      dbEngine = data.engine;
    }
    return data;
  }

  async function syncWithServer({ pushLocalIfEmpty = true } = {}) {
    setSyncState('loading', 'Syncing with database…');
    try {
      const data = await apiRequest('GET');
      const serverTasks = data.tasks || [];

      // If DB is empty but localStorage has unsynced tasks, push them up via AJAX
      if (pushLocalIfEmpty && serverTasks.length === 0 && tasks.length > 0) {
        const synced = [];
        for (const localTask of tasks) {
          const created = await apiRequest('POST', {
            title: localTask.title,
            notes: localTask.notes,
            category: localTask.category,
            plant_type: localTask.plant_type,
            priority: localTask.priority,
            completed: localTask.completed,
            completed_at: localTask.completed_at
          });
          synced.push(created.task);
        }
        tasks = synced;
      } else {
        tasks = serverTasks;
      }

      saveToLocalStorage();
      setSyncState('synced', `Synced (${(dbEngine || 'db').toUpperCase()})`);
      renderAll();
    } catch (err) {
      console.warn('Database sync unavailable, using localStorage:', err);
      setSyncState('offline', 'Offline (localStorage)');
      renderAll();
    }
  }

  // ---------- CRUD Operations ----------

  async function createTask(payload) {
    try {
      setSyncState('loading', 'Saving task…');
      const data = await apiRequest('POST', payload);
      tasks.unshift(data.task);
      saveToLocalStorage();
      setSyncState('synced', `Synced (${(dbEngine || 'db').toUpperCase()})`);
      renderAll();
      showToast(`Planted "${data.task.title}" in your task list.`);
    } catch (err) {
      // Fallback to localStorage-only mode when offline
      const localTask = {
        id: Date.now(),
        title: payload.title,
        notes: payload.notes || '',
        category: payload.category || 'Personal',
        plant_type: payload.plant_type || 'sunflower',
        priority: payload.priority || 'medium',
        completed: false,
        completed_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      tasks.unshift(localTask);
      saveToLocalStorage();
      setSyncState('offline', 'Saved locally (offline)');
      renderAll();
      showToast(`Saved "${localTask.title}" locally.`);
    }
  }

  async function updateTask(id, updates) {
    const idx = tasks.findIndex((t) => Number(t.id) === Number(id));
    if (idx === -1) return;

    const previous = { ...tasks[idx] };
    const optimistic = {
      ...previous,
      ...updates,
      completed_at: updates.completed
        ? (previous.completed_at || new Date().toISOString())
        : (updates.completed === false ? null : previous.completed_at),
      updated_at: new Date().toISOString()
    };

    tasks[idx] = optimistic;
    saveToLocalStorage();
    renderAll();

    try {
      setSyncState('loading', 'Syncing update…');
      const data = await apiRequest('PUT', { id: Number(id), ...updates });
      tasks[idx] = data.task;
      saveToLocalStorage();
      setSyncState('synced', `Synced (${(dbEngine || 'db').toUpperCase()})`);
      renderAll();
    } catch (err) {
      setSyncState('offline', 'Updated locally (offline)');
    }
  }

  async function deleteTask(id) {
    const idx = tasks.findIndex((t) => Number(t.id) === Number(id));
    if (idx === -1) return;

    const removed = tasks[idx];
    tasks.splice(idx, 1);
    knownGrownIds.delete(Number(id));
    saveToLocalStorage();
    renderAll();

    try {
      setSyncState('loading', 'Removing task…');
      await apiRequest('DELETE', { id: Number(id) }, `?id=${encodeURIComponent(id)}`);
      setSyncState('synced', `Synced (${(dbEngine || 'db').toUpperCase()})`);
      showToast(`Deleted "${removed.title}".`);
    } catch (err) {
      setSyncState('offline', 'Deleted locally (offline)');
      showToast(`Removed "${removed.title}" locally.`);
    }
  }

  async function clearCompletedTasks() {
    const completed = tasks.filter((t) => t.completed);
    if (completed.length === 0) return;

    for (const item of completed) {
      await deleteTask(item.id);
    }
  }

  // ---------- SVG Plant Illustrations ----------

  function getPlantSvg(plantType, size = 84) {
    const svgs = {
      sunflower: `
        <svg viewBox="0 0 100 110" width="${size}" height="${size}" aria-hidden="true">
          <path d="M50 80 L50 44" stroke="#2F6F4E" stroke-width="5" stroke-linecap="round"/>
          <path d="M50 66 C38 62 34 52 38 48 C46 50 50 58 50 66 Z" fill="#4E9A6F"/>
          <path d="M50 60 C62 56 66 46 62 42 C54 44 50 52 50 60 Z" fill="#3B825B"/>
          <g transform="translate(50 32)">
            <ellipse cx="0" cy="-16" rx="5.5" ry="11" fill="#F5B82E"/>
            <ellipse cx="0" cy="16" rx="5.5" ry="11" fill="#F5B82E"/>
            <ellipse cx="-16" cy="0" rx="11" ry="5.5" fill="#F5B82E"/>
            <ellipse cx="16" cy="0" rx="11" ry="5.5" fill="#F5B82E"/>
            <ellipse cx="-11" cy="-11" rx="5.5" ry="10" transform="rotate(-45 -11 -11)" fill="#FACC15"/>
            <ellipse cx="11" cy="-11" rx="5.5" ry="10" transform="rotate(45 11 -11)" fill="#FACC15"/>
            <ellipse cx="-11" cy="11" rx="5.5" ry="10" transform="rotate(45 -11 11)" fill="#FACC15"/>
            <ellipse cx="11" cy="11" rx="5.5" ry="10" transform="rotate(-45 11 11)" fill="#FACC15"/>
            <circle cx="0" cy="0" r="10.5" fill="#6B3E26"/>
            <circle cx="-3" cy="-2" r="1.5" fill="#A46B47"/>
            <circle cx="3" cy="2" r="1.5" fill="#A46B47"/>
            <circle cx="2" cy="-3" r="1.2" fill="#A46B47"/>
          </g>
          <path d="M31 78 H69 L63 104 H37 Z" fill="#C86D51"/>
          <rect x="27" y="74" width="46" height="8" rx="3" fill="#D97E62"/>
        </svg>`,

      lavender: `
        <svg viewBox="0 0 100 110" width="${size}" height="${size}" aria-hidden="true">
          <path d="M50 78 L50 30 M50 78 L36 38 M50 78 L64 38" stroke="#3E7C59" stroke-width="3.5" stroke-linecap="round"/>
          <g fill="#8B5CF6">
            <ellipse cx="50" cy="22" rx="4.5" ry="6"/>
            <ellipse cx="46" cy="30" rx="4" ry="5"/>
            <ellipse cx="54" cy="30" rx="4" ry="5"/>
            <ellipse cx="46" cy="39" rx="4" ry="5"/>
            <ellipse cx="54" cy="39" rx="4" ry="5"/>
          </g>
          <g fill="#A78BFA">
            <ellipse cx="35" cy="32" rx="3.8" ry="5"/>
            <ellipse cx="33" cy="41" rx="3.5" ry="4.8"/>
            <ellipse cx="39" cy="43" rx="3.5" ry="4.5"/>
            <ellipse cx="65" cy="32" rx="3.8" ry="5"/>
            <ellipse cx="67" cy="41" rx="3.5" ry="4.8"/>
            <ellipse cx="61" cy="43" rx="3.5" ry="4.5"/>
          </g>
          <path d="M31 78 H69 L63 104 H37 Z" fill="#B96B5A"/>
          <rect x="27" y="74" width="46" height="8" rx="3" fill="#CE7F6E"/>
        </svg>`,

      tulip: `
        <svg viewBox="0 0 100 110" width="${size}" height="${size}" aria-hidden="true">
          <path d="M50 78 L50 42" stroke="#2F6F4E" stroke-width="4.5" stroke-linecap="round"/>
          <path d="M49 74 C36 68 31 54 35 45 C42 52 46 62 49 74 Z" fill="#4E9A6F"/>
          <path d="M51 74 C64 68 69 54 65 45 C58 52 54 62 51 74 Z" fill="#3A805A"/>
          <path d="M35 34 C35 48 42 52 50 52 C58 52 65 48 65 34 C62 24 56 20 50 28 C44 20 38 24 35 34 Z" fill="#E11D48"/>
          <path d="M43 32 C43 44 46 50 50 50 C54 50 57 44 57 32 C55 21 50 18 50 18 C50 18 45 21 43 32 Z" fill="#FB7185"/>
          <path d="M31 78 H69 L63 104 H37 Z" fill="#C86D51"/>
          <rect x="27" y="74" width="46" height="8" rx="3" fill="#D97E62"/>
        </svg>`,

      fern: `
        <svg viewBox="0 0 100 110" width="${size}" height="${size}" aria-hidden="true">
          <path d="M50 78 C48 56 36 40 24 32" stroke="#234E3D" stroke-width="3.2" fill="none" stroke-linecap="round"/>
          <path d="M50 78 C52 56 64 40 76 32" stroke="#234E3D" stroke-width="3.2" fill="none" stroke-linecap="round"/>
          <path d="M50 78 C50 54 50 34 50 20" stroke="#2D6A4F" stroke-width="3.2" fill="none" stroke-linecap="round"/>
          <g fill="#40916C">
            <ellipse cx="38" cy="54" rx="9" ry="4" transform="rotate(-30 38 54)"/>
            <ellipse cx="31" cy="43" rx="8" ry="3.5" transform="rotate(-25 31 43)"/>
            <ellipse cx="62" cy="54" rx="9" ry="4" transform="rotate(30 62 54)"/>
            <ellipse cx="69" cy="43" rx="8" ry="3.5" transform="rotate(25 69 43)"/>
          </g>
          <g fill="#52B788">
            <ellipse cx="44" cy="40" rx="8" ry="3.5" transform="rotate(-20 44 40)"/>
            <ellipse cx="56" cy="40" rx="8" ry="3.5" transform="rotate(20 56 40)"/>
            <ellipse cx="45" cy="29" rx="7" ry="3.2" transform="rotate(-18 45 29)"/>
            <ellipse cx="55" cy="29" rx="7" ry="3.2" transform="rotate(18 55 29)"/>
            <circle cx="50" cy="20" r="4"/>
          </g>
          <path d="M31 78 H69 L63 104 H37 Z" fill="#B56248"/>
          <rect x="27" y="74" width="46" height="8" rx="3" fill="#CC775C"/>
        </svg>`,

      bonsai: `
        <svg viewBox="0 0 100 110" width="${size}" height="${size}" aria-hidden="true">
          <path d="M50 80 C49 67 42 62 45 50 C48 41 56 42 54 33" stroke="#6B4423" stroke-width="7" fill="none" stroke-linecap="round"/>
          <path d="M46 56 C38 54 34 49 32 45" stroke="#6B4423" stroke-width="4.5" fill="none" stroke-linecap="round"/>
          <circle cx="32" cy="42" r="11" fill="#F472B6"/>
          <circle cx="54" cy="30" r="14" fill="#F9A8D4"/>
          <circle cx="67" cy="38" r="11" fill="#F472B6"/>
          <circle cx="44" cy="34" r="10" fill="#FBCFE8"/>
          <circle cx="52" cy="27" r="3" fill="#FFF1F2"/>
          <circle cx="63" cy="36" r="2.5" fill="#FFF1F2"/>
          <rect x="24" y="78" width="52" height="19" rx="5" fill="#5C4033"/>
          <rect x="21" y="75" width="58" height="6" rx="3" fill="#735343"/>
        </svg>`,

      cactus: `
        <svg viewBox="0 0 100 110" width="${size}" height="${size}" aria-hidden="true">
          <rect x="41" y="28" width="18" height="50" rx="9" fill="#2F855A"/>
          <path d="M41 54 H32 C28 54 27 51 27 47 V40" stroke="#2F855A" stroke-width="9" fill="none" stroke-linecap="round"/>
          <path d="M59 46 H68 C72 46 73 43 73 39 V34" stroke="#38A169" stroke-width="9" fill="none" stroke-linecap="round"/>
          <circle cx="50" cy="25" r="5" fill="#F59E0B"/>
          <circle cx="46" cy="26" r="3.5" fill="#FBBF24"/>
          <circle cx="54" cy="26" r="3.5" fill="#FBBF24"/>
          <path d="M31 78 H69 L63 104 H37 Z" fill="#D27A58"/>
          <rect x="27" y="74" width="46" height="8" rx="3" fill="#E38D6B"/>
        </svg>`
    };

    return svgs[plantType] || svgs.sunflower;
  }

  // ---------- Rendering: Stats, Tasks & Virtual Garden ----------

  function renderStats() {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.completed).length;
    const active = total - completed;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

    dom.statTotal.textContent = String(total);
    dom.statActive.textContent = String(active);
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
      if (q) {
        const haystack = `${task.title} ${task.notes} ${task.category} ${task.plant_type}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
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
      const plantInfo = getPlantInfo(task.plant_type);
      const priorityClass = `post-tag--${task.priority || 'medium'}`;
      const item = document.createElement('article');
      item.className = `task-item${task.completed ? ' task-item--completed' : ''}`;
      item.dataset.taskId = String(task.id);

      const formattedNotes = task.notes
        ? (task.notes.startsWith('>') ? task.notes : `>${task.notes}`)
        : '';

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
            <span class="post-tag ${priorityClass}">[${escapeHtml(task.priority)}]</span>
            <span class="post-tag">[${escapeHtml(plantInfo.label)}]</span>
          </div>
          ${formattedNotes ? `<div class="post-comment">${escapeHtml(formattedNotes)}</div>` : ''}
          <div class="post-actions-row">
            <button
              type="button"
              class="btn btn-outline-primary btn-sm retro-action-btn"
              data-action="toggle"
              data-id="${task.id}"
            >
              ${task.completed ? '[unplant]' : '[complete & grow]'}
            </button>
            <button
              type="button"
              class="btn btn-outline-secondary btn-sm retro-action-btn"
              data-action="edit"
              data-id="${task.id}"
              aria-label="Edit ${escapeHtml(task.title)}"
            >
              [edit]
            </button>
            <button
              type="button"
              class="btn btn-outline-danger btn-sm retro-action-btn"
              data-action="delete"
              data-id="${task.id}"
              aria-label="Delete ${escapeHtml(task.title)}"
            >
              [delete]
            </button>
          </div>
        </div>
      `;

      fragment.appendChild(item);
    });

    dom.taskList.appendChild(fragment);
  }

  function renderGarden() {
    const completedTasks = tasks
      .filter((t) => t.completed)
      .sort((a, b) => String(a.completed_at || a.updated_at).localeCompare(String(b.completed_at || b.updated_at)));

    const count = completedTasks.length;

    // Update Garden Atmosphere & Stage Badge using Tailwind classes
    let stageLabel = 'Seedling Bed';
    let subtitle = '>complete a task on the left to sprout your first plant';
    if (count >= 1 && count < 3) {
      stageLabel = 'Sprouting Patch';
      subtitle = '>plants are sprouting >keep clearing threads to grow /gdn/';
    } else if (count >= 3 && count < 6) {
      stageLabel = 'Blooming Board';
      subtitle = '>catalog filling up nicely >based productivity';
    } else if (count >= 6) {
      stageLabel = 'Botanical Sanctuary';
      subtitle = '>full bloom achieved >certified /gdn/ master';
    }

    dom.gardenStageBadge.textContent = stageLabel;
    dom.gardenSubtitle.textContent = subtitle;
    dom.gardenPlantSummary.textContent = `${count} ${count === 1 ? 'plant' : 'plants'} thriving`;

    const uniqueSpecies = new Set(completedTasks.map((t) => t.plant_type)).size;
    dom.gardenSpeciesSummary.textContent = count > 0
      ? `${uniqueSpecies} ${uniqueSpecies === 1 ? 'variety' : 'varieties'} grown`
      : '6 varieties available';

    // Subtle sun scale transition via Tailwind classes
    dom.gardenSun.classList.toggle('scale-110', count >= 3);
    dom.gardenSun.classList.toggle('scale-125', count >= 6);

    dom.gardenEmptyState.classList.toggle('hidden', count > 0);
    dom.gardenBed.classList.toggle('hidden', count === 0);

    // Sync DOM nodes in #gardenBed so newly grown plants animate smoothly with Tailwind transitions
    const currentCompletedIds = new Set(completedTasks.map((t) => Number(t.id)));

    // Remove plants whose tasks were uncompleted or deleted
    for (const existingNode of Array.from(dom.gardenBed.children)) {
      const nodeId = Number(existingNode.dataset.plantTaskId);
      if (!currentCompletedIds.has(nodeId)) {
        existingNode.remove();
        knownGrownIds.delete(nodeId);
      }
    }

    // Add or update plants for completed tasks
    for (const task of completedTasks) {
      const taskId = Number(task.id);
      const plantInfo = getPlantInfo(task.plant_type);
      let plantBtn = dom.gardenBed.querySelector(`[data-plant-task-id="${taskId}"]`);

      if (!plantBtn) {
        plantBtn = document.createElement('button');
        plantBtn.type = 'button';
        plantBtn.dataset.plantTaskId = String(taskId);
        // Initial pre-growth state using Tailwind CSS utility classes & transitions (4chan catalog tile)
        plantBtn.className = [
          'group relative flex flex-col items-center justify-end',
          'w-28 border border-[#B7C5D9] bg-[#EEF2FF] px-2 pt-2 pb-1.5 text-center',
          'cursor-pointer',
          'transition-all duration-700 ease-out transform',
          'hover:-translate-y-1 hover:bg-white hover:border-[#5F99CF]',
          knownGrownIds.has(taskId)
            ? 'opacity-100 scale-100 translate-y-0'
            : 'opacity-0 scale-50 translate-y-6'
        ].join(' ');

        plantBtn.innerHTML = `
          <span class="self-end font-mono text-[10px] text-[#555]">No.${taskId}</span>
          <div class="transition-transform duration-500 ease-out group-hover:scale-105" data-plant-svg>
            ${getPlantSvg(task.plant_type, 74)}
          </div>
          <span class="mt-1 w-full truncate text-[11px] font-bold text-[#0F0C5D]" data-plant-title>
            ${escapeHtml(task.title)}
          </span>
          <span class="font-mono text-[10px] font-bold text-[#117743]" data-plant-species>
            [${escapeHtml(plantInfo.label)}]
          </span>
        `;

        plantBtn.addEventListener('click', () => openPlantDetailModal(taskId));
        dom.gardenBed.appendChild(plantBtn);

        if (!knownGrownIds.has(taskId)) {
          knownGrownIds.add(taskId);
          // Trigger Tailwind CSS growth transition on next animation frame
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              plantBtn.classList.remove('opacity-0', 'scale-50', 'translate-y-6');
              plantBtn.classList.add('opacity-100', 'scale-100', 'translate-y-0');
            });
          });
        }
      } else {
        // Update existing plant card if task title or plant species was edited
        const svgSlot = plantBtn.querySelector('[data-plant-svg]');
        const titleSlot = plantBtn.querySelector('[data-plant-title]');
        const speciesSlot = plantBtn.querySelector('[data-plant-species]');
        if (plantBtn.dataset.plantType !== task.plant_type) {
          svgSlot.innerHTML = getPlantSvg(task.plant_type, 74);
        }
        titleSlot.textContent = task.title;
        speciesSlot.textContent = `[${plantInfo.label}]`;
      }

      plantBtn.dataset.plantType = task.plant_type;
      plantBtn.title = `${task.title} (${plantInfo.label})`;
    }
  }

  function renderAll() {
    renderStats();
    renderTaskList();
    renderGarden();
  }

  // ---------- Modal Helpers ----------

  function openEditModal(id) {
    const task = tasks.find((t) => Number(t.id) === Number(id));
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
    const task = tasks.find((t) => Number(t.id) === Number(id));
    if (!task) return;

    pendingDeleteId = Number(id);
    dom.deleteTaskTitlePreview.textContent = task.title;
    dom.deletePlantWarning.classList.toggle('d-none', !task.completed);
    deleteModal.show();
  }

  function openPlantDetailModal(id) {
    const task = tasks.find((t) => Number(t.id) === Number(id));
    if (!task) return;

    const plantInfo = getPlantInfo(task.plant_type);
    dom.plantDetailIllustration.innerHTML = getPlantSvg(task.plant_type, 92);
    dom.plantDetailSpecies.textContent = plantInfo.label;
    dom.plantDetailTitle.textContent = task.title;
    dom.plantDetailNotes.textContent = task.notes
      ? (task.notes.startsWith('>') ? task.notes : `>${task.notes}`)
      : '>no comment posted for this thread';

    const completedDate = task.completed_at
      ? new Date(task.completed_at.replace(' ', 'T') + (task.completed_at.includes('T') ? '' : 'Z')).toLocaleString()
      : 'Just now';
    dom.plantDetailMeta.textContent = `${task.category} • Bloomed ${completedDate}`;
    plantDetailModal.show();
  }

  // ---------- Event Listeners ----------

  dom.taskPlant.addEventListener('change', () => {
    dom.selectedPlantLabel.textContent = getPlantInfo(dom.taskPlant.value).label;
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

    const action = actionBtn.dataset.action;
    const id = Number(actionBtn.dataset.id);
    const task = tasks.find((t) => Number(t.id) === id);
    if (!task) return;

    if (action === 'toggle') {
      const nextCompleted = !task.completed;
      await updateTask(id, { completed: nextCompleted });
      if (nextCompleted) {
        const plantInfo = getPlantInfo(task.plant_type);
        showToast(`New ${plantInfo.label} sprouted in your garden!`);
      } else {
        showToast(`Moved "${task.title}" back to active tasks.`);
      }
    } else if (action === 'edit') {
      openEditModal(id);
    } else if (action === 'delete') {
      openDeleteModal(id);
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

  dom.clearCompletedBtn.addEventListener('click', () => {
    clearCompletedTasks();
  });

  dom.syncNowBtn.addEventListener('click', () => {
    syncWithServer({ pushLocalIfEmpty: true });
  });

  // ---------- Initial Boot ----------

  function init() {
    // 1. Hydrate immediately from localStorage for instant render
    tasks = loadFromLocalStorage();
    for (const t of tasks) {
      if (t.completed) {
        knownGrownIds.add(Number(t.id));
      }
    }
    renderAll();

    // 2. Sync with PHP + Database backend via AJAX
    syncWithServer({ pushLocalIfEmpty: true });
  }

  init();
})();
