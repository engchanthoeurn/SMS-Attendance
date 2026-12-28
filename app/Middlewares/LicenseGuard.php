<?php

namespace App\Middlewares;

use App\Core\Middleware;
use App\Core\Request;
use App\Core\Response;
use App\Core\Database;

class LicenseGuard implements Middleware
{
    private array $blacklistedDomains = [
        'youtube.com',
        'youtu.be',
        'facebook.com',
        'tiktok.com',
        'vimeo.com',
        'soundcloud.com'
    ];

    public function handle(Request $request, Response $response, callable $next)
    {
        $url = $request->get('url');

        if ($url) {
            $parsedUrl = parse_url($url);
            $host = isset($parsedUrl['host']) ? strtolower($parsedUrl['host']) : '';

            // Clean host (remove www.)
            if (str_starts_with($host, 'www.')) {
                $host = substr($host, 4);
            }

            // Check if domain is in blacklist
            $isForbidden = false;
            foreach ($this->blacklistedDomains as $domain) {
                if ($host === $domain || str_ends_with($host, '.' . $domain)) {
                    $isForbidden = true;
                    // Check if it's Vimeo/SoundCloud and user has active credentials
                    if (($domain === 'vimeo.com' || $domain === 'soundcloud.com') && $this->hasOfficialCredentials($domain)) {
                        $isForbidden = false;
                    }
                    break;
                }
            }

            if ($isForbidden) {
                $response->setStatusCode(403);
                $response->json([
                    'error' => 'ForbiddenSource',
                    'message' => [
                        'kh' => 'ប្រភពនេះមិនអនុញ្ញាតឱ្យទាញយកដោយសារបញ្ហារក្សាសិទ្ធិ និង Terms of Service របស់វេទិកា។',
                        'en' => 'This source is not authorized for download due to copyright restrictions and the platform\'s Terms of Service.'
                    ]
                ], 403);
                return;
            }
        }

        return $next();
    }

    private function hasOfficialCredentials(string $domain): bool
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        $userId = $_SESSION['user_id'] ?? null;
        if (!$userId) {
            return false;
        }

        // Determine provider name
        $providerName = '';
        if ($domain === 'vimeo.com') {
            $providerName = 'VimeoPro';
        } elseif ($domain === 'soundcloud.com') {
            $providerName = 'SoundCloud';
        }

        if (empty($providerName)) {
            return false;
        }

        $db = Database::getConnection();
        $stmt = $db->prepare("
            SELECT COUNT(*) 
            FROM api_keys k 
            JOIN providers p ON k.provider_id = p.id 
            WHERE k.user_id = ? AND p.name = ? AND (k.expires_at IS NULL OR k.expires_at > CURRENT_TIMESTAMP)
        ");
        $stmt->execute([$userId, $providerName]);
        return (int) $stmt->fetchColumn() > 0;
    }
}
