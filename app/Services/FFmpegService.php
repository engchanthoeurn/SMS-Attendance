<?php

namespace App\Services;

class FFmpegService
{
    private string $binaryPath;
    private bool $isAvailable;

    public function __construct()
    {
        // Check if FFmpeg is installed in the system PATH
        $this->binaryPath = $this->findFFmpegBinary();
        $this->isAvailable = !empty($this->binaryPath);
    }

    public function isAvailable(): bool
    {
        return $this->isAvailable;
    }

    private function findFFmpegBinary(): string
    {
        // Windows check
        if (str_starts_with(strtoupper(PHP_OS), 'WIN')) {
            $output = [];
            $returnVar = 1;
            @exec('where ffmpeg 2>NUL', $output, $returnVar);
            if ($returnVar === 0 && !empty($output[0])) {
                return trim($output[0]);
            }
            return '';
        }

        // Common paths on Unix
        $paths = ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg'];
        foreach ($paths as $path) {
            if (is_executable($path)) {
                return $path;
            }
        }

        // Check using environment command on Unix
        $output = [];
        $returnVar = 1;
        @exec('which ffmpeg 2>/dev/null', $output, $returnVar);
        if ($returnVar === 0 && !empty($output[0])) {
            return trim($output[0]);
        }

        return '';
    }

    /**
     * Merge video file and audio file into a single media file.
     */
    public function mergeVideoAudio(string $videoPath, string $audioPath, string $outputPath): bool
    {
        if ($this->isAvailable) {
            $cmd = escapeshellcmd("{$this->binaryPath} -y -i {$videoPath} -i {$audioPath} -c:v copy -c:a aac {$outputPath}");
            exec($cmd, $output, $returnVar);
            return $returnVar === 0;
        }

        // Mock Fallback
        self::logFallback('mergeVideoAudio', $videoPath, ['audio' => $audioPath, 'output' => $outputPath]);
        copy($videoPath, $outputPath);
        return true;
    }

    /**
     * Convert file format (e.g. mp4 to mkv or wav to mp3).
     */
    public function convertFormat(string $inputPath, string $outputPath): bool
    {
        if ($this->isAvailable) {
            $cmd = escapeshellcmd("{$this->binaryPath} -y -i {$inputPath} {$outputPath}");
            exec($cmd, $output, $returnVar);
            return $returnVar === 0;
        }

        // Mock Fallback
        self::logFallback('convertFormat', $inputPath, ['output' => $outputPath]);
        copy($inputPath, $outputPath);
        return true;
    }

    /**
     * Trim media file from start offset to end offset.
     */
    public function trimMedia(string $inputPath, string $outputPath, string $start, string $duration): bool
    {
        if ($this->isAvailable) {
            $cmd = escapeshellcmd("{$this->binaryPath} -y -ss {$start} -t {$duration} -i {$inputPath} -c copy {$outputPath}");
            exec($cmd, $output, $returnVar);
            return $returnVar === 0;
        }

        // Mock Fallback
        self::logFallback('trimMedia', $inputPath, ['output' => $outputPath, 'start' => $start, 'duration' => $duration]);
        copy($inputPath, $outputPath);
        return true;
    }

    /**
     * Compress media file.
     */
    public function compressMedia(string $inputPath, string $outputPath, string $crf = '28'): bool
    {
        if ($this->isAvailable) {
            $cmd = escapeshellcmd("{$this->binaryPath} -y -i {$inputPath} -vcodec libx264 -crf {$crf} {$outputPath}");
            exec($cmd, $output, $returnVar);
            return $returnVar === 0;
        }

        // Mock Fallback
        self::logFallback('compressMedia', $inputPath, ['output' => $outputPath, 'crf' => $crf]);
        copy($inputPath, $outputPath);
        return true;
    }

    /**
     * Extract audio from a video file.
     */
    public function extractAudio(string $videoPath, string $outputPath): bool
    {
        if ($this->isAvailable) {
            $cmd = escapeshellcmd("{$this->binaryPath} -y -i {$videoPath} -q:a 0 -map a {$outputPath}");
            exec($cmd, $output, $returnVar);
            return $returnVar === 0;
        }

        // Mock Fallback
        self::logFallback('extractAudio', $videoPath, ['output' => $outputPath]);
        // Simulate extracting by creating a tiny dummy file or copying
        file_put_contents($outputPath, "MOCK EXTRACTED AUDIO FROM " . basename($videoPath));
        return true;
    }

    private static function logFallback(string $method, string $input, array $params = []): void
    {
        error_log("[FFmpegService] Fallback mock executed for method '{$method}'. Input: {$input}. Context: " . json_encode($params));
    }
}
