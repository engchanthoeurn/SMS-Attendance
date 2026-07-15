<div class="row">
    <!-- Stat Cards -->
    <div class="col-md-4 mb-4">
        <div class="card-premium text-center">
            <h6 class="text-muted text-uppercase small mb-2">Total Downloads Completed</h6>
            <h2 class="brand-text display-6 mb-0"><?php echo htmlspecialchars($stats['total_completed']); ?></h2>
        </div>
    </div>
    <div class="col-md-4 mb-4">
        <div class="card-premium text-center">
            <h6 class="text-muted text-uppercase small mb-2">Active Tasks</h6>
            <h2 class="text-warning display-6 mb-0"><?php echo htmlspecialchars($stats['total_active']); ?></h2>
        </div>
    </div>
    <div class="col-md-4 mb-4">
        <div class="card-premium text-center">
            <h6 class="text-muted text-uppercase small mb-2">Failed Tasks</h6>
            <h2 class="text-danger display-6 mb-0"><?php echo htmlspecialchars($stats['total_failed']); ?></h2>
        </div>
    </div>

    <!-- Chart.js Canvas -->
    <div class="col-12 mb-4">
        <div class="card-premium">
            <h5 class="mb-4"><i class="bi bi-graph-up text-accent me-2"></i>Download Statistics (Real-time Activity)</h5>
            <div style="height: 250px; position: relative;">
                <canvas id="statsChart"></canvas>
            </div>
        </div>
    </div>

    <!-- Provider Registry -->
    <div class="col-md-6 mb-4">
        <div class="card-premium h-100">
            <h5 class="mb-3 text-accent"><i class="bi bi-shield-check me-2"></i>Provider License Registry</h5>
            <div class="table-responsive">
                <table class="table table-custom">
                    <thead>
                        <tr>
                            <th>Provider</th>
                            <th>License Type</th>
                            <th>Media Count</th>
                        </tr>
                    </thead>
                    <tbody>
                        <?php foreach ($providers as $prov): ?>
                            <tr>
                                <td><strong><?php echo htmlspecialchars($prov['name']); ?></strong></td>
                                <td><span class="badge bg-dark border text-light"><?php echo htmlspecialchars($prov['license_type']); ?></span></td>
                                <td><?php echo htmlspecialchars($prov['total_media']); ?></td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        </div>
    </div>

    <!-- API Key Manager -->
    <div class="col-md-6 mb-4">
        <div class="card-premium h-100">
            <h5 class="mb-3 text-accent"><i class="bi bi-key me-2"></i>Official API Keys</h5>
            
            <!-- Key additions form -->
            <form action="/admin/keys/add" method="POST" class="mb-4">
                <div class="row g-2">
                    <div class="col-sm-5">
                        <select class="form-select form-control-custom py-2" name="provider_name" required>
                            <option value="VimeoPro">Vimeo Pro</option>
                            <option value="SoundCloud">SoundCloud</option>
                        </select>
                    </div>
                    <div class="col-sm-5">
                        <input class="form-control-custom py-2" type="password" name="api_key" placeholder="Enter API Key/Token" required>
                    </div>
                    <div class="col-sm-2">
                        <button type="submit" class="btn-accent w-100 py-2"><i class="bi bi-plus-lg"></i></button>
                    </div>
                </div>
            </form>

            <div class="table-responsive">
                <table class="table table-custom">
                    <thead>
                        <tr>
                            <th>Provider</th>
                            <th>Key Hash (SHA-256)</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        <?php if (empty($apiKeys)): ?>
                            <tr>
                                <td colspan="3" class="text-center text-muted small py-3">No active API keys registered.</td>
                            </tr>
                        <?php else: ?>
                            <?php foreach ($apiKeys as $key): ?>
                                <tr>
                                    <td><strong><?php echo htmlspecialchars($key['provider_name']); ?></strong></td>
                                    <td class="small text-muted text-truncate" style="max-width: 150px;"><?php echo htmlspecialchars($key['key_hash']); ?></td>
                                    <td>
                                        <a href="/admin/keys/delete?id=<?php echo $key['id']; ?>" class="btn btn-sm btn-outline-danger py-0 px-2" onclick="return confirm('Delete this API Key?')">
                                            <i class="bi bi-trash"></i>
                                        </td>
                                </tr>
                            <?php endforeach; ?>
                        <?php endif; ?>
                    </tbody>
                </table>
            </div>
        </div>
    </div>

    <!-- Settings Form -->
    <div class="col-md-6 mb-4">
        <div class="card-premium h-100">
            <h5 class="mb-3 text-accent"><i class="bi bi-gear-fill me-2"></i>System Settings</h5>
            <form action="/admin/settings" method="POST">
                <div class="mb-3">
                    <label class="form-label text-muted small">Application Name</label>
                    <input class="form-control-custom" type="text" name="app_name" value="Vthe dTl - Universal Media Downloader">
                </div>
                <div class="row mb-4">
                    <div class="col-6">
                        <label class="form-label text-muted small">Default Language</label>
                        <select class="form-select form-control-custom" name="default_language">
                            <option value="kh">Khmer</option>
                            <option value="en">English</option>
                        </select>
                    </div>
                    <div class="col-6">
                        <label class="form-label text-muted small">System Theme</label>
                        <select class="form-select form-control-custom" name="theme">
                            <option value="dark">Dark Theme</option>
                            <option value="light">Light Theme</option>
                        </select>
                    </div>
                </div>
                <button type="submit" class="btn-accent w-100 py-3">Save Settings</button>
            </form>
        </div>
    </div>

    <!-- System Logs -->
    <div class="col-md-6 mb-4">
        <div class="card-premium h-100">
            <h5 class="mb-3 text-accent"><i class="bi bi-terminal me-2"></i>Recent System Logs</h5>
            <div class="border rounded-3 p-3 bg-dark text-light overflow-y-auto" style="height: 250px; font-family: monospace; font-size: 0.8rem; border-color: var(--border-color) !important;">
                <?php if (empty($logs)): ?>
                    <span class="text-muted">No logs recorded.</span>
                <?php else: ?>
                    <?php foreach ($logs as $log): ?>
                        <div class="mb-2">
                            <span class="text-secondary">[<?php echo $log['created_at']; ?>]</span>
                            <span class="<?php echo $log['level'] === 'error' ? 'text-danger' : 'text-warning'; ?>">[<?php echo strtoupper($log['level']); ?>]</span>
                            <span><?php echo htmlspecialchars($log['message']); ?></span>
                        </div>
                    <?php endforeach; ?>
                <?php endif; ?>
            </div>
        </div>
    </div>
</div>

<!-- Load Chart.js CDN -->
<script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
<script>
document.addEventListener('DOMContentLoaded', () => {
    const ctx = document.getElementById('statsChart');
    if (ctx) {
        // Resolve theme colors dynamically
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const accentColor = isDark ? '#6C63FF' : '#5B4EE5';

        new Chart(ctx, {
            type: 'line',
            data: {
                labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
                datasets: [{
                    label: 'Downloads completed',
                    data: [12, 19, 3, 5, 2, 3, <?php echo $stats['total_completed']; ?>],
                    borderWidth: 3,
                    borderColor: accentColor,
                    backgroundColor: 'rgba(108, 99, 255, 0.1)',
                    fill: true,
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { color: isDark ? '#A0A5C0' : '#5E6482' } },
                    y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: isDark ? '#A0A5C0' : '#5E6482' } }
                }
            }
        });
    }
});
</script>
