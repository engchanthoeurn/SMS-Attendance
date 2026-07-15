<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title><?php echo htmlspecialchars($title ?? 'Vthe dTl'); ?> - Universal Media Downloader</title>
    <!-- Bootstrap 5 CSS -->
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.css" rel="stylesheet">
    <!-- Custom styling -->
    <link href="/public/index.css" rel="stylesheet">
</head>
<body>

    <!-- Top Navigation Bar -->
    <nav class="navbar navbar-custom py-3">
        <div class="container">
            <a class="navbar-brand d-flex align-items-center gap-2" href="/">
                <i class="bi bi-cloud-arrow-down-fill fs-3 text-accent" style="background: var(--accent-gradient); -webkit-background-clip: text; -webkit-text-fill-color: transparent;"></i>
                <span class="brand-text">Vthe dTl</span>
            </a>

            <div class="d-flex align-items-center gap-3">
                <!-- Theme Switcher -->
                <button class="btn btn-secondary-custom p-2 border-0 rounded-circle d-flex align-items-center justify-content-center" id="theme-toggle" style="width: 38px; height: 38px;">
                    <i class="bi bi-sun-fill fs-5"></i>
                </button>

                <!-- Language Selector -->
                <div class="btn-group rounded-3 overflow-hidden border" style="border-color: var(--border-color) !important;">
                    <button class="btn btn-secondary-custom py-1 px-3 border-0 lang-btn active" data-lang="kh">ខ្មែរ</button>
                    <button class="btn btn-secondary-custom py-1 px-3 border-0 lang-btn" data-lang="en">EN</button>
                </div>

                <!-- Admin Link -->
                <?php if (($_SESSION['user_role'] ?? '') === 'admin'): ?>
                    <a class="btn btn-secondary-custom py-2 px-3 border-0" href="/admin" data-i18n="admin">Admin Panel</a>
                <?php endif; ?>

                <!-- Logout -->
                <a class="btn btn-accent py-2 px-3 text-white border-0" href="/logout">
                    <i class="bi bi-box-arrow-right me-1"></i> <span data-i18n="logout">Logout</span>
                </a>
            </div>
        </div>
    </nav>

    <!-- Main Container -->
    <main class="container my-5">
        <div class="row">
            <!-- Sidebar / Quick links -->
            <div class="col-lg-3 mb-4">
                <div class="card-premium">
                    <div class="d-flex align-items-center gap-3 mb-4 pb-3 border-bottom" style="border-color: var(--border-color) !important;">
                        <div class="rounded-circle d-flex align-items-center justify-content-center" style="width: 48px; height: 48px; background: var(--accent-gradient); color: #fff;">
                            <i class="bi bi-person-fill fs-4"></i>
                        </div>
                        <div class="min-width-0">
                            <h6 class="mb-0 text-truncate"><?php echo htmlspecialchars($_SESSION['user_name'] ?? 'User'); ?></h6>
                            <small class="text-muted text-uppercase" style="font-size: 0.7rem; letter-spacing: 0.05em;"><?php echo htmlspecialchars($_SESSION['user_role'] ?? 'user'); ?></small>
                        </div>
                    </div>

                    <ul class="nav flex-column gap-2">
                        <li class="nav-item">
                            <a class="nav-link btn btn-secondary-custom text-start border-0 w-100 py-3 d-flex align-items-center gap-2" href="/">
                                <i class="bi bi-house-door-fill text-accent"></i>
                                <span data-i18n="downloader">Downloader</span>
                            </a>
                        </li>
                        <li class="nav-item">
                            <a class="nav-link btn btn-secondary-custom text-start border-0 w-100 py-3 d-flex align-items-center gap-2" href="/history">
                                <i class="bi bi-clock-history"></i>
                                <span data-i18n="history">History</span>
                            </a>
                        </li>
                    </ul>
                </div>
            </div>

            <!-- Main Content Area -->
            <div class="col-lg-9">
                <?php echo $content; ?>
            </div>
        </div>
    </main>

    <!-- Bootstrap 5 Bundle JS -->
    <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
    <!-- i18n & Core JS -->
    <script src="/public/app.js"></script>
</body>
</html>
