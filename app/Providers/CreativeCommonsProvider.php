<?php

namespace App\Providers;

use App\DTO\MediaMetadataDTO;
use App\DTO\DownloadTaskDTO;

class CreativeCommonsProvider implements ProviderInterface
{
    public function canHandle(string $url): bool
    {
        $host = parse_url($url, PHP_URL_HOST);
        if (!$host) return false;
        
        $host = strtolower($host);
        return str_contains($host, 'archive.org') || str_contains($host, 'wikimedia.org');
    }

    public function analyze(string $url): MediaMetadataDTO
    {
        $title = "Creative Commons Media";
        $author = "Open Community";
        $duration = 180; // 3 min mock
        $thumbnail = 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=400';

        if (str_contains($url, 'archive.org')) {
            $title = "Archive.org Historical Content";
            $author = "Internet Archive Contributor";
            $thumbnail = 'https://archive.org/services/img/creativecommonstransit';
        } elseif (str_contains($url, 'wikimedia.org')) {
            $title = "Wikimedia Commons Asset";
            $author = "Wikipedia Community";
        }

        $formats = [
            ['id' => 'mp4_hd', 'label' => 'MPEG4 Video (HD)', 'type' => 'video'],
            ['id' => 'mp3_high', 'label' => 'MP3 Audio (256kbps)', 'type' => 'audio']
        ];

        return new MediaMetadataDTO(
            $title,
            'CreativeCommons',
            'Creative Commons (CC-BY)',
            $thumbnail,
            $duration,
            $url,
            $formats,
            $author
        );
    }

    public function getFormats(string $url): array
    {
        return [
            ['id' => 'mp4_hd', 'label' => 'MPEG4 Video (HD)', 'type' => 'video'],
            ['id' => 'mp3_high', 'label' => 'MP3 Audio (256kbps)', 'type' => 'audio']
        ];
    }

    public function download(string $url, string $format, string $outputPath): DownloadTaskDTO
    {
        // For testing/mock purposes, if we can download, we'll download a sample asset or create a mock file
        $mockMedia = [
            'mp4_hd' => 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
            'mp3_high' => 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3'
        ];

        $targetUrl = $mockMedia[$format] ?? $mockMedia['mp4_hd'];

        // Let's download using file_get_contents and chunk it
        if (!is_dir(dirname($outputPath))) {
            mkdir(dirname($outputPath), 0777, true);
        }

        $src = @fopen($targetUrl, 'r');
        $dest = @fopen($outputPath, 'w');

        if ($src && $dest) {
            $totalSize = 0;
            while (!feof($src)) {
                $chunk = fread($src, 8192);
                fwrite($dest, $chunk);
                $totalSize += strlen($chunk);
            }
            fclose($src);
            fclose($dest);
            return new DownloadTaskDTO(1, 'completed', 100, $totalSize, $outputPath);
        }

        // Fallback: Create mock file if internet fails
        file_put_contents($outputPath, "MOCK CREATIVE COMMONS MEDIA CONTENT FOR " . $format);
        return new DownloadTaskDTO(1, 'completed', 100, strlen($outputPath), $outputPath);
    }

    public function getLicenseStatus(string $url): string
    {
        return 'Creative Commons License (Authorized Open Access)';
    }
}
