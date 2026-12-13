<?php
declare(strict_types=1);

/**
 * Database connection helper for Task Garden.
 *
 * Uses MySQL (XAMPP default: 127.0.0.1:3306, user "root", empty password)
 * when available, and automatically falls back to a local SQLite database
 * (data/task_garden.sqlite) so the app works out-of-the-box without manual
 * database setup.
 */

function get_db_connection(): array
{
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }

    $driverPreference = getenv('TASK_GARDEN_DB') ?: 'auto';
    $mysqlHost = getenv('MYSQL_HOST') ?: '127.0.0.1';
    $mysqlPort = getenv('MYSQL_PORT') ?: '3306';
    $mysqlDb   = getenv('MYSQL_DATABASE') ?: 'task_garden';
    $mysqlUser = getenv('MYSQL_USER') ?: 'root';
    $mysqlPass = getenv('MYSQL_PASSWORD') ?: '';

    if ($driverPreference === 'auto' || $driverPreference === 'mysql') {
        try {
            $dsnServer = "mysql:host={$mysqlHost};port={$mysqlPort};charset=utf8mb4";
            $pdo = new PDO($dsnServer, $mysqlUser, $mysqlPass, [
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
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            ");

            $cached = ['pdo' => $pdo, 'engine' => 'mysql'];
            return $cached;
        } catch (Throwable $e) {
            if ($driverPreference === 'mysql') {
                throw $e;
            }
            // Fall through to SQLite fallback when MySQL is not running.
        }
    }

    $dataDir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data';
    if (!is_dir($dataDir)) {
        mkdir($dataDir, 0775, true);
    }

    $sqlitePath = $dataDir . DIRECTORY_SEPARATOR . 'task_garden.sqlite';
    $pdo = new PDO('sqlite:' . $sqlitePath, null, null, [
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

    $cached = ['pdo' => $pdo, 'engine' => 'sqlite'];
    return $cached;
}
