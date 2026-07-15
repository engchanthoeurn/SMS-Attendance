<div class="auth-card">
    <div class="card-premium p-4">
        <div class="text-center mb-4">
            <div class="brand-text fs-2 mb-1">Vthe dTl</div>
            <p class="text-muted small" data-i18n="app_name">Universal Media Downloader</p>
        </div>

        <?php if (!empty($error)): ?>
            <div class="alert alert-danger py-2 small" role="alert">
                <i class="bi bi-exclamation-triangle-fill me-2"></i><?php echo htmlspecialchars($error); ?>
            </div>
        <?php endif; ?>

        <form action="/login" method="POST">
            <div class="mb-3">
                <label class="form-label text-muted small" for="email">Email Address</label>
                <input class="form-control-custom" type="email" id="email" name="email" required placeholder="admin@downloader.local">
            </div>

            <div class="mb-4">
                <label class="form-label text-muted small" for="password">Password</label>
                <input class="form-control-custom" type="password" id="password" name="password" required placeholder="••••••••">
            </div>

            <button class="btn-accent w-100 py-3 mb-3" type="submit" data-i18n="login">Login</button>
        </form>

        <div class="d-flex justify-content-center gap-2 mt-2">
            <button class="btn btn-sm btn-secondary-custom py-1 px-3 lang-btn active" data-lang="kh">ខ្មែរ</button>
            <button class="btn btn-sm btn-secondary-custom py-1 px-3 lang-btn" data-lang="en">EN</button>
        </div>
    </div>
</div>
