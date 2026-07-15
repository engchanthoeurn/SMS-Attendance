# Vthe dTl - Universal Media Downloader (Authorized Sources Edition)

A premium, enterprise-grade media downloader application focused on **authorized sources only** (Creative Commons, direct URLs, VimeoPro/SoundCloud official APIs, and user uploads). All unauthorized platforms (YouTube, Facebook, TikTok) are blocked dynamically.

## 🎨 Design System (60-30-10 Rule)
- **60% Primary (Background):** `#12141C` (Dark theme) or `#F5F6FA` (Light theme)
- **30% Secondary (Layout):** `#1E2130` (Dark theme) or `#E7E9F2` (Light theme)
- **10% Accent (Actions/Glow):** Gradient `#6C63FF` → `#FF6B6B` (Dark) or `#5B4EE5` (Light)

## 🚀 How to Run

### Option 1: Using Docker (Recommended)
This starts Nginx, PHP 8.3 FPM (with GD, Zip, PDO, and **FFmpeg**), and MySQL:
```bash
docker-compose up --build -d
```
Visit `http://localhost:8080` in your browser.

### Option 2: Local PHP Web Server
The application automatically falls back to an SQLite database (`/storage/database.sqlite`) if MySQL is not available:
```bash
php -S localhost:8000 -t public/
```
Visit `http://localhost:8000` in your browser.

### 🔑 Default Credentials
- **Email:** `admin@downloader.local`
- **Password:** `admin123`

## 🛠️ Verification Tests
Run tests inside the Docker container to verify the codebase:
```bash
docker-compose exec app php tests/test_run.php
```
Or run locally:
```bash
php tests/test_run.php
```
