// Internationalization and Theme Manager Class
class AppManager {
    constructor() {
        this.currentLang = localStorage.getItem('lang') || 'kh';
        this.currentTheme = localStorage.getItem('theme') || 'dark';
        this.translations = {};
        
        this.init();
    }

    async init() {
        // Set Theme
        document.documentElement.setAttribute('data-theme', this.currentTheme);
        
        // Load translations
        await this.loadTranslations(this.currentLang);
        this.translatePage();
        this.setupEventListeners();
    }

    async loadTranslations(lang) {
        try {
            const response = await fetch(`/public/locales/${lang}.json`);
            this.translations = await response.json();
        } catch (error) {
            console.error("Failed to load translations:", error);
        }
    }

    translatePage() {
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.getAttribute('data-i18n');
            if (this.translations[key]) {
                if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
                    el.placeholder = this.translations[key];
                } else {
                    el.innerText = this.translations[key];
                }
            }
        });
        
        // Update active class on selectors
        document.querySelectorAll('.lang-btn').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-lang') === this.currentLang);
        });
    }

    async switchLanguage(lang) {
        this.currentLang = lang;
        localStorage.setItem('lang', lang);
        await this.loadTranslations(lang);
        this.translatePage();
    }

    switchTheme(theme) {
        this.currentTheme = theme;
        localStorage.setItem('theme', theme);
        document.documentElement.setAttribute('data-theme', theme);
    }

    setupEventListeners() {
        // Theme switch buttons
        const themeToggle = document.getElementById('theme-toggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => {
                const nextTheme = this.currentTheme === 'dark' ? 'light' : 'dark';
                this.switchTheme(nextTheme);
                
                // Update icon
                const icon = themeToggle.querySelector('i');
                if (icon) {
                    icon.className = nextTheme === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-fill';
                }
            });
        }

        // Language toggle buttons
        document.querySelectorAll('.lang-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const lang = btn.getAttribute('data-lang');
                this.switchLanguage(lang);
            });
        });
    }

    t(key) {
        return this.translations[key] || key;
    }
}

// Media Downloader logic
class MediaDownloader {
    constructor(appManager) {
        this.app = appManager;
        this.urlInput = document.getElementById('url-input');
        this.analyzeBtn = document.getElementById('analyze-btn');
        this.previewCard = document.getElementById('preview-card');
        this.downloaderForm = document.getElementById('downloader-form');
        this.queueContainer = document.getElementById('queue-container');
        this.fileUploadInput = document.getElementById('file-upload-input');
        this.uploadBtn = document.getElementById('upload-btn');

        this.init();
    }

    init() {
        if (this.analyzeBtn) {
            this.analyzeBtn.addEventListener('click', () => this.analyzeUrl());
        }

        if (this.downloaderForm) {
            this.downloaderForm.addEventListener('submit', (e) => this.startDownload(e));
        }

        if (this.fileUploadInput) {
            this.fileUploadInput.addEventListener('change', () => this.handleFileUpload());
        }

        // Auto paste check from clipboard on focus if permission granted
        if (this.urlInput) {
            this.urlInput.addEventListener('focus', () => this.checkClipboardAutoPaste());
        }

        // Load Queue and start Polling
        if (this.queueContainer) {
            this.fetchQueue();
            setInterval(() => {
                this.fetchQueue();
                this.triggerWorker(); // Auto execute queue worker in background
            }, 3000);
        }
    }

    async checkClipboardAutoPaste() {
        try {
            if (!this.urlInput.value && navigator.clipboard) {
                const text = await navigator.clipboard.readText();
                if (text && (text.startsWith('http://') || text.startsWith('https://'))) {
                    this.urlInput.value = text;
                }
            }
        } catch (e) {
            // Clipboard permission denied, normal behavior
        }
    }

