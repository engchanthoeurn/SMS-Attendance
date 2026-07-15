<div class="row">
    <!-- Media Link Input Card -->
    <div class="col-12 mb-4">
        <div class="card-premium">
            <h4 class="mb-3 d-flex align-items-center gap-2">
                <i class="bi bi-link-45deg text-accent"></i>
                <span data-i18n="downloader">Downloader</span>
            </h4>
            
            <div class="d-flex flex-column flex-md-row gap-3">
                <div class="flex-grow-1 position-relative">
                    <input class="form-control-custom pe-5" type="url" id="url-input" 
                           data-i18n="input_url_placeholder" placeholder="Paste any media link (YouTube, Facebook, Direct URL)...">
                    <button class="position-absolute end-0 top-50 translate-middle-y border-0 bg-transparent text-muted me-3" 
                            id="clipboard-btn" title="Paste clipboard content" onclick="navigator.clipboard.readText().then(text => document.getElementById('url-input').value = text)">
                        <i class="bi bi-clipboard"></i>
                    </button>
                </div>
                <button class="btn-accent" id="analyze-btn" data-i18n="analyze_btn">Analyze Link</button>
            </div>
            
            <hr class="my-4" style="border-color: var(--border-color) !important;">
            
            <!-- Local File Upload (SelfUploadProvider) -->
            <div class="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3">
                <div>
                    <h6 class="mb-1" data-i18n="upload_btn">Upload Local File</h6>
                    <small class="text-muted" data-i18n="upload_placeholder">Select video/audio file...</small>
                </div>
                <div>
                    <input type="file" id="file-upload-input" class="d-none" accept="video/*,audio/*">
                    <button class="btn btn-secondary-custom" id="upload-btn" onclick="document.getElementById('file-upload-input').click()">
                        <i class="bi bi-file-earmark-arrow-up me-2"></i> <span data-i18n="upload_btn">Upload File</span>
                    </button>
                </div>
            </div>
        </div>
    </div>

    <!-- Media Form Preview Card (hidden by default) -->
    <div class="col-12 mb-4 d-none" id="preview-card">
        <div class="card-premium">
            <h5 class="mb-3 text-accent"><i class="bi bi-card-image me-2"></i>Media Metadata</h5>
            
            <div class="row align-items-center">
                <div class="col-md-4 mb-3 mb-md-0">
                    <img id="preview-thumb" src="" class="img-fluid rounded-3 border w-100" style="object-fit: cover; max-height: 180px;" alt="Thumbnail">
                </div>
                <div class="col-md-8">
                    <h5 class="mb-2" id="preview-title">Media Title</h5>
                    
                    <div class="row g-2 mb-3">
                        <div class="col-sm-6">
                            <small class="text-muted d-block">Author / Publisher</small>
                            <span id="preview-author" class="fw-medium">Unknown</span>
                        </div>
                        <div class="col-sm-6">
                            <small class="text-muted d-block">Source Provider</small>
                            <span id="preview-provider" class="fw-medium">DirectUrl</span>
                        </div>
                        <div class="col-sm-6">
                            <small class="text-muted d-block">Duration</small>
                            <span id="preview-duration" class="fw-medium">0:00</span>
                        </div>
                        <div class="col-sm-6">
                            <small class="text-muted d-block" data-i18n="license_col">License Status</small>
                            <span id="preview-license" class="badge bg-success-subtle text-success border border-success-subtle py-1 px-2 mt-1">Creative Commons</span>
                        </div>
                    </div>

                    <form id="downloader-form">
                        <input type="hidden" id="hidden-url" name="url">
                        <div class="row g-2 align-items-center">
                            <div class="col-sm-8">
                                <select class="form-select form-control-custom py-2" id="format-select" required>
                                    <!-- Populated dynamically via JS -->
                                </select>
                            </div>
                            <div class="col-sm-4">
                                <button type="submit" class="btn-accent w-100 py-2" data-i18n="download_btn">Download Now</button>
                            </div>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    </div>

    <!-- Active Queue Section -->
    <div class="col-12">
        <div class="card-premium">
            <h5 class="mb-4 d-flex align-items-center justify-content-between">
                <span>
                    <i class="bi bi-activity text-accent me-2"></i>
                    <span data-i18n="active_queue">Active Download Queue</span>
                </span>
                <span class="spinner-border spinner-border-sm text-accent" id="queue-loader" role="status"></span>
            </h5>
            
            <div id="queue-container">
                <!-- Loaded dynamically via JS -->
                <div class="text-center py-4 text-muted">
                    <div class="spinner-border spinner-border-sm text-secondary me-2" role="status"></div>
                    <span data-i18n="active_queue">Loading active tasks...</span>
                </div>
            </div>
        </div>
    </div>
</div>
