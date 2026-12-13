<?php
declare(strict_types=1);

function get_db_connection(): array
{
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }

    $isVercel = (bool) getenv('VERCEL');
    $driverPreference = getenv('TASK_GARDEN_DB') ?: ($isVercel && !getenv('MYSQL_HOST') ? 'sqlite' : 'auto');
    $mysqlHost = getenv('MYSQL_HOST') ?: '127.0.0.1';
    $mysqlPort = getenv('MYSQL_PORT') ?: '3306';
    $mysqlDb   = preg_replace('/[^a-zA-Z0-9_]/', '', getenv('MYSQL_DATABASE') ?: 'task_garden') ?: 'task_garden';
    $mysqlUser = getenv('MYSQL_USER') ?: 'root';
    $mysqlPass = getenv('MYSQL_PASSWORD') ?: '';

    if ($driverPreference === 'auto' || $driverPreference === 'mysql') {
        try {
            $pdo = new PDO("mysql:host={$mysqlHost};port={$mysqlPort};charset=utf8mb4", $mysqlUser, $mysqlPass, [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_TIMEOUT            => 2,
            ]);

            $pdo->exec("CREATE DATABASE IF NOT EXISTS `{$mysqlDb}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
            $pdo->exec("USE `{$mysqlDb}`");
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS `tasks` (
                    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    `title` VARCHAR(255) NOT NULL,
                    `notes` TEXT NULL,
                    `category` VARCHAR(50) NOT NULL DEFAULT 'Personal',
                    `plant_type` VARCHAR(50) NOT NULL DEFAULT 'sunflower',
                    `priority` VARCHAR(20) NOT NULL DEFAULT 'medium',
                    `completed` TINYINT(1) NOT NULL DEFAULT 0,
                    `completed_at` DATETIME NULL DEFAULT NULL,
                    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (`id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE utf8mb4_unicode_ci
            ");

            return $cached = ['pdo' => $pdo, 'engine' => 'mysql'];
        } catch (Throwable $e) {
            if ($driverPreference === 'mysql') {
                throw $e;
            }
        }
    }

    $dataDir = $isVercel
        ? sys_get_temp_dir()
        : dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data';
    if (!is_dir($dataDir)) {
        mkdir($dataDir, 0775, true);
    }

    $pdo = new PDO('sqlite:' . $dataDir . DIRECTORY_SEPARATOR . 'task_garden.sqlite', null, null, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            notes TEXT DEFAULT '',
            category TEXT NOT NULL DEFAULT 'Personal',
            plant_type TEXT NOT NULL DEFAULT 'sunflower',
            priority TEXT NOT NULL DEFAULT 'medium',
            completed INTEGER NOT NULL DEFAULT 0,
            completed_at TEXT DEFAULT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
    ");

    return $cached = ['pdo' => $pdo, 'engine' => 'sqlite'];
}
