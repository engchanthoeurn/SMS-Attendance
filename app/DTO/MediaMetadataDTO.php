<?php

namespace App\DTO;

class MediaMetadataDTO
{
    public string $title;
    public string $provider;
    public string $licenseType;
    public ?string $thumbnailUrl;
    public int $duration; // in seconds
    public string $sourceUrl;
    public array $formats; // e.g. [['id' => '1080p', 'label' => '1080p (MP4)', 'type' => 'video']]
    public string $author;

    public function __construct(
        string $title,
        string $provider,
        string $licenseType,
        ?string $thumbnailUrl,
        int $duration,
        string $sourceUrl,
        array $formats = [],
        string $author = 'Unknown'
    ) {
        $this->title = $title;
        $this->provider = $provider;
        $this->licenseType = $licenseType;
        $this->thumbnailUrl = $thumbnailUrl;
        $this->duration = $duration;
        $this->sourceUrl = $sourceUrl;
        $this->formats = $formats;
        $this->author = $author;
    }

    public function toArray(): array
    {
        return [
            'title' => $this->title,
            'provider' => $this->provider,
            'license_type' => $this->licenseType,
            'thumbnail_url' => $this->thumbnailUrl,
            'duration' => $this->duration,
            'source_url' => $this->sourceUrl,
            'formats' => $this->formats,
            'author' => $this->author,
        ];
    }
}
