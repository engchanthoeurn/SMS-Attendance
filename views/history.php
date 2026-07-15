<div class="card-premium">
    <h4 class="mb-4 d-flex align-items-center gap-2">
        <i class="bi bi-clock-history text-accent"></i>
        <span data-i18n="recent_history">Recent Downloads</span>
    </h4>

    <div class="table-responsive">
        <table class="table table-custom align-middle">
            <thead>
                <tr>
                    <th data-i18n="title_col">Title</th>
                    <th data-i18n="provider_col">Provider</th>
                    <th data-i18n="quality_col">Quality</th>
                    <th data-i18n="size_col">File Size</th>
                    <th data-i18n="date_col">Date</th>
                    <th class="text-end" data-i18n="actions_col">Actions</th>
                </tr>
            </thead>
            <tbody>
                <?php if (empty($history)): ?>
                    <tr>
                        <td colspan="6" class="text-center py-5 text-muted">
                            <i class="bi bi-inbox fs-2 d-block mb-2"></i>
                            <span data-i18n="no_history">No download history found.</span>
                        </td>
                    </tr>
                <?php else: ?>
                    <?php foreach ($history as $item): ?>
                        <tr>
                            <td>
                                <div class="d-flex align-items-center gap-3">
                                    <img src="<?php echo htmlspecialchars($item['thumbnail_url'] ?: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400'); ?>" 
                                         style="width: 50px; height: 38px; object-fit: cover; border-radius: 6px;" alt="Thumb" />
                                    <div class="min-width-0">
                                        <h6 class="mb-0 text-truncate" style="max-width: 250px;"><?php echo htmlspecialchars($item['title']); ?></h6>
                                        <small class="text-muted"><?php echo $item['duration'] > 0 ? floor($item['duration'] / 60) . ':' . sprintf('%02d', $item['duration'] % 60) : 'N/A'; ?></small>
                                    </div>
                                </div>
                            </td>
                            <td>
                                <span class="badge bg-secondary-subtle text-secondary border py-1 px-2"><?php echo htmlspecialchars($item['provider_name']); ?></span>
                            </td>
                            <td>
                                <span class="small text-accent fw-medium"><?php echo htmlspecialchars($item['quality']); ?></span>
                            </td>
                            <td class="small text-muted">
                                <?php 
                                    $bytes = $item['file_size'];
                                    if ($bytes >= 1073741824) {
                                        echo number_format($bytes / 1073741824, 2) . ' GB';
                                    } elseif ($bytes >= 1048576) {
                                        echo number_format($bytes / 1048576, 2) . ' MB';
                                    } elseif ($bytes >= 1024) {
                                        echo number_format($bytes / 1024, 2) . ' KB';
                                    } else {
                                        echo $bytes . ' B';
                                    }
                                ?>
                            </td>
                            <td class="small text-muted">
                                <?php echo date('Y-m-d H:i', strtotime($item['downloaded_at'])); ?>
                            </td>
                            <td class="text-end">
                                <?php if (!empty($item['file_path'])): ?>
                                    <a class="btn btn-sm btn-accent text-white py-1 px-3" href="<?php echo htmlspecialchars($item['file_path']); ?>" target="_blank">
                                        <i class="bi bi-file-earmark-arrow-down me-1"></i> <span data-i18n="open_file">Open</span>
                                    </a>
                                <?php else: ?>
                                    <span class="text-muted small">N/A</span>
                                <?php endif; ?>
                            </td>
                        </tr>
                    <?php endforeach; ?>
                <?php endif; ?>
            </tbody>
        </table>
    </div>
</div>
