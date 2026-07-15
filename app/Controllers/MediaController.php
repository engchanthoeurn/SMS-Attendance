<?php

namespace App\Controllers;

use App\Core\Controller;
use App\Models\Media;
use App\Models\Download;

class MediaController extends Controller
{
    public function showDownloader(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        $userId = $_SESSION['user_id'];
        $activeQueue = Download::getActiveQueue($userId);

        $this->render('downloader', [
            'activeQueue' => $activeQueue,
            'title' => 'Home'
        ]);
    }

    public function showHistory(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        $userId = $_SESSION['user_id'];
        $history = Media::getHistory($userId);

        $this->render('history', [
            'history' => $history,
            'title' => 'Download History'
        ]);
    }
}
