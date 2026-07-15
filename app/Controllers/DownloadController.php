<?php

namespace App\Controllers;

use App\Core\Controller;
use App\Core\Database;
use App\Services\DownloadService;
use App\Models\Download;
use Exception;

class DownloadController extends Controller
{
    private DownloadService $downloadService;

    public function __construct()
    {
        $this->downloadService = new DownloadService();
    }

    public function createDownload(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        $userId = $_SESSION['user_id'];
        $url = trim($this->request->get('url', ''));
        $format = trim($this->request->get('format', 'mp4'));
        $quality = trim($this->request->get('quality', '720p'));

        if (empty($url)) {
            $this->json(['error' => 'InvalidUrl', 'message' => 'Please provide a valid URL.'], 400);
            return;
        }

        try {
            $downloadId = $this->downloadService->queueDownload($userId, $url, $format, $quality);
            
            // Return success with download details
            $this->json([
                'success' => true,
                'download_id' => $downloadId,
                'message' => 'Download queued successfully.'
            ]);
        } catch (Exception $e) {
            $this->json(['error' => 'QueueError', 'message' => $e->getMessage()], 500);
        }
    }

    public function getActiveQueue(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        $userId = $_SESSION['user_id'];
        $queue = Download::getActiveQueue($userId);
        
        $this->json([
            'success' => true,
            'queue' => $queue
        ]);
    }

    public function handleFileUpload(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        $userId = $_SESSION['user_id'];
        $files = $this->request->getFiles();

        if (empty($files['media_file']) || $files['media_file']['error'] !== UPLOAD_ERR_OK) {
            $this->json(['error' => 'UploadError', 'message' => 'Failed to upload file.'], 400);
            return;
        }

        $file = $files['media_file'];
        $uploadsDir = dirname(__DIR__, 2) . '/storage/uploads';
        if (!is_dir($uploadsDir)) {
            mkdir($uploadsDir, 0777, true);
        }

        $ext = pathinfo($file['name'], PATHINFO_EXTENSION);
        $cleanName = time() . '_' . preg_replace('/[^a-zA-Z0-9_-]/', '_', pathinfo($file['name'], PATHINFO_FILENAME)) . '.' . $ext;
        $destPath = $uploadsDir . '/' . $cleanName;

        if (move_uploaded_file($file['tmp_name'], $destPath)) {
            try {
                // Register upload as a completed download
                $db = Database::getConnection();
                
                // Get SelfUpload provider details
                $stmt = $db->prepare("SELECT id FROM providers WHERE name = 'SelfUpload'");
                $stmt->execute();
                $providerId = $stmt->fetchColumn();

                if (!$providerId) {
                    $db->exec("INSERT INTO providers (name, license_type) VALUES ('SelfUpload', 'SelfUpload')");
                    $providerId = $db->lastInsertId();
                }

                // Register media
                $mediaStmt = $db->prepare("
                    INSERT INTO media (provider_id, title, license_status, file_path, source_url) 
                    VALUES (?, ?, 'Owned / User Uploaded', ?, ?)
                ");
                $mediaStmt->execute([
                    $providerId,
                    $file['name'],
                    '/storage/uploads/' . $cleanName,
                    'self://storage/uploads/' . $cleanName
                ]);
                $mediaId = $db->lastInsertId();

                // Create download entry (already completed)
                $dlStmt = $db->prepare("
                    INSERT INTO downloads (user_id, media_id, format, quality, status, progress, file_size) 
                    VALUES (?, ?, ?, 'original', 'completed', 100, ?)
                ");
                $dlStmt->execute([$userId, $mediaId, $ext, $file['size']]);
                $downloadId = $db->lastInsertId();

                // Add to history
                $histStmt = $db->prepare("
                    INSERT INTO download_history (user_id, download_id) VALUES (?, ?)
                ");
                $histStmt->execute([$userId, $downloadId]);

                $this->json([
                    'success' => true,
                    'download_id' => $downloadId,
                    'message' => 'File uploaded and cataloged successfully.'
                ]);
            } catch (Exception $e) {
                $this->json(['error' => 'DatabaseError', 'message' => $e->getMessage()], 500);
            }
        } else {
            $this->json(['error' => 'UploadFailed', 'message' => 'Unable to save the file on server.'], 500);
        }
    }
}
