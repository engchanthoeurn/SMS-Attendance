<?php

namespace App\Core;

abstract class Controller
{
    protected Request $request;
    protected Response $response;

    public function setRequest(Request $request): void
    {
        $this->request = $request;
    }

    public function setResponse(Response $response): void
    {
        $this->response = $response;
    }

    protected function render(string $view, array $data = [], string $layout = 'main'): void
    {
        // Extract variables to be accessible in the view template
        extract($data);

        // Capture view output
        ob_start();
        $viewPath = dirname(__DIR__, 2) . "/views/{$view}.php";
        if (file_exists($viewPath)) {
            include $viewPath;
        } else {
            echo "View [{$view}] not found.";
        }
        $content = ob_get_clean();

        // Render layout
        $layoutPath = dirname(__DIR__, 2) . "/views/layouts/{$layout}.php";
        if (file_exists($layoutPath)) {
            include $layoutPath;
        } else {
            // Fallback: output view directly if layout not found
            echo $content;
        }
    }

    protected function json(array $data, int $statusCode = 200): void
    {
        $this->response->json($data, $statusCode);
    }
}
