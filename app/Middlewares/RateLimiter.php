<?php

namespace App\Middlewares;

use App\Core\Middleware;
use App\Core\Request;
use App\Core\Response;

class RateLimiter implements Middleware
{
    private int $limit = 60; // 60 requests
    private int $window = 60; // per 60 seconds

    public function handle(Request $request, Response $response, callable $next)
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        $now = time();
        
        // Initialize rate limiting array if empty
        if (!isset($_SESSION['rate_limiter_timestamps'])) {
            $_SESSION['rate_limiter_timestamps'] = [];
        }

        // Filter out timestamps older than current window
        $_SESSION['rate_limiter_timestamps'] = array_filter(
            $_SESSION['rate_limiter_timestamps'],
            fn($timestamp) => $timestamp > ($now - $this->window)
        );

        // Check if limit is exceeded
        if (count($_SESSION['rate_limiter_timestamps']) >= $this->limit) {
            $response->setStatusCode(429);
            $response->json([
                'error' => 'Too Many Requests',
                'message' => 'Rate limit exceeded. Please wait before making more requests.',
                'retry_after' => $this->window - ($now - min($_SESSION['rate_limiter_timestamps']))
            ], 429);
            return;
        }

        // Log current request timestamp
        $_SESSION['rate_limiter_timestamps'][] = $now;

        return $next();
    }
}
