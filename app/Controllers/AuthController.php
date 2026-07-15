<?php

namespace App\Controllers;

use App\Core\Controller;
use App\Models\User;

class AuthController extends Controller
{
    public function showLogin(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        if (isset($_SESSION['user_id'])) {
            $this->response->redirect('/');
            return;
        }

        $this->render('login', [], 'auth');
    }

    public function login(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        $email = trim($this->request->get('email', ''));
        $password = $this->request->get('password', '');

        $user = User::findByEmail($email);

        if ($user && User::verifyPassword($password, $user['password_hash'])) {
            $_SESSION['user_id'] = $user['id'];
            $_SESSION['user_name'] = $user['name'];
            $_SESSION['user_role'] = $user['role'];

            $this->response->redirect('/');
            return;
        }

        $this->render('login', ['error' => 'Invalid email or password.'], 'auth');
    }

    public function logout(): void
    {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }

        session_destroy();
        $this->response->redirect('/login');
    }
}
