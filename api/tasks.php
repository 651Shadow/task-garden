<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, If-None-Match');
header('Access-Control-Expose-Headers: ETag');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/db.php';

const ALLOWED_PLANTS = ['sunflower', 'lavender', 'tulip', 'fern', 'bonsai', 'cactus'];
const ALLOWED_PRIORITIES = ['low', 'medium', 'high'];

function respond(array $payload, int $status = 200): never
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

function sanitize_enum(string $value, array $allowed, string $default): string
{
    $clean = strtolower(trim($value));
    return in_array($clean, $allowed, true) ? $clean : $default;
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

function fetch_task(PDO $pdo, int $id): ?array
{
    $stmt = $pdo->prepare('SELECT * FROM tasks WHERE id = :id');
    $stmt->execute([':id' => $id]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function extract_task_fields(array $body, string $now, ?array $existing = null): array
{
    $pick = static fn(string $key, mixed $default) => array_key_exists($key, $body)
        ? $body[$key]
        : ($existing[$key] ?? $default);

    $title = trim((string) $pick('title', ''));
    if ($title === '') {
        respond(['ok' => false, 'error' => 'Task title is required.'], 400);
    }

    $wasCompleted = $existing !== null && ((int) $existing['completed']) === 1;
    $completed = !empty($pick('completed', 0)) ? 1 : 0;

    if ($completed === 0) {
        $completedAt = null;
    } elseif ($wasCompleted) {
        $completedAt = $existing['completed_at'];
    } else {
        $completedAt = $body['completed_at'] ?? $now;
    }

    return [
        ':title'        => mb_substr($title, 0, 255),
        ':notes'        => mb_substr(trim((string) $pick('notes', '')), 0, 2000),
        ':category'     => mb_substr(trim((string) $pick('category', 'Personal')) ?: 'Personal', 0, 50),
        ':plant_type'   => sanitize_enum((string) $pick('plant_type', 'sunflower'), ALLOWED_PLANTS, 'sunflower'),
        ':priority'     => sanitize_enum((string) $pick('priority', 'medium'), ALLOWED_PRIORITIES, 'medium'),
        ':completed'    => $completed,
        ':completed_at' => $completedAt,
        ':updated_at'   => $now,
    ];
}

try {
    ['pdo' => $pdo, 'engine' => $engine] = get_db_connection();
    $method = $_SERVER['REQUEST_METHOD'];
    $now = gmdate('Y-m-d H:i:s');

    if ($method === 'GET') {
        $rows = $pdo->query('SELECT * FROM tasks ORDER BY completed ASC, id DESC')->fetchAll();
        $payload = ['ok' => true, 'engine' => $engine, 'tasks' => array_map('normalize_task', $rows)];
        $json = json_encode($payload, JSON_UNESCAPED_UNICODE);
        $etag = '"' . sha1((string) $json) . '"';

        header('Cache-Control: private, no-cache');
        header('ETag: ' . $etag);

        $clientTag = trim((string) ($_SERVER['HTTP_IF_NONE_MATCH'] ?? ''));
        if ($clientTag === $etag) {
            http_response_code(304);
            exit;
        }

        echo $json;
        exit;
    }

    if ($method === 'POST') {
        $fields = extract_task_fields(get_json_body(), $now);
        $fields[':created_at'] = $now;

        $stmt = $pdo->prepare(
            'INSERT INTO tasks (title, notes, category, plant_type, priority, completed, completed_at, created_at, updated_at)
             VALUES (:title, :notes, :category, :plant_type, :priority, :completed, :completed_at, :created_at, :updated_at)'
        );
        $stmt->execute($fields);

        $created = fetch_task($pdo, (int) $pdo->lastInsertId());
        respond(['ok' => true, 'engine' => $engine, 'task' => normalize_task($created)], 201);
    }

    if ($method === 'PUT' || $method === 'PATCH') {
        $body = get_json_body();
        $id = (int) ($body['id'] ?? ($_GET['id'] ?? 0));
        if ($id <= 0) {
            respond(['ok' => false, 'error' => 'Valid task id is required.'], 400);
        }

        $existing = fetch_task($pdo, $id);
        if ($existing === null) {
            respond(['ok' => false, 'error' => 'Task not found.'], 404);
        }

        $fields = extract_task_fields($body, $now, $existing);
        $fields[':id'] = $id;

        $stmt = $pdo->prepare(
            'UPDATE tasks
             SET title = :title, notes = :notes, category = :category, plant_type = :plant_type,
                 priority = :priority, completed = :completed, completed_at = :completed_at, updated_at = :updated_at
             WHERE id = :id'
        );
        $stmt->execute($fields);

        $updated = fetch_task($pdo, $id);
        respond(['ok' => true, 'engine' => $engine, 'task' => normalize_task($updated)]);
    }

    if ($method === 'DELETE') {
        if (($_GET['completed'] ?? '') === '1') {
            $deleted = $pdo->exec('DELETE FROM tasks WHERE completed = 1');
            respond(['ok' => true, 'engine' => $engine, 'deleted' => (int) $deleted]);
        }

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

        respond(['ok' => true, 'engine' => $engine, 'id' => $id]);
    }

    respond(['ok' => false, 'error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    error_log('Task Garden API error: ' . $e->getMessage());
    respond(['ok' => false, 'error' => 'Internal server error.'], 500);
}
