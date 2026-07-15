-- Database Schema for Universal Media Downloader (Authorized Sources Edition)

-- Create tables

CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'user', -- 'user', 'admin'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS providers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    license_type VARCHAR(100) NOT NULL, -- 'CreativeCommons', 'OfficialAPI', 'DirectUrl', 'SelfUpload'
    is_official_api TINYINT(1) DEFAULT 0,
    status VARCHAR(50) DEFAULT 'active'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS media (
    id INT AUTO_INCREMENT PRIMARY KEY,
    provider_id INT NOT NULL,
    title VARCHAR(255) NOT NULL,
    license_status VARCHAR(100) NOT NULL,
    thumbnail_url VARCHAR(500) NULL,
    duration INT DEFAULT 0, -- in seconds
    source_url VARCHAR(1000) NOT NULL,
    file_path VARCHAR(500) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS downloads (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    media_id INT NOT NULL,
    format VARCHAR(50) NOT NULL, -- 'mp4', 'mp3', etc.
    quality VARCHAR(50) NOT NULL, -- '1080p', '320kbps', etc.
    status VARCHAR(50) DEFAULT 'pending', -- 'pending', 'downloading', 'processing', 'completed', 'failed'
    progress INT DEFAULT 0, -- percentage
    file_size BIGINT DEFAULT 0,
    error_message TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (media_id) REFERENCES media(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS download_history (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    download_id INT NOT NULL,
    downloaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (download_id) REFERENCES downloads(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS jobs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    type VARCHAR(100) NOT NULL, -- 'download_media', 'ffmpeg_process'
    payload TEXT NOT NULL, -- JSON formatted data
    status VARCHAR(50) DEFAULT 'queued', -- 'queued', 'processing', 'completed', 'failed'
    attempts INT DEFAULT 0,
    error_message TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS api_keys (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    provider_id INT NOT NULL,
    key_hash VARCHAR(255) NOT NULL,
    expires_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    level VARCHAR(50) NOT NULL, -- 'info', 'warning', 'error'
    message TEXT NOT NULL,
    context TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    `key` VARCHAR(100) UNIQUE NOT NULL,
    value TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Insert Seed Data for Providers
INSERT INTO providers (name, license_type, is_official_api, status) VALUES
('SelfUpload', 'SelfUpload', 0, 'active'),
('CreativeCommons', 'CreativeCommons', 0, 'active'),
('DirectUrl', 'DirectUrl', 0, 'active'),
('VimeoPro', 'OfficialAPI', 1, 'active'),
('SoundCloud', 'OfficialAPI', 1, 'active')
ON DUPLICATE KEY UPDATE status=VALUES(status);

-- Insert Default Settings
INSERT INTO settings (`key`, value) VALUES
('app_name', 'Vthe dTl - Universal Media Downloader'),
('default_language', 'kh'),
('theme', 'dark'),
('max_downloads_per_user', '5')
ON DUPLICATE KEY UPDATE value=VALUES(value);

-- Insert Default Admin (Password: admin123, hashed using PASSWORD_DEFAULT)
INSERT INTO users (name, email, password_hash, role) VALUES
('Administrator', 'admin@downloader.local', '$2y$10$Wp2BwMugQ5ZJj/q0V5T0eO8wI9N6uE50bE.j6V/8.29mS7yG0z5fC', 'admin')
ON DUPLICATE KEY UPDATE name=VALUES(name);
