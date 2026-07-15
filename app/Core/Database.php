<?php

namespace App\Core;

use PDO;
use PDOException;

class Database
{
    private static ?PDO $pdo = null;

    public static function getConnection(): PDO
    {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        // Get database configuration
        $host = getenv('DB_HOST') ?: 'db';
        $db = getenv('DB_DATABASE') ?: 'vthe_dtl';
        $user = getenv('DB_USERNAME') ?: 'vthe_dtl_user';
        $pass = getenv('DB_PASSWORD') ?: 'vthe_dtl_pass';
        $port = getenv('DB_PORT') ?: '3306';

        // Check if we should fall back to SQLite (e.g., if env variables are default and MySQL connection fails, or explicitly requested)
        $useSqlite = getenv('DB_CONNECTION') === 'sqlite' || empty(getenv('DB_HOST'));

        if ($useSqlite) {
            return self::connectSqlite();
        }

        try {
            $dsn = "mysql:host={$host};port={$port};dbname={$db};charset=utf8mb4";
            self::$pdo = new PDO($dsn, $user, $pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
            return self::$pdo;
        } catch (PDOException $e) {
            // Log warning and fallback to SQLite if MySQL fails
            self::logSystem('warning', 'MySQL Connection failed, falling back to SQLite.', ['error' => $e->getMessage()]);
            return self::connectSqlite();
        }
    }

    private static function connectSqlite(): PDO
    {
        $storageDir = dirname(__DIR__, 2) . '/storage';
        if (!is_dir($storageDir)) {
            mkdir($storageDir, 0777, true);
        }

        $dbPath = $storageDir . '/database.sqlite';
        $dbExists = file_exists($dbPath);

        try {
            self::$pdo = new PDO("sqlite:{$dbPath}", null, null, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);

            // Enable foreign keys in SQLite
            self::$pdo->exec("PRAGMA foreign_keys = ON;");

            if (!$dbExists) {
                self::runMigrations(true);
            }

            return self::$pdo;
        } catch (PDOException $e) {
            throw new PDOException("SQLite Connection failed: " . $e->getMessage());
        }
    }

    public static function runMigrations(bool $isSqlite = false): void
    {
        $sqlFile = dirname(__DIR__, 2) . '/database.sql';
        if (!file_exists($sqlFile)) {
            return;
        }

        $sql = file_get_contents($sqlFile);

        if ($isSqlite) {
            // Translate MySQL syntax to SQLite
            $sql = preg_replace('/ENGINE=InnoDB\s+DEFAULT\s+CHARSET=utf8mb4\s+COLLATE=utf8mb4_unicode_ci/i', '', $sql);
            $sql = preg_replace('/INT\s+AUTO_INCREMENT\s+PRIMARY\s+KEY/i', 'INTEGER PRIMARY KEY AUTOINCREMENT', $sql);
            $sql = preg_replace('/INT\s+AUTO_INCREMENT/i', 'INTEGER PRIMARY KEY AUTOINCREMENT', $sql);
            $sql = preg_replace('/TINYINT\(1\)/i', 'INTEGER', $sql);
            $sql = preg_replace('/ON DUPLICATE KEY UPDATE/i', 'ON CONFLICT DO UPDATE SET', $sql); // SQLite upsert fallback helper
            
            // SQLite standard upsert syntax is a bit different, but for simple seeding we can split queries
        }

        // Split queries by semicolon to execute one by one (handling seed data safely)
        $queries = array_filter(array_map('trim', explode(';', $sql)));

        foreach ($queries as $query) {
            if (empty($query)) continue;
            try {
                // Adjust MySQL specific upserts if SQLite is running
                if ($isSqlite && stripos($query, 'ON DUPLICATE KEY') !== false) {
                    // Strip the ON DUPLICATE KEY clause for simple initialization
                    $query = preg_replace('/ON CONFLICT.*$/is', '', $query);
                    // Or change insert to INSERT OR IGNORE
                    $query = preg_replace('/^INSERT INTO/i', 'INSERT OR IGNORE INTO', $query);
                }
                
                self::$pdo->exec($query);
            } catch (PDOException $e) {
                // Suppress duplicate key errors on seed data
                if ($e->getCode() == '23000' || str_contains($e->getMessage(), 'constraint')) {
                    continue;
                }
                self::logSystem('error', 'Migration query execution failed.', [
                    'query' => $query,
                    'error' => $e->getMessage()
                ]);
            }
        }
    }

    private static function logSystem(string $level, string $message, array $context = []): void
    {
        error_log("[Database] [{$level}] {$message} " . json_encode($context));
    }
}
