<?php

namespace App\DTO;

class DownloadTaskDTO
{
    public int $id;
    public string $status;
    public int $progress;
    public int $fileSize;
    public ?string $filePath;
    public ?string $errorMessage;

    public function __construct(
        int $id,
        string $status,
        int $progress,
        int $fileSize = 0,
        ?string $filePath = null,
        ?string $errorMessage = null
    ) {
        $this->id = $id;
        $this->status = $status;
        $this->progress = $progress;
        $this->fileSize = $fileSize;
        $this->filePath = $filePath;
        $this->errorMessage = $errorMessage;
    }

    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'status' => $this->status,
            'progress' => $this->progress,
            'file_size' => $this->fileSize,
            'file_path' => $this->filePath,
            'error_message' => $this->errorMessage,
        ];
    }
}
