<?php

namespace App\Controllers;

use App\Core\Controller;
use App\Services\DownloadService;
use App\Services\QueueService;
use App\Models\Media;
use App\Core\Database;
use Exception;

class ApiController extends Controller
{
    private DownloadService $downloadService;
    private QueueService $queueService;

    public function __construct()
    {
        $this->downloadService = new DownloadService();
        $this->queueService = new QueueService();
    }

    public function analyze(): void
    {
        $url = trim($this->request->get('url', ''));

        if (empty($url)) {
            $this->json(['error' => 'MissingUrl', 'message' => 'The url parameter is required.'], 400);
            return;
        }

        try {
            $meta = $this->downloadService->analyze($url);
            $this->json([
                'success' => true,
                'metadata' => $meta->toArray()
            ]);
        } catch (Exception $e) {
            $this->json([
                'error' => 'AnalysisFailed',
                'message' => $e->getMessage()
            ], 500);
        }
    }

    public function getProviders(): void
    {
        try {
            $db = Database::getConnection();
            $stmt = $db->query("SELECT name, license_type, is_official_api, status FROM providers");
            $providers = $stmt->fetchAll();

            $this->json([
                'success' => true,
                'providers' => $providers
            ]);
        } catch (Exception $e) {
            $this->json(['error' => 'DatabaseError', 'message' => $e->getMessage()], 500);
        }
    }

    public function getHistory(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        $userId = $_SESSION['user_id'] ?? null;
        if (!$userId) {
            $this->json(['error' => 'Unauthorized'], 401);
            return;
        }

        try {
            $history = Media::getHistory($userId);
            $this->json([
                'success' => true,
                'history' => $history
            ]);
        } catch (Exception $e) {
            $this->json(['error' => 'DatabaseError', 'message' => $e->getMessage()], 500);
        }
    }

    /**
     * Run the queue worker manually via HTTP/AJAX.
     */
    public function triggerQueue(): void
    {
        try {
            $processed = $this->queueService->processJobs();
            $this->json([
                'success' => true,
                'processed_jobs_count' => $processed,
                'message' => "Worker ran successfully. Processed {$processed} jobs."
            ]);
        } catch (Exception $e) {
            $this->json([
                'error' => 'QueueWorkerError',
                'message' => $e->getMessage()
            ], 500);
        }
    }
}
