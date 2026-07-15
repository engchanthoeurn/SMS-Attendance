<?php

namespace App\Core;

class Router
{
    private array $routes = [];
    private Request $request;
    private Response $response;

    public function __construct(Request $request, Response $response)
    {
        $this->request = $request;
        $this->response = $response;
    }

    public function get(string $path, $callback, array $middlewares = []): void
    {
        $this->routes['GET'][$path] = [
            'callback' => $callback,
            'middlewares' => $middlewares
        ];
    }

    public function post(string $path, $callback, array $middlewares = []): void
    {
        $this->routes['POST'][$path] = [
            'callback' => $callback,
            'middlewares' => $middlewares
        ];
    }

    public function resolve(): void
    {
        $method = $this->request->getMethod();
        $path = $this->request->getPath();

        $route = $this->routes[$method][$path] ?? null;

        if (!$route) {
            $this->response->setStatusCode(404);
            $this->response->json(['error' => 'Not Found', 'message' => "Route $method $path not registered."], 404);
            return;
        }

        $callback = $route['callback'];
        $middlewares = $route['middlewares'];

        // Core execution chain
        $this->executeMiddlewareChain($middlewares, $callback);
    }

    private function executeMiddlewareChain(array $middlewares, $callback): void
    {
        $index = 0;

        $next = function() use (&$index, $middlewares, $callback, &$next) {
            if ($index < count($middlewares)) {
                $middlewareClass = $middlewares[$index++];
                $middlewareInstance = new $middlewareClass();
                $middlewareInstance->handle($this->request, $this->response, $next);
            } else {
                $this->executeCallback($callback);
            }
        };

        $next();
    }

    private function executeCallback($callback): void
    {
        if (is_callable($callback)) {
            call_user_func($callback, $this->request, $this->response);
            return;
        }

        if (is_array($callback)) {
            $controllerClass = $callback[0];
            $action = $callback[1];

            $controller = new $controllerClass();
            $controller->setRequest($this->request);
            $controller->setResponse($this->response);

            // Execute action
            call_user_func([$controller, $action]);
        }
    }
}
