<?php

namespace App\Providers;

use App\DTO\MediaMetadataDTO;
use App\DTO\DownloadTaskDTO;

class SelfUploadProvider implements ProviderInterface
{
    public function canHandle(string $url): bool
    {
        return str_starts_with($url, 'self://') || str_contains($url, '/storage/uploads/');
    }

    public function analyze(string $url): MediaMetadataDTO
    {
        $filename = basename($url);
        return new MediaMetadataDTO(
            $filename,
            'SelfUpload',
            'Owned / Private Upload',
            '/public/assets/images/self-upload-thumbnail.png',
            0,
            $url,
            [['id' => 'original', 'label' => 'Original File', 'type' => 'original']],
            'CurrentUser'
        );
    }

    public function getFormats(string $url): array
    {
        return [['id' => 'original', 'label' => 'Original File', 'type' => 'original']];
    }

    public function download(string $url, string $format, string $outputPath): DownloadTaskDTO
    {
        $sourcePath = str_replace('self://', dirname(__DIR__, 2) . '/', $url);
        
        if (file_exists($sourcePath)) {
            if (!is_dir(dirname($outputPath))) {
                mkdir(dirname($outputPath), 0777, true);
            }
            copy($sourcePath, $outputPath);
            $size = filesize($outputPath);
            return new DownloadTaskDTO(1, 'completed', 100, $size, $outputPath);
        }

        return new DownloadTaskDTO(1, 'failed', 0, 0, null, 'Source upload file not found on disk.');
    }

    public function getLicenseStatus(string $url): string
    {
        return 'Owned / User Uploaded';
    }
}
