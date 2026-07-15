<?php

namespace App\Providers;

use App\DTO\MediaMetadataDTO;
use App\DTO\DownloadTaskDTO;

interface ProviderInterface
{
    /**
     * Parse the URL and verify if this provider is responsible for it.
     */
    public function canHandle(string $url): bool;

    /**
     * Analyze URL and retrieve media information.
     */
    public function analyze(string $url): MediaMetadataDTO;

    /**
     * Get available download formats/qualities.
     */
    public function getFormats(string $url): array;

    /**
     * Download the media to the specified path.
     */
    public function download(string $url, string $format, string $outputPath): DownloadTaskDTO;

    /**
     * Get the license status descriptor.
     */
    public function getLicenseStatus(string $url): string;
}
