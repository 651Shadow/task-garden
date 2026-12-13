-- Project 4: Task Garden - MySQL Database Schema
-- Import this file via phpMyAdmin or MySQL CLI if running on XAMPP/MySQL.

CREATE DATABASE IF NOT EXISTS `task_garden`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `task_garden`;

CREATE TABLE IF NOT EXISTS `tasks` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(255) NOT NULL,
  `notes` TEXT NULL,
  `category` VARCHAR(50) NOT NULL DEFAULT 'Personal',
  `plant_type` VARCHAR(50) NOT NULL DEFAULT 'sunflower',
  `priority` ENUM('low', 'medium', 'high') NOT NULL DEFAULT 'medium',
  `completed` TINYINT(1) NOT NULL DEFAULT 0,
  `completed_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_completed` (`completed`),
  INDEX `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
