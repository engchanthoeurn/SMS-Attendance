<?php

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Database;
use App\Models\Download;

class AdminController extends Controller
{
    public function showDashboard(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        // Check if user is admin
        if (($_SESSION['user_role'] ?? '') !== 'admin') {
            $this->response->redirect('/');
            return;
        }

        $db = Database::getConnection();

        // 1. Fetch system statistics
        $stats = Download::getStats();
        
        // 2. Fetch registry stats for providers
        $provStmt = $db->query("
            SELECT p.name, p.license_type, COUNT(m.id) as total_media 
            FROM providers p 
            LEFT JOIN media m ON p.id = m.provider_id 
            GROUP BY p.id
        ");
        $providers = $provStmt->fetchAll();

        // 3. Fetch recent system logs
        $logsStmt = $db->query("SELECT * FROM logs ORDER BY created_at DESC LIMIT 15");
        $logs = $logsStmt->fetchAll();

        // 4. Fetch user list
        $usersStmt = $db->query("SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC");
        $users = $usersStmt->fetchAll();

        // 5. Fetch API Keys
        $keysStmt = $db->query("
            SELECT k.id, u.name as user_name, p.name as provider_name, k.expires_at, k.created_at 
            FROM api_keys k 
            JOIN users u ON k.user_id = u.id 
            JOIN providers p ON k.provider_id = p.id
        ");
        $apiKeys = $keysStmt->fetchAll();

        $this->render('admin', [
            'stats' => $stats,
            'providers' => $providers,
            'logs' => $logs,
            'users' => $users,
            'apiKeys' => $apiKeys,
            'title' => 'Admin Panel'
        ]);
    }

    public function saveSettings(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        if (($_SESSION['user_role'] ?? '') !== 'admin') {
            $this->json(['error' => 'Unauthorized'], 403);
            return;
        }

        $db = Database::getConnection();
        $appName = $this->request->get('app_name', 'Universal Media Downloader');
        $defaultLang = $this->request->get('default_language', 'kh');
        $theme = $this->request->get('theme', 'dark');

        try {
            $stmt = $db->prepare("INSERT INTO settings (`key`, value) VALUES ('app_name', ?) ON DUPLICATE KEY UPDATE value = ?");
            // SQLite upsert helper
            if ($db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite') {
                $stmt = $db->prepare("INSERT INTO settings (`key`, value) VALUES ('app_name', ?) ON CONFLICT(`key`) DO UPDATE SET value = ?");
            }
            $stmt->execute([$appName, $appName]);

            $stmt = $db->prepare("INSERT INTO settings (`key`, value) VALUES ('default_language', ?) ON DUPLICATE KEY UPDATE value = ?");
            if ($db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite') {
                $stmt = $db->prepare("INSERT INTO settings (`key`, value) VALUES ('default_language', ?) ON CONFLICT(`key`) DO UPDATE SET value = ?");
            }
            $stmt->execute([$defaultLang, $defaultLang]);

            $stmt = $db->prepare("INSERT INTO settings (`key`, value) VALUES ('theme', ?) ON DUPLICATE KEY UPDATE value = ?");
            if ($db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite') {
                $stmt = $db->prepare("INSERT INTO settings (`key`, value) VALUES ('theme', ?) ON CONFLICT(`key`) DO UPDATE SET value = ?");
            }
            $stmt->execute([$theme, $theme]);

            $this->response->redirect('/admin');
        } catch (\Exception $e) {
            $this->response->redirect('/admin?error=' . urlencode($e->getMessage()));
        }
    }

    public function addApiKey(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        $userId = $_SESSION['user_id'];
        $providerName = $this->request->get('provider_name');
        $apiKey = $this->request->get('api_key');

        if (empty($providerName) || empty($apiKey)) {
            $this->response->redirect('/admin?error=Missing+Fields');
            return;
        }

        try {
            $db = Database::getConnection();
            
            // Get provider ID
            $stmt = $db->prepare("SELECT id FROM providers WHERE name = ?");
            $stmt->execute([$providerName]);
            $providerId = $stmt->fetchColumn();

            if (!$providerId) {
                $this->response->redirect('/admin?error=Provider+not+registered');
                return;
            }

            // In production, we'd hash the token for storage: hash('sha256', $apiKey)
            $keyHash = hash('sha256', $apiKey);

            $ins = $db->prepare("INSERT INTO api_keys (user_id, provider_id, key_hash) VALUES (?, ?, ?)");
            $ins->execute([$userId, $providerId, $keyHash]);

            $this->response->redirect('/admin?success=Key+added');
        } catch (\Exception $e) {
            $this->response->redirect('/admin?error=' . urlencode($e->getMessage()));
        }
    }

    public function deleteApiKey(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        if (($_SESSION['user_role'] ?? '') !== 'admin') {
            $this->response->redirect('/');
            return;
        }

        $keyId = $this->request->get('id');

        if ($keyId) {
            $db = Database::getConnection();
            $stmt = $db->prepare("DELETE FROM api_keys WHERE id = ?");
            $stmt->execute([$keyId]);
        }

        $this->response->redirect('/admin?success=Key+deleted');
    }
}
