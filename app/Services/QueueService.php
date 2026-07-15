<?php

namespace App\Services;

use App\Core\Database;
use Exception;

class QueueService
{
    private DownloadService $downloadService;

    public function __construct()
    {
        $this->downloadService = new DownloadService();
    }

    /**
     * Process pending jobs in the queue.
     */
    public function processJobs(): int
    {
        $db = Database::getConnection();
        
        // Fetch oldest queued jobs
        $stmt = $db->prepare("SELECT * FROM jobs WHERE status = 'queued' ORDER BY id ASC LIMIT 5");
        $stmt->execute();
        $jobs = $stmt->fetchAll();

        $processedCount = 0;

        foreach ($jobs as $job) {
            $processedCount++;
            
            // Mark job as processing
            $up = $db->prepare("UPDATE jobs SET status = 'processing', attempts = attempts + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?");
            $up->execute([$job['id']]);

            try {
                $payload = json_decode($job['payload'], true);
                if (empty($payload)) {
                    throw new Exception("Invalid or empty job payload.");
                }

                if ($job['type'] === 'download_media') {
                    $this->executeDownloadJob($payload);
                }

                // Mark job as completed
                $comp = $db->prepare("UPDATE jobs SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = ?");
                $comp->execute([$job['id']]);

            } catch (Exception $e) {
                // Mark job as failed
                $fail = $db->prepare("UPDATE jobs SET status = 'failed', error_message = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?");
                $fail->execute([$e->getMessage(), $job['id']]);

                // Also update download task if applicable
                if (isset($payload['download_id'])) {
                    $dlFail = $db->prepare("UPDATE downloads SET status = 'failed', error_message = ? WHERE id = ?");
                    $dlFail->execute([$e->getMessage(), $payload['download_id']]);
                }
            }
        }

        return $processedCount;
    }

    private function executeDownloadJob(array $payload): void
    {
        $db = Database::getConnection();
        $downloadId = $payload['download_id'];
        $url = $payload['url'];
        $format = $payload['format'];
        $quality = $payload['quality'];

        // Mark download as downloading
        $dlUp = $db->prepare("UPDATE downloads SET status = 'downloading', progress = 10 WHERE id = ?");
        $dlUp->execute([$downloadId]);

        // Get appropriate provider
        $provider = $this->downloadService->getProvider($url);
        if (!$provider) {
            throw new Exception("No provider found for URL: " . $url);
        }

        // Determine destination file path
        $uploadsDir = dirname(__DIR__, 2) . '/storage/uploads';
        if (!is_dir($uploadsDir)) {
            mkdir($uploadsDir, 0777, true);
        }

        // Generate clean file name
        $parsed = parse_url($url, PHP_URL_PATH) ?: 'media';
        $base = basename($parsed);
        $ext = pathinfo($base, PATHINFO_EXTENSION) ?: ($format === 'mp3' ? 'mp3' : 'mp4');
        $cleanName = time() . '_' . preg_replace('/[^a-zA-Z0-9_-]/', '_', pathinfo($base, PATHINFO_FILENAME)) . '.' . $ext;
        $outputPath = $uploadsDir . '/' . $cleanName;

        // Perform download
        $dlUp = $db->prepare("UPDATE downloads SET status = 'downloading', progress = 40 WHERE id = ?");
        $dlUp->execute([$downloadId]);

        $task = $provider->download($url, $format, $outputPath);

        if ($task->status === 'completed') {
            // Update media path
            $mediaStmt = $db->prepare("
                UPDATE media m 
                JOIN downloads d ON m.id = d.media_id 
                SET m.file_path = ? 
                WHERE d.id = ?
            ");
            // SQLite safe join helper (in SQLite we can write a simpler subquery)
            $isSqlite = ($db->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite');
            if ($isSqlite) {
                $mediaStmt = $db->prepare("
                    UPDATE media 
                    SET file_path = ? 
                    WHERE id = (SELECT media_id FROM downloads WHERE id = ?)
                ");
            }
            $mediaStmt->execute(['/storage/uploads/' . $cleanName, $downloadId]);

            // Update download task
            $finalStmt = $db->prepare("
                UPDATE downloads 
                SET status = 'completed', progress = 100, file_size = ? 
                WHERE id = ?
            ");
            $finalStmt->execute([$task->fileSize, $downloadId]);

            // Record history
            $histStmt = $db->prepare("
                INSERT INTO download_history (user_id, download_id) 
                SELECT user_id, id FROM downloads WHERE id = ?
            ");
            $histStmt->execute([$downloadId]);
        } else {
            throw new Exception($task->errorMessage ?: "Download task failed.");
        }
    }
}