    async analyzeUrl() {
        const url = this.urlInput.value.trim();
        if (!url) return;

        this.setLoading(this.analyzeBtn, true);
        
        try {
            const response = await fetch('/api/analyze', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url })
            });

            const data = await response.json();

            if (!response.ok) {
                // If LicenseGuard blocked it
                if (data.error === 'ForbiddenSource') {
                    const message = data.message[this.app.currentLang] || data.message['en'];
                    this.showErrorAlert(this.app.t('forbidden_title'), message);
                } else {
                    this.showErrorAlert(this.app.t('license_warning'), data.message);
                }
                this.setLoading(this.analyzeBtn, false);
                return;
            }

            // Render Preview Card
            this.renderPreview(data.metadata);
            
        } catch (error) {
            this.showErrorAlert("Connection Error", "Could not reach analyzer server.");
        } finally {
            this.setLoading(this.analyzeBtn, false);
        }
    }

    renderPreview(meta) {
        if (!this.previewCard) return;

        document.getElementById('preview-title').innerText = meta.title;
        document.getElementById('preview-author').innerText = meta.author;
        document.getElementById('preview-provider').innerText = meta.provider;
        document.getElementById('preview-license').innerText = meta.license_type;
        document.getElementById('preview-duration').innerText = this.formatDuration(meta.duration);
        
        const thumb = document.getElementById('preview-thumb');
        if (thumb) thumb.src = meta.thumbnail_url || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400';

        // Set Form Format Options
        const formatSelect = document.getElementById('format-select');
        formatSelect.innerHTML = '';
        meta.formats.forEach(f => {
            const opt = document.createElement('option');
            opt.value = f.id;
            opt.innerText = f.label;
            formatSelect.appendChild(opt);
        });

        // Store active URL inside hidden form input
        document.getElementById('hidden-url').value = meta.source_url;

        // Show card
        this.previewCard.classList.remove('d-none');
    }

    async startDownload(e) {
        e.preventDefault();
        
        const url = document.getElementById('hidden-url').value;
        const formatSelect = document.getElementById('format-select');
        const format = formatSelect.value;
        const quality = formatSelect.options[formatSelect.selectedIndex].text;

        const submitBtn = this.downloaderForm.querySelector('button[type="submit"]');
        this.setLoading(submitBtn, true);

        try {
            const response = await fetch('/api/download', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url, format, quality })
            });

            const data = await response.json();

            if (data.success) {
                // Clear state
                this.previewCard.classList.add('d-none');
                this.urlInput.value = '';
                this.fetchQueue();
            } else {
                this.showErrorAlert("Download Error", data.message);
            }
        } catch (error) {
            this.showErrorAlert("Connection Error", "Failed to initiate download task.");
        } finally {
            this.setLoading(submitBtn, false);
        }
    }

    async handleFileUpload() {
        const file = this.fileUploadInput.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('media_file', file);

        this.setLoading(this.uploadBtn || this.analyzeBtn, true);

        try {
            const response = await fetch('/api/upload', {
                method: 'POST',
                body: formData
            });

            const data = await response.json();

            if (data.success) {
                this.fetchQueue();
                this.fileUploadInput.value = '';
            } else {
                this.showErrorAlert("Upload Error", data.message);
            }
        } catch (error) {
            this.showErrorAlert("Connection Error", "Failed to upload file.");
        } finally {
            this.setLoading(this.uploadBtn || this.analyzeBtn, false);
        }
    }

    async fetchQueue() {
        try {
            const response = await fetch('/api/queue/status');
            const data = await response.json();
            
            if (data.success && this.queueContainer) {
                this.renderQueueList(data.queue);
            }
        } catch (e) {
            console.error("Failed to fetch queue status:", e);
        }
    }

    async triggerWorker() {
        // Runs background worker automatically via HTTP request
        try {
            await fetch('/api/work', { method: 'POST' });
        } catch (e) {
            // Suppress background triggers errors
        }
    }

    renderQueueList(queue) {
        if (queue.length === 0) {
            this.queueContainer.innerHTML = `
                <div class="text-center py-4 text-muted">
                    <i class="bi bi-inbox fs-2 d-block mb-2"></i>
                    <span data-i18n="no_active_jobs">${this.app.t('no_active_jobs')}</span>
                </div>
            `;
            return;
        }

        let html = '';
        queue.forEach(item => {
            const statusLabel = this.app.t('download_' + item.status);
            let statusBadgeClass = 'badge-processing';
            
            if (item.status === 'completed') statusBadgeClass = 'badge-completed';
            if (item.status === 'failed') statusBadgeClass = 'badge-failed';

            html += `
                <div class="card-premium border-0 p-3 mb-2" style="background-color: var(--bg-input);">
                    <div class="d-flex align-items-center gap-3">
                        <img src="${item.thumbnail_url || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400'}" 
                             style="width: 60px; height: 45px; object-fit: cover; border-radius: 8px;" />
                        <div class="flex-grow-1 min-width-0">
                            <h6 class="mb-1 text-truncate">${item.title}</h6>
                            <div class="d-flex align-items-center gap-2">
                                <span class="badge badge-premium ${statusBadgeClass}">${statusLabel}</span>
                                <small class="text-muted">${item.provider_name} • ${item.quality}</small>
                            </div>
                        </div>
                        <div class="text-end" style="width: 100px;">
                            <span class="fw-bold">${item.progress}%</span>
                        </div>
                    </div>
                    
                    ${item.status === 'downloading' || item.status === 'processing' ? `
                        <div class="progress-container mt-2">
                            <div class="progress-fill" style="width: ${item.progress}%"></div>
                        </div>
                    ` : ''}
                    
                    ${item.status === 'failed' ? `
                        <div class="text-danger mt-1 small">
                            <i class="bi bi-exclamation-triangle-fill"></i> ${item.error_message}
                        </div>
                    ` : ''}
                </div>
            `;
        });

        this.queueContainer.innerHTML = html;
    }

    setLoading(btn, isLoading) {
        if (!btn) return;
        if (isLoading) {
            btn.disabled = true;
            btn.dataset.originalHtml = btn.innerHTML;
            btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span> ...`;
        } else {
            btn.disabled = false;
            if (btn.dataset.originalHtml) {
                btn.innerHTML = btn.dataset.originalHtml;
            }
        }
    }

    showErrorAlert(title, text) {
        const modalHtml = `
            <div class="modal fade" id="errorModal" tabindex="-1" aria-hidden="true">
                <div class="modal-dialog modal-dialog-centered">
                    <div class="modal-content" style="background-color: var(--bg-secondary); border: 1.5px solid var(--border-color); border-radius: 16px; color: var(--text-primary);">
                        <div class="modal-header border-bottom-0 pb-0">
                            <h5 class="modal-title text-danger"><i class="bi bi-exclamation-octagon-fill me-2"></i>${title}</h5>
                            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
                        </div>
                        <div class="modal-body py-4">
                            <p class="mb-0 text-muted">${text}</p>
                        </div>
                        <div class="modal-footer border-top-0 pt-0">
                            <button type="button" class="btn btn-secondary-custom w-100" data-bs-dismiss="modal">Close</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        
        // Remove existing error modals
        const oldModal = document.getElementById('errorModal');
        if (oldModal) oldModal.remove();

        document.body.insertAdjacentHTML('beforeend', modalHtml);
        const myModal = new bootstrap.Modal(document.getElementById('errorModal'));
        myModal.show();
    }

    formatDuration(secs) {
        if (secs === 0) return 'N/A';
        const mins = Math.floor(secs / 60);
        const rem = secs % 60;
        return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
    }
}

// Instantiate on load
document.addEventListener('DOMContentLoaded', () => {
    const app = new AppManager();
    window.downloader = new MediaDownloader(app);
});
