<?php

namespace App\Models;

use App\Core\Database;

class Media
{
    public static function getHistory(int $userId): array
    {
        $db = Database::getConnection();
        
        $sql = "
            SELECT 
                h.id as history_id,
                m.title,
                m.thumbnail_url,
                m.duration,
                m.source_url,
                m.file_path,
                p.name as provider_name,
                d.quality,
                d.format,
                d.file_size,
                h.downloaded_at
            FROM download_history h
            JOIN downloads d ON h.download_id = d.id
            JOIN media m ON d.media_id = m.id
            JOIN providers p ON m.provider_id = p.id
            WHERE h.user_id = ?
            ORDER BY h.downloaded_at DESC
        ";
        
        $stmt = $db->prepare($sql);
        $stmt->execute([$userId]);
        return $stmt->fetchAll();
    }

    public static function getAllMediaCount(): int
    {
        $db = Database::getConnection();
        return (int) $db->query("SELECT COUNT(*) FROM media")->fetchColumn();
    }
}
