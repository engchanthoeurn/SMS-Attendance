<?php

namespace App\Core;

class Response
{
    public function setStatusCode(int $code): void
    {
        http_response_code($code);
    }

    public function json(array $data, int $statusCode = 200): void
    {
        $this->setStatusCode($statusCode);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        exit;
    }

    public function redirect(string $url): void
    {
        header("Location: $url");
        exit;
    }

    public function html(string $content, int $statusCode = 200): void
    {
        $this->setStatusCode($statusCode);
        header('Content-Type: text/html; charset=utf-8');
        echo $content;
        exit;
    }
}
