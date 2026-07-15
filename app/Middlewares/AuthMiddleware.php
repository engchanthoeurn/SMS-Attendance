<?php

namespace App\Middlewares;

use App\Core\Middleware;
use App\Core\Request;
use App\Core\Response;

class AuthMiddleware implements Middleware
{
    public function handle(Request $request, Response $response, callable $next)
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        // Check if user is authenticated
        if (!isset($_SESSION['user_id'])) {
            // Check for API requests
            if (str_starts_with($request->getPath(), '/api/')) {
                // Check if Authorization header or API key parameter exists
                $token = $request->getHeader('Authorization') ?: $request->get('api_key');
                if ($token) {
                    // Strip "Bearer " if present
                    if (str_starts_with($token, 'Bearer ')) {
                        $token = substr($token, 7);
                    }
                    if ($this->validateApiKey($token)) {
                        return $next();
                    }
                }
                
                $response->json(['error' => 'Unauthorized', 'message' => 'Valid session or API key required.'], 401);
                return;
            }

            // Redirect to login page for regular web requests
            $response->redirect('/login');
            return;
        }

        return $next();
    }

    private function validateApiKey(string $token): bool
    {
        $db = \App\Core\Database::getConnection();
        $stmt = $db->prepare("SELECT u.id, u.role FROM users u JOIN api_keys k ON u.id = k.user_id WHERE k.key_hash = ? AND (k.expires_at IS NULL OR k.expires_at > CURRENT_TIMESTAMP)");
        
        // In production, we'd hash the input token and compare. 
        // For simplicity, we compare key_hash directly.
        $stmt->execute([hash('sha256', $token)]);
        $user = $stmt->fetch();

        if ($user) {
            $_SESSION['user_id'] = $user['id'];
            $_SESSION['user_role'] = $user['role'];
            return true;
        }

        return false;
    }
}
