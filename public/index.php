<?php

// Require system configs
require_once dirname(__DIR__) . '/config/config.php';

// PSR-4 Autoloader Fallback (ensures app runs without running composer install)
spl_autoload_register(function ($class) {
    $prefix = 'App\\';
    $base_dir = dirname(__DIR__) . '/app/';

    $len = strlen($prefix);
    if (strncmp($prefix, $class, $len) !== 0) {
        return;
    }

    $relative_class = substr($class, $len);
    $file = $base_dir . str_replace('\\', '/', $relative_class) . '.php';

    if (file_exists($file)) {
        require $file;
    }
});

// Load composer autoloader if exists
if (file_exists(dirname(__DIR__) . '/vendor/autoload.php')) {
    require_once dirname(__DIR__) . '/vendor/autoload.php';
}

use App\Core\Request;
use App\Core\Response;
use App\Core\Router;
use App\Core\Database;
use App\Middlewares\AuthMiddleware;
use App\Middlewares\RateLimiter;
use App\Middlewares\LicenseGuard;

use App\Controllers\AuthController;
use App\Controllers\MediaController;
use App\Controllers\DownloadController;
use App\Controllers\AdminController;
use App\Controllers\ApiController;

// Initialize Database Connection and run migrations (SQLite auto-initialization check)
try {
    $db = Database::getConnection();
} catch (\Exception $e) {
    error_log("[Index] Database failed: " . $e->getMessage());
}

// Check for command line queue worker run
if (php_sapi_name() === 'cli') {
    if (isset($argv[1]) && $argv[1] === 'queue:work') {
        echo "Starting Vthe dTl Background Queue Worker...\n";
        $worker = new \App\Services\QueueService();
        while (true) {
            $processed = $worker->processJobs();
            if ($processed > 0) {
                echo "Processed {$processed} jobs.\n";
            }
            sleep(3);
        }
    }
    exit;
}

$request = new Request();
$response = new Response();
$router = new Router($request, $response);

// Define Middlewares
$auth = AuthMiddleware::class;
$rateLimit = RateLimiter::class;
$license = LicenseGuard::class;

// Map Routes

// Web Routes (Authentication)
$router->get('/login', [AuthController::class, 'showLogin']);
$router->post('/login', [AuthController::class, 'login']);
$router->get('/logout', [AuthController::class, 'logout']);

// Web Routes (Authenticated Downloader Dashboard)
$router->get('/', [MediaController::class, 'showDownloader'], [$auth]);
$router->get('/history', [MediaController::class, 'showHistory'], [$auth]);

// Web Routes (Admin Panel)
$router->get('/admin', [AdminController::class, 'showDashboard'], [$auth]);
$router->post('/admin/settings', [AdminController::class, 'saveSettings'], [$auth]);
$router->post('/admin/keys/add', [AdminController::class, 'addApiKey'], [$auth]);
$router->get('/admin/keys/delete', [AdminController::class, 'deleteApiKey'], [$auth]);

// REST API Routes
$router->post('/api/analyze', [ApiController::class, 'analyze'], [$auth, $rateLimit, $license]);
$router->post('/api/download', [DownloadController::class, 'createDownload'], [$auth, $rateLimit, $license]);
$router->get('/api/queue/status', [DownloadController::class, 'getActiveQueue'], [$auth]);
$router->post('/api/upload', [DownloadController::class, 'handleFileUpload'], [$auth, $rateLimit]);
$router->post('/api/work', [ApiController::class, 'triggerQueue'], [$auth]);
$router->get('/api/providers', [ApiController::class, 'getProviders'], [$auth]);

// Resolve Request
$router->resolve();
