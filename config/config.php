<?php

// System Configurations

// Error reporting settings
error_reporting(E_ALL);
ini_set('display_errors', 1);

// Start session if not started
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

// Database environment overrides (defaults)
if (!getenv('DB_CONNECTION')) {
    putenv('DB_CONNECTION=mysql');
}
if (!getenv('DB_HOST')) {
    putenv('DB_HOST=db');
}
if (!getenv('DB_DATABASE')) {
    putenv('DB_DATABASE=vthe_dtl');
}
if (!getenv('DB_USERNAME')) {
    putenv('DB_USERNAME=vthe_dtl_user');
}
if (!getenv('DB_PASSWORD')) {
    putenv('DB_PASSWORD=vthe_dtl_pass');
}

// App directory constants
define('APP_ROOT', dirname(__DIR__));
define('STORAGE_PATH', APP_ROOT . '/storage');
define('UPLOADS_PATH', STORAGE_PATH . '/uploads');

// Create storage directories if they don't exist
$dirs = [STORAGE_PATH, UPLOADS_PATH, STORAGE_PATH . '/cache', STORAGE_PATH . '/logs'];
foreach ($dirs as $dir) {
    if (!is_dir($dir)) {
        mkdir($dir, 0777, true);
    }
}
