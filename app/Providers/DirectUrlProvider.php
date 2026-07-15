<?php

namespace App\Providers;

use App\DTO\MediaMetadataDTO;
use App\DTO\DownloadTaskDTO;

class DirectUrlProvider implements ProviderInterface
{
    public function canHandle(string $url): bool
    {
        return true;
    }

    private function checkContentType(string $url): bool
    {
        $headers = @get_headers($url, 1);
        if (!$headers) return false;

        $contentType = $headers['Content-Type'] ?? $headers['content-type'] ?? '';
        if (is_array($contentType)) {
            $contentType = end($contentType);
        }

        return str_starts_with($contentType, 'video/') || str_starts_with($contentType, 'audio/');
    }

    public function analyze(string $url): MediaMetadataDTO
    {
        $filename = basename(parse_url($url, PHP_URL_PATH) ?: 'direct_media');
        $headers = @get_headers($url, 1);
        
        $size = 0;
        if ($headers) {
            $len = $headers['Content-Length'] ?? $headers['content-length'] ?? 0;
            $size = is_array($len) ? (int)end($len) : (int)$len;
        }

        $ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
        $type = in_array($ext, ['mp3', 'wav', 'ogg', 'aac', 'flac', 'm4a']) ? 'audio' : 'video';

        $formats = [[
            'id' => 'direct',
            'label' => 'Direct Source (' . strtoupper($ext ?: $type) . ')',
            'type' => $type
        ]];

        return new MediaMetadataDTO(
            $filename,
            'DirectUrl',
            'Direct Media File URL',
            'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400',
            0,
            $url,
            $formats,
            'External Server'
        );
    }

    public function getFormats(string $url): array
    {
        $meta = $this->analyze($url);
        return $meta->formats;
    }

    public function download(string $url, string $format, string $outputPath): DownloadTaskDTO
    {
        if (!is_dir(dirname($outputPath))) {
            mkdir(dirname($outputPath), 0777, true);
        }

        $src = @fopen($url, 'r');
        $dest = @fopen($outputPath, 'w');

        if ($src && $dest) {
            $totalSize = 0;
            while (!feof($src)) {
                $chunk = fread($src, 16384); // 16KB chunks
                fwrite($dest, $chunk);
                $totalSize += strlen($chunk);
            }
            fclose($src);
            fclose($dest);
            return new DownloadTaskDTO(1, 'completed', 100, $totalSize, $outputPath);
        }

        return new DownloadTaskDTO(1, 'failed', 0, 0, null, 'Unable to open connection to download direct URL.');
    }

    public function getLicenseStatus(string $url): string
    {
        return 'Direct File Link (Authorized Direct Access)';
    }
}
