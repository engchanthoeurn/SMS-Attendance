<?php

namespace App\Models;

use App\Core\Database;

class Download
{
    public static function getActiveQueue(int $userId): array
    {
        $db = Database::getConnection();
        
        $sql = "
            SELECT 
                d.id,
                m.title,
                m.thumbnail_url,
                p.name as provider_name,
                d.quality,
                d.format,
                d.status,
                d.progress,
                d.error_message,
                d.created_at
            FROM downloads d
            JOIN media m ON d.media_id = m.id
            JOIN providers p ON m.provider_id = p.id
            WHERE d.user_id = ? AND d.status IN ('pending', 'downloading', 'processing')
            ORDER BY d.created_at DESC
        ";
        
        $stmt = $db->prepare($sql);
        $stmt->execute([$userId]);
        return $stmt->fetchAll();
    }

    public static function getStats(): array
    {
        $db = Database::getConnection();
        
        $totalDownloads = (int) $db->query("SELECT COUNT(*) FROM downloads WHERE status = 'completed'")->fetchColumn();
        $failedDownloads = (int) $db->query("SELECT COUNT(*) FROM downloads WHERE status = 'failed'")->fetchColumn();
        $activeDownloads = (int) $db->query("SELECT COUNT(*) FROM downloads WHERE status IN ('pending', 'downloading', 'processing')")->fetchColumn();
        
        return [
            'total_completed' => $totalDownloads,
            'total_failed' => $failedDownloads,
            'total_active' => $activeDownloads
        ];
    }
}
