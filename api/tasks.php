<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/db.php';

const ALLOWED_PLANTS = ['sunflower', 'lavender', 'tulip', 'fern', 'bonsai', 'cactus'];
const ALLOWED_PRIORITIES = ['low', 'medium', 'high'];

function respond(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function get_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function normalize_task(array $row): array
{
    return [
        'id'           => (int) $row['id'],
        'title'        => (string) $row['title'],
        'notes'        => (string) ($row['notes'] ?? ''),
        'category'     => (string) ($row['category'] ?? 'Personal'),
        'plant_type'   => (string) ($row['plant_type'] ?? 'sunflower'),
        'priority'     => (string) ($row['priority'] ?? 'medium'),
        'completed'    => ((int) $row['completed']) === 1,
        'completed_at' => $row['completed_at'] ?: null,
        'created_at'   => (string) $row['created_at'],
        'updated_at'   => (string) $row['updated_at'],
    ];
}

function sanitize_plant(string $plant): string
{
    $clean = strtolower(trim($plant));
    return in_array($clean, ALLOWED_PLANTS, true) ? $clean : 'sunflower';
}

function sanitize_priority(string $priority): string
{
    $clean = strtolower(trim($priority));
    return in_array($clean, ALLOWED_PRIORITIES, true) ? $clean : 'medium';
}

try {
    ['pdo' => $pdo, 'engine' => $engine] = get_db_connection();
    $method = $_SERVER['REQUEST_METHOD'];
    $now = gmdate('Y-m-d H:i:s');

    if ($method === 'GET') {
        $stmt = $pdo->query('SELECT * FROM tasks ORDER BY completed ASC, id DESC');
        $rows = $stmt->fetchAll();
        $tasks = array_map('normalize_task', $rows);
        respond([
            'ok'     => true,
            'engine' => $engine,
            'tasks'  => $tasks,
        ]);
    }

    if ($method === 'POST') {
        $body = get_json_body();
        $title = trim((string) ($body['title'] ?? ''));
        if ($title === '') {
            respond(['ok' => false, 'error' => 'Task title is required.'], 400);
        }

        $notes     = trim((string) ($body['notes'] ?? ''));
        $category  = trim((string) ($body['category'] ?? 'Personal')) ?: 'Personal';
        $plantType = sanitize_plant((string) ($body['plant_type'] ?? 'sunflower'));
        $priority  = sanitize_priority((string) ($body['priority'] ?? 'medium'));
        $completed = !empty($body['completed']) ? 1 : 0;
        $completedAt = $completed ? ($body['completed_at'] ?? $now) : null;

        $stmt = $pdo->prepare(
            'INSERT INTO tasks (title, notes, category, plant_type, priority, completed, completed_at, created_at, updated_at)
             VALUES (:title, :notes, :category, :plant_type, :priority, :completed, :completed_at, :created_at, :updated_at)'
        );
        $stmt->execute([
            ':title'        => mb_substr($title, 0, 255),
            ':notes'        => mb_substr($notes, 0, 2000),
            ':category'     => mb_substr($category, 0, 50),
            ':plant_type'   => $plantType,
            ':priority'     => $priority,
            ':completed'    => $completed,
            ':completed_at' => $completedAt,
            ':created_at'   => $now,
            ':updated_at'   => $now,
        ]);

        $id = (int) $pdo->lastInsertId();
        $fetch = $pdo->prepare('SELECT * FROM tasks WHERE id = :id');
        $fetch->execute([':id' => $id]);
        $created = $fetch->fetch();

        respond([
            'ok'     => true,
            'engine' => $engine,
            'task'   => normalize_task($created),
        ], 201);
    }

    if ($method === 'PUT' || $method === 'PATCH') {
        $body = get_json_body();
        $id = (int) ($body['id'] ?? ($_GET['id'] ?? 0));
        if ($id <= 0) {
            respond(['ok' => false, 'error' => 'Valid task id is required.'], 400);
        }

        $existingStmt = $pdo->prepare('SELECT * FROM tasks WHERE id = :id');
        $existingStmt->execute([':id' => $id]);
        $existing = $existingStmt->fetch();
        if (!$existing) {
            respond(['ok' => false, 'error' => 'Task not found.'], 404);
        }

        $title = array_key_exists('title', $body)
            ? trim((string) $body['title'])
            : (string) $existing['title'];
        if ($title === '') {
            respond(['ok' => false, 'error' => 'Task title cannot be empty.'], 400);
        }

        $notes = array_key_exists('notes', $body)
            ? trim((string) $body['notes'])
            : (string) ($existing['notes'] ?? '');
        $category = array_key_exists('category', $body)
            ? (trim((string) $body['category']) ?: 'Personal')
            : (string) $existing['category'];
        $plantType = array_key_exists('plant_type', $body)
            ? sanitize_plant((string) $body['plant_type'])
            : (string) $existing['plant_type'];
        $priority = array_key_exists('priority', $body)
            ? sanitize_priority((string) $body['priority'])
            : (string) $existing['priority'];

        $wasCompleted = ((int) $existing['completed']) === 1;
        $completed = array_key_exists('completed', $body)
            ? (!empty($body['completed']) ? 1 : 0)
            : (int) $existing['completed'];

        $completedAt = $existing['completed_at'];
        if ($completed === 1 && !$wasCompleted) {
            $completedAt = $now;
        } elseif ($completed === 0) {
            $completedAt = null;
        }

        $stmt = $pdo->prepare(
            'UPDATE tasks
             SET title = :title,
                 notes = :notes,
                 category = :category,
                 plant_type = :plant_type,
                 priority = :priority,
                 completed = :completed,
                 completed_at = :completed_at,
                 updated_at = :updated_at
             WHERE id = :id'
        );
        $stmt->execute([
            ':title'        => mb_substr($title, 0, 255),
            ':notes'        => mb_substr($notes, 0, 2000),
            ':category'     => mb_substr($category, 0, 50),
            ':plant_type'   => $plantType,
            ':priority'     => $priority,
            ':completed'    => $completed,
            ':completed_at' => $completedAt,
            ':updated_at'   => $now,
            ':id'           => $id,
        ]);

        $fetch = $pdo->prepare('SELECT * FROM tasks WHERE id = :id');
        $fetch->execute([':id' => $id]);
        $updated = $fetch->fetch();

        respond([
            'ok'     => true,
            'engine' => $engine,
            'task'   => normalize_task($updated),
        ]);
    }

    if ($method === 'DELETE') {
        $body = get_json_body();
        $id = (int) ($_GET['id'] ?? ($body['id'] ?? 0));
        if ($id <= 0) {
            respond(['ok' => false, 'error' => 'Valid task id is required.'], 400);
        }

        $stmt = $pdo->prepare('DELETE FROM tasks WHERE id = :id');
        $stmt->execute([':id' => $id]);

        if ($stmt->rowCount() === 0) {
            respond(['ok' => false, 'error' => 'Task not found.'], 404);
        }

        respond([
            'ok'     => true,
            'engine' => $engine,
            'id'     => $id,
        ]);
    }

    respond(['ok' => false, 'error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    respond([
        'ok'    => false,
        'error' => 'Server error: ' . $e->getMessage(),
    ], 500);
}
