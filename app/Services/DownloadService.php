<?php

namespace App\Services;

use App\Core\Database;
use App\Providers\ProviderInterface;
use App\Providers\SelfUploadProvider;
use App\Providers\CreativeCommonsProvider;
use App\Providers\DirectUrlProvider;
use App\Providers\OfficialApiProvider;
use App\DTO\MediaMetadataDTO;
use Exception;

class DownloadService
{
    private array $providers = [];

    public function __construct()
    {
        // Load authorized providers (DirectUrlProvider is fallback only)
        $this->providers = [
            new SelfUploadProvider(),
            new CreativeCommonsProvider(),
            new OfficialApiProvider(),
        ];
    }

    public function getProvider(string $url): ?ProviderInterface
    {
        $parsedUrl = parse_url($url);
        $host = isset($parsedUrl['host']) ? strtolower($parsedUrl['host']) : '';
        if (str_starts_with($host, 'www.')) {
            $host = substr($host, 4);
        }

        // Dynamically block unauthorized platforms
        $blacklisted = ['youtube.com', 'youtu.be', 'facebook.com', 'tiktok.com'];
        foreach ($blacklisted as $domain) {
            if ($host === $domain || str_ends_with($host, '.' . $domain)) {
                return null;
            }
        }

        foreach ($this->providers as $provider) {
            if ($provider->canHandle($url)) {
                return $provider;
            }
        }
        // Fallback to DirectUrlProvider to ensure any URL is downloadable
        return new DirectUrlProvider();
    }

    public function analyze(string $url): MediaMetadataDTO
    {
        $provider = $this->getProvider($url);
        return $provider->analyze($url);
    }

    public function queueDownload(int $userId, string $url, string $format, string $quality): int
    {
        $db = Database::getConnection();
        
        // 1. Resolve Provider
        $providerInstance = $this->getProvider($url);
        if (!$providerInstance) {
            throw new Exception("Unauthorized URL format.");
        }

        // 2. Fetch Provider metadata from DB
        $meta = $providerInstance->analyze($url);
        $providerName = $meta->provider;

        $stmt = $db->prepare("SELECT id FROM providers WHERE name = ?");
        $stmt->execute([$providerName]);
        $providerId = $stmt->fetchColumn();

        if (!$providerId) {
            // Register provider dynamically
            $ins = $db->prepare("INSERT INTO providers (name, license_type) VALUES (?, ?)");
            $ins->execute([$providerName, $meta->licenseType]);
            $providerId = $db->lastInsertId();
        }

        // 3. Register Media in DB
        $mediaStmt = $db->prepare("
            INSERT INTO media (provider_id, title, license_status, thumbnail_url, duration, source_url) 
            VALUES (?, ?, ?, ?, ?, ?)
        ");
        $mediaStmt->execute([
            $providerId,
            $meta->title,
            $meta->licenseType,
            $meta->thumbnailUrl,
            $meta->duration,
            $url
        ]);
        $mediaId = $db->lastInsertId();

        // 4. Create Download Task entry in DB
        $dlStmt = $db->prepare("
            INSERT INTO downloads (user_id, media_id, format, quality, status, progress) 
            VALUES (?, ?, ?, ?, 'pending', 0)
        ");
        $dlStmt->execute([$userId, $mediaId, $format, $quality]);
        $downloadId = $db->lastInsertId();

        // 5. Create Background Queue Job
        $payload = json_encode([
            'download_id' => $downloadId,
            'url' => $url,
            'format' => $format,
            'quality' => $quality
        ]);

        $jobStmt = $db->prepare("
            INSERT INTO jobs (type, payload, status) 
            VALUES ('download_media', ?, 'queued')
        ");
        $jobStmt->execute([$payload]);

        return $downloadId;
    }
}
