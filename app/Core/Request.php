<?php

namespace App\Core;

class Request
{
    private array $queryParams;
    private array $postParams;
    private array $jsonParams;
    private array $serverParams;

    public function __construct()
    {
        $this->queryParams = $_GET;
        $this->postParams = $_POST;
        $this->serverParams = $_SERVER;
        
        $input = file_get_contents('php://input');
        $json = json_decode($input, true);
        $this->jsonParams = is_array($json) ? $json : [];
    }

    public function getMethod(): string
    {
        return strtoupper($this->serverParams['REQUEST_METHOD'] ?? 'GET');
    }

    public function getPath(): string
    {
        $uri = $this->serverParams['REQUEST_URI'] ?? '/';
        $path = parse_url($uri, PHP_URL_PATH);
        return '/' . trim($path, '/');
    }

    public function getQueryParams(): array
    {
        return $this->queryParams;
    }

    public function getPostParams(): array
    {
        return $this->postParams;
    }

    public function getBody(): array
    {
        if ($this->getMethod() === 'POST') {
            return array_merge($this->postParams, $this->jsonParams);
        }
        return [];
    }

    public function get(string $key, $default = null)
    {
        $body = $this->getBody();
        if (isset($body[$key])) {
            return $body[$key];
        }
        if (isset($this->queryParams[$key])) {
            return $this->queryParams[$key];
        }
        return $default;
    }

    public function getFiles(): array
    {
        return $_FILES;
    }

    public function getHeader(string $name): ?string
    {
        $normalizedName = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
        return $this->serverParams[$normalizedName] ?? $this->serverParams[$name] ?? null;
    }
}
