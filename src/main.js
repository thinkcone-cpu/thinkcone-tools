import './style.css';
import { createIcons, icons } from 'lucide';
import { TOOLS, TOOL_CATEGORIES } from './toolsData.js';
import { accessManager } from './accessManager.js';
import {
  createSamplePdf,
  createSampleImage,
  renderPdfThumbnails,
  renderAllPagesThumbnails,
  createBlankPageThumbnailDataUrl,
  mergePdfs,
  splitPdf,
  compressPdf,
  rotatePdf,
  organizePdf,
  pdfToImages,
  imagesToPdf,
  pdfToText,
  watermarkPdf,
  addPageNumbers,
  protectPdf,
  unlockPdf,
  convertPngToJpg,
  convertJpgToPng,
  applyPdfEdits,
  downloadFile,
  isPdfEncrypted,
  UserFacingError,
} from './pdfEngine.js';
import { PdfEditor } from './pdfEditor.js';

// Application State
const state = {
  currentView: 'home', // 'home' | 'tool'
  activeToolId: null,
  activeCategory: 'all',
  searchQuery: '',
  theme: localStorage.getItem('tc_theme') || 'light',
  access: accessManager.getState(),
  
  // Tool Studio state
  selectedFiles: [],
  thumbnails: [],
  totalPages: 0,
  isProcessing: false,
  progress: 0,
  progressText: '',
  result: null,

  // Tool Specific Options
  toolOptions: {
    // split
    splitMode: 'all',
    splitRange: '1',
    splitSelectedPages: [], // for 'selected' mode — array of 0-based page indices
    // compress
    compressLevel: 'recommended',
    // rotate
    rotateAngle: 90,
    rotateScope: 'all',
    rotatePerPage: {}, // {pageIndex: angleDelta} for per-page rotation
    // organize (iLovePDF Style)
    pageOrder: [],
    organizePages: [],
    organizeInitialPages: [],
    organizeCustomFilename: '',
    // pdf-to-jpg / pdf-to-png
    imgScale: 1.5,
    // jpg-to-pdf
    orientation: 'portrait',
    imgMargin: 20,
    imgAutoOrient: true,
    imgCustomFilename: '',
    // merge
    mergeFilename: '',
    // watermark
    watermarkText: 'THINKCONE TOOLS',
    watermarkSize: 42,
    watermarkColor: '#dcbd54',
    watermarkOpacity: 0.35,
    watermarkRotation: 45,
    watermarkPosition: 'center',
    // page-numbers
    pageNumberFormat: 'page_of_total',
    pageNumberPosition: 'bottom-center',
    pageNumberStart: 1,
    skipFirstPageNum: false,
    // protect / unlock
    password: '',
    confirmPassword: '',
    // png-to-jpg & jpg-to-png
    pngQuality: 0.92,
    pngBgColor: '#ffffff',
    // edit-pdf (Sejda-style PDF Editor)
    editorPagesEdits: {},
  },

  // Navigation Drawers
  mobileMenuOpen: false,
};

// Apply initial theme
document.documentElement.setAttribute('data-theme', state.theme);

// Subscribe to access manager changes
accessManager.subscribe((newAccess) => {
  state.access = newAccess;
  renderHeaderActions();
});

/**
 * Toast Notification Helper
 */
function showToast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const icon = type === 'success' ? 'check-circle' : type === 'error' ? 'alert-circle' : 'info';
  const color = type === 'success' ? 'var(--accent-green)' : type === 'error' ? '#dc2626' : 'var(--accent-gold)';
  toast.innerHTML = `
    <i data-lucide="${icon}" style="color: ${color}; flex-shrink: 0;"></i>
    <span class="toast-message"></span>
    <button class="toast-close" aria-label="Dismiss message">&times;</button>
  `;
  toast.querySelector('.toast-message').textContent = message; // never inject file names as HTML
  root.appendChild(toast);
  createIcons({ icons, root: toast });
  const dismiss = () => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  };
  toast.querySelector('.toast-close').addEventListener('click', dismiss);
  setTimeout(dismiss, type === 'error' ? 9000 : 3500);
}

/**
 * Format bytes to readable string
 */
function formatBytes(bytes, decimals = 1) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * Mobile Drawer Controls
 */
function toggleMobileMenu() {
  state.mobileMenuOpen = !state.mobileMenuOpen;
  const drawer = document.getElementById('mobile-nav-drawer');
  const backdrop = document.getElementById('mobile-nav-backdrop');
  if (drawer && backdrop) {
    if (state.mobileMenuOpen) {
      drawer.classList.add('open');
      backdrop.classList.add('open');
      document.body.style.overflow = 'hidden';
    } else {
      drawer.classList.remove('open');
      backdrop.classList.remove('open');
      document.body.style.overflow = '';
    }
  }
}

function closeMobileMenu() {
  state.mobileMenuOpen = false;
  const drawer = document.getElementById('mobile-nav-drawer');
  const backdrop = document.getElementById('mobile-nav-backdrop');
  if (drawer && backdrop) {
    drawer.classList.remove('open');
    backdrop.classList.remove('open');
    document.body.style.overflow = '';
  }
}

/**
 * Render Main App Shell
 */
function renderApp() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <!-- Top Navigation Header -->
    <header class="app-header">
      <div class="header-container">
        <!-- Professional Logo Lockup: [Logo Icon] Thinkcone Tools -->
        <a class="brand-logo" id="logo-home-btn" title="Thinkcone Tools — Centre of thinking">
          <div class="logo-icon-wrap">
            <img src="/thinkcone-icon.png" alt="Thinkcone Tools Logo" />
          </div>
          <div class="brand-titles-col">
            <div class="brand-title-main">
              <span>Thinkcone</span> <span class="brand-gold">Tools</span>
            </div>
            <div class="brand-tagline-sub">Centre of thinking</div>
          </div>
        </a>

        <!-- Desktop & Laptop Navigation Bar -->
        <nav class="header-nav">
          <a class="nav-link ${state.activeToolId === 'edit-pdf' ? 'active' : ''}" data-nav-tool="edit-pdf">PDF Editor</a>
          <a class="nav-link ${state.activeToolId === 'merge' ? 'active' : ''}" data-nav-tool="merge">Merge PDF</a>
          <a class="nav-link ${state.activeToolId === 'split' ? 'active' : ''}" data-nav-tool="split">Split PDF</a>
          <a class="nav-link ${state.activeToolId === 'compress' ? 'active' : ''}" data-nav-tool="compress">Compress PDF</a>
          <a class="nav-link ${state.activeToolId === 'protect' ? 'active' : ''}" data-nav-tool="protect">Protect PDF</a>
          <a class="nav-link ${state.currentView === 'home' ? 'active' : ''}" id="nav-all-tools">All Tools</a>
        </nav>

        <div class="header-actions" id="header-actions-slot">
          <!-- Populated by renderHeaderActions() -->
        </div>
      </div>
    </header>

    <!-- Mobile Drawer Navigation -->
    <div class="mobile-nav-backdrop ${state.mobileMenuOpen ? 'open' : ''}" id="mobile-nav-backdrop"></div>
    <div class="mobile-nav-drawer ${state.mobileMenuOpen ? 'open' : ''}" id="mobile-nav-drawer">
      <div class="mobile-nav-header">
        <div class="brand-logo">
          <div class="logo-icon-wrap" style="width: 34px; height: 34px;">
            <img src="/thinkcone-icon.png" alt="Thinkcone Tools" />
          </div>
          <div class="brand-titles-col">
            <div class="brand-title-main" style="font-size: 1.15rem;">
              <span>Thinkcone</span> <span class="brand-gold">Tools</span>
            </div>
            <div class="brand-tagline-sub">Centre of thinking</div>
          </div>
        </div>
        <button class="mobile-nav-close mobile-nav-close-btn" id="mobile-nav-close-btn" aria-label="Close menu">
          <i data-lucide="x" style="width: 20px; height: 20px;"></i>
        </button>
      </div>

      <div class="mobile-nav-body">
        <div class="mobile-nav-section-title">Popular Tools</div>
        <div class="mobile-nav-links">
          <a class="mobile-nav-item ${state.activeToolId === 'edit-pdf' ? 'active' : ''}" data-mobile-tool="edit-pdf">
            <i data-lucide="file-edit" style="width: 18px; height: 18px; color: var(--accent-gold);"></i>
            <span>PDF Editor</span>
          </a>
          <a class="mobile-nav-item ${state.activeToolId === 'merge' ? 'active' : ''}" data-mobile-tool="merge">
            <i data-lucide="layers" style="width: 18px; height: 18px; color: #005043;"></i>
            <span>Merge PDF</span>
          </a>
          <a class="mobile-nav-item ${state.activeToolId === 'organize' ? 'active' : ''}" data-mobile-tool="organize">
            <i data-lucide="grid" style="width: 18px; height: 18px; color: #e11d48;"></i>
            <span>Organize PDF</span>
          </a>
          <a class="mobile-nav-item ${state.activeToolId === 'split' ? 'active' : ''}" data-mobile-tool="split">
            <i data-lucide="scissors" style="width: 18px; height: 18px; color: #0d7462;"></i>
            <span>Split PDF</span>
          </a>
          <a class="mobile-nav-item ${state.activeToolId === 'compress' ? 'active' : ''}" data-mobile-tool="compress">
            <i data-lucide="minimize-2" style="width: 18px; height: 18px; color: #10b981;"></i>
            <span>Compress PDF</span>
          </a>
          <a class="mobile-nav-item ${state.activeToolId === 'png-to-jpg' ? 'active' : ''}" data-mobile-tool="png-to-jpg">
            <i data-lucide="image" style="width: 18px; height: 18px; color: #0284c7;"></i>
            <span>PNG to JPG</span>
          </a>
          <a class="mobile-nav-item ${state.activeToolId === 'jpg-to-png' ? 'active' : ''}" data-mobile-tool="jpg-to-png">
            <i data-lucide="file-image" style="width: 18px; height: 18px; color: #10b981;"></i>
            <span>JPG to PNG</span>
          </a>
          <a class="mobile-nav-item ${state.activeToolId === 'pdf-to-jpg' ? 'active' : ''}" data-mobile-tool="pdf-to-jpg">
            <i data-lucide="image" style="width: 18px; height: 18px; color: #0284c7;"></i>
            <span>PDF to JPG</span>
          </a>
          <a class="mobile-nav-item" id="mobile-all-tools-btn">
            <i data-lucide="grid" style="width: 18px; height: 18px; color: var(--accent-gold);"></i>
            <span>All ${TOOLS.length} Tools</span>
          </a>
        </div>

        <div class="mobile-nav-section-title" style="margin-top: 22px;">Tool Categories</div>
        <div class="mobile-cat-pills">
          ${TOOL_CATEGORIES.map(
            (c) => `
            <button class="mobile-cat-btn ${state.activeCategory === c.id ? 'active' : ''}" data-cat-id="${c.id}">
              ${c.name}
            </button>
          `
          ).join('')}
        </div>

        <div class="mobile-nav-footer">
          <div class="mobile-free-notice" style="padding: 12px; background: var(--bg-subtle); border-radius: var(--radius-md); border: 1px solid var(--border-subtle);">
            <div style="display: flex; align-items: center; gap: 8px; font-weight: 800; font-size: 0.92rem; color: #10b981;">
              <i data-lucide="check-circle" style="width: 17px; height: 17px;"></i>
              <span>100% Free Forever</span>
            </div>
            <p style="font-size: 0.78rem; color: var(--text-muted); margin-top: 4px; line-height: 1.45;">
              Zero registration. Unlimited conversions and complete privacy right in your browser.
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- Main View Container -->
    <main id="main-content-view" style="flex: 1;">
      ${state.currentView === 'home' ? renderHomeView() : renderToolStudioView()}
    </main>

    <!-- Global Modals Slot -->
    <div id="modal-container-slot"></div>

    <!-- Redesigned Responsive Footer -->
    <footer class="app-footer">
      <div class="footer-inner">
        <div class="footer-top-grid">
          <div class="footer-brand-col">
            <div class="brand-logo" style="margin-bottom: 12px;">
              <div class="logo-icon-wrap" style="width: 40px; height: 40px;">
                <img src="/thinkcone-icon.png" alt="Thinkcone Logo" />
              </div>
              <div class="brand-titles-col">
                <div style="font-weight: 800; font-size: 1.2rem; color: #ffffff;">
                  <span>Thinkcone</span> <span class="brand-gold">Tools</span>
                </div>
                <div class="brand-tagline-sub" style="color: #cbd5e1;">Centre of thinking</div>
              </div>
            </div>
            <p class="footer-brand-desc">
              Professional, private, 100% client-side document and image processing suite. Engineered for students, researchers, academics, and professionals.
            </p>
            <div class="footer-badge-pill">
              <i data-lucide="shield-check" style="width: 15px; height: 15px; color: var(--accent-gold);"></i>
              <span>Zero Server Uploads • In-Browser Execution</span>
            </div>
          </div>

          <div class="footer-col">
            <h4>Organize & Optimize</h4>
            <a class="footer-link" data-footer-tool="merge">Merge PDF</a>
            <a class="footer-link" data-footer-tool="split">Split PDF</a>
            <a class="footer-link" data-footer-tool="compress">Compress PDF</a>
            <a class="footer-link" data-footer-tool="organize">Organize PDF</a>
            <a class="footer-link" data-footer-tool="rotate">Rotate PDF</a>
          </div>

          <div class="footer-col">
            <h4>Convert & Media</h4>
            <a class="footer-link" data-footer-tool="png-to-jpg">PNG to JPG Converter</a>
            <a class="footer-link" data-footer-tool="jpg-to-png">JPG to PNG Converter</a>
            <a class="footer-link" data-footer-tool="pdf-to-jpg">PDF to JPG Extraction</a>
            <a class="footer-link" data-footer-tool="pdf-to-png">PDF to PNG Extraction</a>
            <a class="footer-link" data-footer-tool="jpg-to-pdf">JPG to PDF</a>
            <a class="footer-link" data-footer-tool="pdf-to-text">PDF to Unicode Text</a>
          </div>

          <div class="footer-col">
            <h4>Security & Free Access</h4>
            <a class="footer-link" data-footer-tool="edit-pdf" style="color: var(--accent-gold); font-weight: 700;">PDF Editor</a>
            <a class="footer-link" data-footer-tool="watermark">Watermark PDF</a>
            <a class="footer-link" data-footer-tool="page-numbers">Page Numbers</a>
            <a class="footer-link" data-footer-tool="protect">Protect with Password</a>
            <a class="footer-link" data-footer-tool="unlock">Unlock PDF</a>
            <span class="footer-link" style="color: var(--accent-gold); font-weight: 700; cursor: default;">★ 100% Free Forever</span>
          </div>
        </div>

        <div class="footer-bottom-bar">
          <div class="footer-copy">
            © 2026 Thinkcone Tools • Centre of thinking • 100% Local In-Browser Execution
          </div>
          <div class="footer-bottom-links">
            <a class="footer-link" id="footer-privacy-btn">Privacy Guarantee</a>
            <span style="color: var(--text-muted); font-size: 0.85rem;">•</span>
            <span style="color: var(--accent-gold); font-size: 0.85rem; font-weight: 700;">No Account Required</span>
            <span style="color: var(--text-muted); font-size: 0.85rem;">•</span>
            <span style="color: #10b981; font-size: 0.85rem; font-weight: 700;">Unlimited Free Use</span>
          </div>
        </div>
      </div>
    </footer>
  `;

  renderHeaderActions();
  attachGlobalListeners();
  createIcons({ icons });
}

/**
 * Render Header Actions (Theme, Free Badge, Mobile Menu)
 */
function renderHeaderActions() {
  const slot = document.getElementById('header-actions-slot');
  if (!slot) return;

  slot.innerHTML = `
    <div class="free-forever-badge" title="100% Free & Unlimited • No Login Required">
      <i data-lucide="sparkles" style="width: 14px; height: 14px; color: var(--accent-gold);"></i>
      <span class="free-badge-text">100% Free • No Login</span>
    </div>

    <button class="theme-toggle-btn" id="theme-toggle-btn" title="Toggle Theme" aria-label="Toggle theme">
      <i data-lucide="${state.theme === 'dark' ? 'sun' : 'moon'}" style="width: 18px; height: 18px;"></i>
    </button>

    <button class="mobile-menu-btn" id="mobile-menu-toggle-btn" aria-label="Toggle navigation menu">
      <i data-lucide="menu" style="width: 22px; height: 22px;"></i>
    </button>
  `;

  createIcons({ icons, root: slot });

  // Attach button events
  slot.querySelector('#theme-toggle-btn')?.addEventListener('click', toggleTheme);
  slot.querySelector('#mobile-menu-toggle-btn')?.addEventListener('click', toggleMobileMenu);
}

/**
 * Toggle Dark / Light Theme
 */
function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('tc_theme', state.theme);
  document.documentElement.setAttribute('data-theme', state.theme);
  renderHeaderActions();
}

/**
 * Render Home View (Hero, Search, Category Tabs, Tool Cards)
 */
function getFilteredTools() {
  const q = state.searchQuery.trim().toLowerCase();
  return TOOLS.filter((tool) => {
    const matchesCategory = state.activeCategory === 'all' || tool.category === state.activeCategory;
    const matchesSearch =
      !q ||
      tool.name.toLowerCase().includes(q) ||
      tool.shortDesc.toLowerCase().includes(q) ||
      tool.category.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });
}

/** Category tabs + tool grid. Re-rendered on its own so the search box keeps focus. */
function renderHomeResults() {
  const filteredTools = getFilteredTools();
  const categoryCounts = TOOL_CATEGORIES.reduce((acc, cat) => {
    acc[cat.id] = cat.id === 'all' ? TOOLS.length : TOOLS.filter((t) => t.category === cat.id).length;
    return acc;
  }, {});

  return `
    <div class="th-tabs" role="tablist" aria-label="Tool categories">
      ${TOOL_CATEGORIES.map(
        (cat) => `
        <button class="th-tab ${state.activeCategory === cat.id ? 'active' : ''}" data-cat-id="${cat.id}" role="tab" aria-selected="${state.activeCategory === cat.id}">
          ${cat.name} <span class="th-tab-count">${categoryCounts[cat.id] || 0}</span>
        </button>`
      ).join('')}
    </div>

    <p class="th-status" aria-live="polite">
      ${
        state.searchQuery
          ? `${filteredTools.length} ${filteredTools.length === 1 ? 'tool' : 'tools'} matching “${escapeHtml(state.searchQuery)}”`
          : `${filteredTools.length} ${filteredTools.length === 1 ? 'tool' : 'tools'}`
      }
    </p>

    <div class="th-grid">
      ${
        filteredTools.length > 0
          ? filteredTools
              .map(
                (tool) => `
        <button type="button" class="th-card" data-tool-card-id="${tool.id}" style="--tc: ${tool.color}; --tc-bg: ${tool.bgColor};">
          <span class="th-card-icon"><i data-lucide="${tool.icon}" style="width: 24px; height: 24px;"></i></span>
          <span class="th-card-body">
            <span class="th-card-name">${tool.name}</span>
            <span class="th-card-desc">${tool.shortDesc}</span>
          </span>
        </button>`
              )
              .join('')
          : `
        <div class="empty-tools-state th-empty">
          <h3>No matching tools</h3>
          <p>Nothing matches “${escapeHtml(state.searchQuery)}”. Try a different word, such as “merge”, “compress” or “JPG”.</p>
          <button class="btn-primary" id="reset-search-btn" style="margin-top: 14px;">
            <span>Show all tools</span>
          </button>
        </div>`
      }
    </div>
  `;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderHomeView() {
  return `
    <section class="th-hero">
      <h1 class="th-title">Free PDF &amp; image tools</h1>
      <p class="th-sub">
        Merge, split, compress, edit and convert your files. Everything runs in your browser, so your documents are never uploaded.
      </p>
      <div class="th-search">
        <i data-lucide="search" class="th-search-icon" style="width: 20px; height: 20px;"></i>
        <input
          type="search"
          id="tool-search-input"
          class="th-search-input"
          placeholder="Search ${TOOLS.length} tools: merge, compress, PNG to JPG..."
          aria-label="Search tools"
          value="${escapeHtml(state.searchQuery)}"
          autocomplete="off"
        />
        <span class="th-kbd" aria-hidden="true"><kbd>/</kbd></span>
      </div>
    </section>

    <section class="th-results" id="home-results">
      ${renderHomeResults()}
    </section>

    <section class="th-why" aria-label="Why use Thinkcone Tools">
      <div class="th-why-item">
        <i data-lucide="shield-check" style="width: 24px; height: 24px;"></i>
        <div>
          <h3>Private by design</h3>
          <p>Files are processed on your device and never sent to a server.</p>
        </div>
      </div>
      <div class="th-why-item">
        <i data-lucide="badge-check" style="width: 24px; height: 24px;"></i>
        <div>
          <h3>Free, no account</h3>
          <p>No sign-up, no daily limits and no watermark added to your files.</p>
        </div>
      </div>
      <div class="th-why-item">
        <i data-lucide="monitor-smartphone" style="width: 24px; height: 24px;"></i>
        <div>
          <h3>Works on any device</h3>
          <p>Use it on a computer, tablet or phone, in any modern browser.</p>
        </div>
      </div>
    </section>
  `;
}

/**
 * Render Tool Studio View (Stage + Controls Sidebar)
 */
function renderToolStudioView() {
  const tool = TOOLS.find((t) => t.id === state.activeToolId);
  if (!tool) return '<div>Tool not found</div>';

  const isEditor = tool.id === 'edit-pdf' && state.selectedFiles.length > 0 && !state.result && !state.isProcessing;

  return `
    <div class="tool-studio ${isEditor ? 'editor-full-studio' : ''}">
      <div class="studio-header" ${isEditor ? 'style="display: none;"' : ''}>
        <div class="studio-title-area">
          <button class="back-btn" id="studio-back-btn">
            <i data-lucide="arrow-left" style="width: 16px; height: 16px;"></i>
            <span>All Tools</span>
          </button>
          <div class="studio-title-text">
            <h1>${tool.name}</h1>
            <p>${tool.detailedDesc}</p>
          </div>
        </div>

        <div style="display: flex; gap: 10px; align-items: center;">
          <div class="free-forever-badge" title="100% Free & Unlimited">
            <i data-lucide="check-circle" style="width: 14px; height: 14px; color: #10b981;"></i>
            <span>100% Free & Unlimited</span>
          </div>
        </div>
      </div>

      <div class="studio-layout ${isEditor ? 'editor-full-mode' : ''}" style="${isEditor ? 'grid-template-columns: minmax(0, 1fr); gap: 0;' : ''}">
        <!-- Interactive Stage -->
        <div class="studio-stage ${isEditor ? 'editor-stage-full' : ''}" id="studio-stage-container" style="${isEditor ? 'padding: 0; background: transparent; border: none; box-shadow: none;' : ''}">
          ${renderStudioStageContent(tool)}
        </div>

        <!-- Sidebar Configuration Options (Hidden in editor mode since editor has its own top ribbon) -->
        ${
          !isEditor
            ? `
          <div class="studio-sidebar" id="studio-sidebar-container">
            ${renderStudioSidebarContent(tool)}
          </div>
        `
            : ''
        }
      </div>
    </div>
  `;
}

/**
 * Render Interactive Organize PDF Workspace (iLovePDF Style)
 */
function renderOrganizeWorkspace(tool) {
  const pages = state.toolOptions.organizePages || [];
  const files = state.selectedFiles || [];
  const uniqueFilesCount = new Set(pages.filter((p) => !p.isBlank).map((p) => p.fileIndex)).size;
  const blankCount = pages.filter((p) => p.isBlank).length;

  return `
    <div class="organize-workspace-container">
      <!-- Hidden file input for appending more PDFs -->
      <input type="file" id="organize-file-input" accept=".pdf" multiple style="display: none;" />

      <!-- Sticky Top Actions Bar (iLovePDF Style) -->
      <div class="organize-top-toolbar">
        <div class="organize-toolbar-group">
          <button class="organize-btn btn-primary-accent" id="organize-add-files-btn" title="Add more PDF files to organize">
            <i data-lucide="plus" style="width: 16px; height: 16px;"></i>
            <span>Add Files</span>
          </button>

          <button class="organize-btn" id="organize-add-blank-btn" title="Insert a blank page">
            <i data-lucide="file-plus" style="width: 16px; height: 16px;"></i>
            <span>Blank Page</span>
          </button>

          <div class="organize-toolbar-divider"></div>

          <button class="organize-btn btn-icon-only" id="organize-rot-all-left" title="Rotate all pages counter-clockwise (-90°)">
            <i data-lucide="rotate-ccw" style="width: 15px; height: 15px;"></i>
          </button>

          <button class="organize-btn btn-icon-only" id="organize-rot-all-right" title="Rotate all pages clockwise (+90°)">
            <i data-lucide="rotate-cw" style="width: 15px; height: 15px;"></i>
          </button>

          <div class="organize-toolbar-divider"></div>

          <!-- Sort dropdown -->
          <div class="organize-dropdown-wrap">
            <button class="organize-btn" id="organize-sort-toggle-btn" title="Sort pages">
              <i data-lucide="arrow-down-up" style="width: 15px; height: 15px;"></i>
              <span>Sort</span>
              <i data-lucide="chevron-down" style="width: 12px; height: 12px;"></i>
            </button>
            <div class="organize-dropdown-menu hidden" id="organize-sort-menu">
              <button class="organize-dropdown-item" data-org-sort="original">
                <i data-lucide="history" style="width: 14px; height: 14px;"></i>
                <span>Original Order</span>
              </button>
              <button class="organize-dropdown-item" data-org-sort="reverse">
                <i data-lucide="arrow-up-down" style="width: 14px; height: 14px;"></i>
                <span>Reverse Order</span>
              </button>
              <button class="organize-dropdown-item" data-org-sort="name">
                <i data-lucide="arrow-down-a-z" style="width: 14px; height: 14px;"></i>
                <span>By File Name (A-Z)</span>
              </button>
            </div>
          </div>

          <button class="organize-btn" id="organize-reset-btn" title="Reset all changes to original order">
            <i data-lucide="refresh-cw" style="width: 14px; height: 14px;"></i>
            <span>Reset</span>
          </button>
        </div>

        <div class="organize-toolbar-group">
          <div class="organize-stat-badge">
            <i data-lucide="layers" style="width: 14px; height: 14px; color: var(--primary);"></i>
            <span><strong>${pages.length}</strong> ${pages.length === 1 ? 'Page' : 'Pages'}</span>
            ${uniqueFilesCount > 1 ? `<span class="stat-bullet">•</span><span>${uniqueFilesCount} Files</span>` : ''}
            ${blankCount > 0 ? `<span class="stat-bullet">•</span><span>${blankCount} Blank</span>` : ''}
          </div>
          <button class="organize-btn btn-icon-only text-danger" id="organize-clear-all-btn" title="Remove all files and start over">
            <i data-lucide="trash-2" style="width: 15px; height: 15px;"></i>
          </button>
        </div>
      </div>

      <!-- Drag & Drop Hint Banner -->
      <div class="organize-hint-banner">
        <i data-lucide="info" style="width: 16px; height: 16px; color: var(--primary); flex-shrink: 0;"></i>
        <span>Drag pages to rearrange them (on a touch screen use the arrow buttons). Rotate, duplicate or delete a page with the buttons on it.</span>
      </div>

      <!-- Responsive Grid of Interactive Cards (iLovePDF Style) -->
      ${
        pages.length === 0
          ? `
        <div class="organize-empty-stage">
          <i data-lucide="file" style="width: 48px; height: 48px; color: var(--text-muted); opacity: 0.6; margin-bottom: 12px;"></i>
          <h3 style="font-size: 1.2rem; font-weight: 700; color: var(--text-main); margin-bottom: 6px;">No pages in document</h3>
          <p style="color: var(--text-muted); font-size: 0.9rem;">All pages were removed. Click below to add files or blank pages.</p>
          <div style="display: flex; gap: 10px; margin-top: 16px;">
            <button class="btn-primary" id="organize-empty-add-btn">
              <i data-lucide="plus" style="width: 16px; height: 16px;"></i> Add PDF Files
            </button>
            <button class="btn-outline" id="organize-empty-blank-btn">
              <i data-lucide="file-plus" style="width: 16px; height: 16px;"></i> Add Blank Page
            </button>
          </div>
        </div>
      `
          : `
        <div class="organize-grid" id="organize-grid-container">
          ${pages
            .map(
              (item, idx) => `
            <div class="organize-card ${item.isBlank ? 'is-blank-page' : ''}" 
                 data-org-idx="${idx}" 
                 draggable="true" 
                 title="Drag to rearrange position">
              
              <!-- Card Header: Order Badge & Document Tag -->
              <div class="org-card-header">
                <div class="org-order-badge">${idx + 1}</div>
                ${
                  !item.isBlank && files.length > 1
                    ? `
                  <div class="org-file-tag" title="${item.fileName}">
                    ${item.fileName}
                  </div>
                `
                    : ''
                }
                ${
                  item.isBlank
                    ? `
                  <div class="org-blank-badge">Blank</div>
                `
                    : ''
                }
              </div>

              <!-- Card Thumbnail Box with CSS Rotation -->
              <div class="org-card-thumb-wrap">
                ${
                  item.isBlank
                    ? `
                  <div class="org-blank-page-view">
                    <i data-lucide="file" style="width: 32px; height: 32px; stroke-dasharray: 4; color: #94a3b8;"></i>
                    <span>Blank Page</span>
                  </div>
                `
                    : `
                  <div class="org-img-rotator" style="transform: rotate(${item.rotation}deg);">
                    <img src="${item.dataUrl}" alt="Page ${item.pageNumber}" class="org-thumb-img" />
                  </div>
                `
                }

                <!-- iLovePDF-Style Hover Action Buttons Overlay -->
                <div class="org-hover-overlay">
                  <button class="org-circle-btn" data-org-rot-left="${idx}" title="Rotate Left (-90°)">
                    <i data-lucide="rotate-ccw" style="width: 14px; height: 14px;"></i>
                  </button>
                  <button class="org-circle-btn" data-org-rot-right="${idx}" title="Rotate Right (+90°)">
                    <i data-lucide="rotate-cw" style="width: 14px; height: 14px;"></i>
                  </button>
                  <button class="org-circle-btn" data-org-dup="${idx}" title="Duplicate page">
                    <i data-lucide="copy" style="width: 14px; height: 14px;"></i>
                  </button>
                  <button class="org-circle-btn delete" data-org-del="${idx}" title="Delete page">
                    <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
                  </button>
                </div>
              </div>

              <!-- Card Footer: Original Page Number & Rotation Badge -->
              <div class="org-card-footer">
                <span class="org-page-num">${item.isBlank ? 'Blank' : `Page ${item.pageNumber}`}</span>
                <span class="org-move-btns">
                  <button type="button" class="org-move-btn" data-org-move="${idx}" data-dir="-1" aria-label="Move page ${idx + 1} earlier" title="Move earlier" ${idx === 0 ? 'disabled' : ''}>
                    <i data-lucide="arrow-left" style="width: 16px; height: 16px;"></i>
                  </button>
                  <button type="button" class="org-move-btn" data-org-move="${idx}" data-dir="1" aria-label="Move page ${idx + 1} later" title="Move later" ${idx === pages.length - 1 ? 'disabled' : ''}>
                    <i data-lucide="arrow-right" style="width: 16px; height: 16px;"></i>
                  </button>
                </span>
                ${
                  item.rotation !== 0
                    ? `
                  <span class="org-rot-pill" title="Rotated ${item.rotation}°">
                    <i data-lucide="rotate-cw" style="width: 10px; height: 10px;"></i> ${item.rotation}°
                  </span>
                `
                    : ''
                }
              </div>

            </div>
          `
            )
            .join('')}
        </div>
      `
      }
    </div>
  `;
}

/**
 * Render Organize PDF Sidebar (iLovePDF Style)
 */
function renderOrganizeSidebar() {
  const pages = state.toolOptions.organizePages || [];
  const files = state.selectedFiles || [];
  const rotatedPages = pages.filter((p) => p.rotation !== 0).length;
  const blankPages = pages.filter((p) => p.isBlank).length;

  return `
    <div class="organize-sidebar-panel">
      <div class="form-group">
        <label class="form-label" style="display: flex; align-items: center; justify-content: space-between;">
          <span>Output PDF File Name</span>
          <i data-lucide="file-edit" style="width: 14px; height: 14px; color: var(--text-muted);"></i>
        </label>
        <input 
          type="text" 
          class="form-input" 
          id="organize-filename-input" 
          value="${state.toolOptions.organizeCustomFilename || (files[0] ? files[0].name.replace(/\.[^/.]+$/, '') + '_organized.pdf' : 'organized_document.pdf')}" 
          placeholder="organized_document.pdf" 
        />
      </div>

      <div class="form-group">
        <label class="form-label">Document Summary</label>
        <div class="organize-summary-card">
          <div class="summary-row">
            <span class="summary-label"><i data-lucide="layers" style="width: 14px; height: 14px;"></i> Total Pages:</span>
            <span class="summary-value" style="font-weight: 800; color: var(--primary);">${pages.length}</span>
          </div>
          <div class="summary-row">
            <span class="summary-label"><i data-lucide="file-text" style="width: 14px; height: 14px;"></i> Source Documents:</span>
            <span class="summary-value">${files.length}</span>
          </div>
          ${
            rotatedPages > 0
              ? `
            <div class="summary-row">
              <span class="summary-label"><i data-lucide="rotate-cw" style="width: 14px; height: 14px; color: #f59e0b;"></i> Rotated Pages:</span>
              <span class="summary-value" style="color: #f59e0b; font-weight: 700;">${rotatedPages}</span>
            </div>
          `
              : ''
          }
          ${
            blankPages > 0
              ? `
            <div class="summary-row">
              <span class="summary-label"><i data-lucide="file-plus" style="width: 14px; height: 14px; color: #10b981;"></i> Blank Pages:</span>
              <span class="summary-value" style="color: #10b981; font-weight: 700;">${blankPages}</span>
            </div>
          `
              : ''
          }
        </div>
      </div>

      <!-- Quick Action Shortcuts in Sidebar -->
      <div class="form-group">
        <label class="form-label">Quick Page Actions</label>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
          <button class="btn-outline" id="sidebar-rot-all-left" style="font-size: 0.8rem; padding: 8px 10px; display: flex; align-items: center; justify-content: center; gap: 6px;">
            <i data-lucide="rotate-ccw" style="width: 13px; height: 13px;"></i> Rotate -90°
          </button>
          <button class="btn-outline" id="sidebar-rot-all-right" style="font-size: 0.8rem; padding: 8px 10px; display: flex; align-items: center; justify-content: center; gap: 6px;">
            <i data-lucide="rotate-cw" style="width: 13px; height: 13px;"></i> Rotate +90°
          </button>
          <button class="btn-outline" id="sidebar-add-blank" style="font-size: 0.8rem; padding: 8px 10px; display: flex; align-items: center; justify-content: center; gap: 6px;">
            <i data-lucide="file-plus" style="width: 13px; height: 13px;"></i> + Blank Page
          </button>
          <button class="btn-outline" id="sidebar-reverse-order" style="font-size: 0.8rem; padding: 8px 10px; display: flex; align-items: center; justify-content: center; gap: 6px;">
            <i data-lucide="arrow-up-down" style="width: 13px; height: 13px;"></i> Reverse Order
          </button>
        </div>
      </div>

      <div class="organize-tips-box">
        <div style="font-weight: 700; font-size: 0.85rem; margin-bottom: 6px; color: var(--text-main); display: flex; align-items: center; gap: 6px;">
          <i data-lucide="sparkles" style="width: 14px; height: 14px; color: var(--accent-gold);"></i>
          <span>Organize tips</span>
        </div>
        <ul style="margin: 0; padding-left: 18px; font-size: 0.8rem; color: var(--text-muted); line-height: 1.5;">
          <li>Drag & drop cards to reorder (on a touch screen, use the arrow buttons)</li>
          <li>Use the buttons on a card to rotate (↺/↻), duplicate, or delete</li>
          <li>Add multiple PDFs to combine & sort</li>
          <li>100% private, client-side execution</li>
        </ul>
      </div>
    </div>
  `;
}

/**
 * Render Studio Stage Content (Dropzone / Thumbnails / Progress / Success)
 */
function renderStudioStageContent(tool) {
  // 1. Success state
  if (state.result) {
    const hasMultipleItems = state.result.items && state.result.items.length > 1;
    const downloadLabel = state.result.type === 'zip'
      ? 'Download All Images (ZIP)'
      : state.result.type === 'png'
      ? 'Download PNG Image'
      : state.result.type === 'jpg'
      ? 'Download JPG Image'
      : state.result.type === 'txt'
      ? 'Download Text File'
      : 'Download PDF Document';

    return `
      <div class="success-card">
        <div class="success-check-icon">
          <i data-lucide="check" style="width: 44px; height: 44px;"></i>
        </div>
        <h2 class="success-title">Processing completed successfully!</h2>
        <p class="success-subtitle">
          Executed 100% in your local browser session. Ready for download.
        </p>

        <div class="stats-pill-row">
          <div class="metric-pill">
            <i data-lucide="file" style="width: 14px; height: 14px; display: inline; vertical-align: middle; margin-right: 4px;"></i>
            ${state.result.filename}
          </div>
          ${
            state.result.originalSize && state.result.compressedSize
              ? state.result.savedPercent > 0
                ? `<div class="metric-pill" style="color: var(--accent-green); font-weight: 800;">
                     ${formatBytes(state.result.originalSize)} → ${formatBytes(state.result.compressedSize)} · Saved ${state.result.savedPercent}%
                   </div>`
                : `<div class="metric-pill">${formatBytes(state.result.originalSize)} · No reduction possible</div>`
              : ''
          }
          ${
            state.result.size
              ? `<div class="metric-pill">${formatBytes(state.result.size)}</div>`
              : ''
          }
          ${
            state.result.stats
              ? `<div class="metric-pill">${state.result.stats.words} words • ${state.result.stats.pages} pages</div>`
              : ''
          }
        </div>

        ${state.result.note ? `<p class="result-note">${state.result.note}</p>` : ''}

        <button class="download-cta-btn" id="result-download-btn">
          <i data-lucide="download" style="width: 22px; height: 22px;"></i>
          <span>${downloadLabel}</span>
        </button>

        ${
          state.result.singleImage
            ? `
          <div style="max-width: 320px; width: 100%; border-radius: 12px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-subtle); box-shadow: var(--shadow-sm); margin-top: 8px;">
            <img src="${state.result.singleImage}" alt="${state.result.filename}" style="width: 100%; height: auto; display: block;" />
          </div>
          `
            : ''
        }

        ${
          hasMultipleItems
            ? `
          <div class="converted-images-section">
            <div class="converted-images-header">
              <h4>Converted Images (${state.result.items.length})</h4>
              <p>Download individual files below or get everything bundled in the ZIP archive above.</p>
            </div>
            <div class="converted-images-grid">
              ${state.result.items
                .map(
                  (item, idx) => `
                <div class="converted-image-card">
                  <div class="converted-img-preview">
                    <img src="${item.dataUrl}" alt="${item.filename}" />
                  </div>
                  <div class="converted-img-details">
                    <div class="converted-img-name" title="${item.filename}">${item.filename}</div>
                    <div class="converted-img-size">${formatBytes(item.size)}</div>
                  </div>
                  <button class="btn-download-single" data-download-single-img="${idx}">
                    <i data-lucide="download" style="width: 14px; height: 14px;"></i>
                    <span>Download</span>
                  </button>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
          `
            : ''
        }

        ${
          state.result.text
            ? `
          <div style="width: 100%; margin-top: 16px; text-align: left;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span style="font-weight: 700; font-size: 0.9rem;">Extracted Content Preview:</span>
              <button class="btn-outline" id="copy-extracted-text-btn" style="padding: 4px 10px; font-size: 0.8rem;">
                <i data-lucide="copy" style="width: 13px; height: 13px;"></i> Copy Text
              </button>
            </div>
            <textarea readonly style="width: 100%; height: 180px; padding: 12px; border-radius: 8px; border: 1px solid var(--border-subtle); background: var(--bg-subtle); font-family: monospace; font-size: 0.85rem; resize: vertical;">${state.result.text}</textarea>
          </div>
          `
            : ''
        }

        <div style="display: flex; gap: 12px; margin-top: 14px; flex-wrap: wrap;">
          <button class="btn-outline" id="process-another-btn">
            <i data-lucide="refresh-cw" style="width: 15px; height: 15px;"></i>
            <span>Process more files</span>
          </button>
          <button class="btn-outline" id="result-back-tools-btn">
            <i data-lucide="grid" style="width: 15px; height: 15px;"></i>
            <span>Back to All Tools</span>
          </button>
        </div>
      </div>
    `;
  }

  // 2. Processing state
  if (state.isProcessing) {
    return `
      <div class="processing-overlay">
        <div class="spinner-ring"></div>
        <h3 style="font-size: 1.4rem; font-weight: 800; color: var(--text-main); margin-top: 10px;">
          Processing Document...
        </h3>
        <p style="color: var(--text-muted); font-size: 0.95rem;">${state.progressText || 'Optimizing document streams...'}</p>
        
        <div class="progress-track">
          <div class="progress-bar-fill" style="width: ${state.progress}%;"></div>
        </div>
        <span style="font-size: 0.88rem; font-weight: 800; color: var(--primary);">${state.progress}%</span>
      </div>
    `;
  }

  // 3. No files selected yet -> Dropzone
  if (state.selectedFiles.length === 0) {
    const isPngToJpg = tool.id === 'png-to-jpg';
    const isJpgToPng = tool.id === 'jpg-to-png';
    let dropTitle = 'Select PDF files';
    let dropSubtitle = 'Drag and drop your files here, or click to browse';
    let dropBtnText = `Select ${tool.multiple ? 'Files' : 'File'}`;
    let sampleBtnText = '⚡ Try with Sample PDF';
    let dropIcon = 'upload-cloud';

    if (isPngToJpg) {
      dropTitle = 'Select PNG images';
      dropSubtitle = 'Drop PNG images here (up to 20 files), or click to browse';
      dropBtnText = 'Select PNG Files';
      sampleBtnText = '⚡ Try with Sample PNG';
      dropIcon = 'image';
    } else if (isJpgToPng) {
      dropTitle = 'Select JPG images';
      dropSubtitle = 'Drop JPG/JPEG photos here (up to 20 files), or click to browse';
      dropBtnText = 'Select JPG Files';
      sampleBtnText = '⚡ Try with Sample JPG';
      dropIcon = 'file-image';
    } else if (tool.id === 'jpg-to-pdf') {
      dropTitle = 'Select Images';
      dropSubtitle = 'Drop images here to compile into a PDF';
      dropBtnText = 'Select Images';
      sampleBtnText = '⚡ Try with Sample Image';
      dropIcon = 'image';
    }

    return `
      <div class="drop-zone" id="file-drop-zone">
        <input type="file" id="file-picker-input" class="hidden-file-input" ${tool.multiple ? 'multiple' : ''} accept="${tool.accept}" />
        <div class="drop-icon-cloud">
          <i data-lucide="${dropIcon}" style="width: 38px; height: 38px;"></i>
        </div>
        <h3>${dropTitle}</h3>
        <p>${dropSubtitle}</p>
        
        <div class="drop-zone-actions">
          <button class="btn-primary" id="trigger-file-select-btn">
            <i data-lucide="folder-plus" style="width: 18px; height: 18px;"></i>
            <span>${dropBtnText}</span>
          </button>
          
          <button class="sample-doc-btn" id="try-sample-doc-btn" title="Instantly load sample asset">
            <i data-lucide="sparkles" style="width: 15px; height: 15px; color: var(--accent-gold);"></i>
            <span>${sampleBtnText}</span>
          </button>
        </div>
      </div>
    `;
  }

  // 4. Files selected -> Preview Stage
  // Case A: Image Converter Tools (PNG to JPG, JPG to PNG) - Grid style like png2jpg.com
  if (tool.id === 'png-to-jpg' || tool.id === 'jpg-to-png') {
    return `
      <div class="stage-preview-header">
        <div class="file-info-badge">
          <span style="font-weight: 800; font-size: 1.1rem; color: var(--text-main);">
            ${state.selectedFiles.length} ${state.selectedFiles.length === 1 ? 'Image' : 'Images'} Selected
          </span>
          <span class="file-size-badge">
            ${formatBytes(state.selectedFiles.reduce((acc, f) => acc + f.size, 0))}
          </span>
        </div>
        <div style="display: flex; gap: 8px;">
          <button class="btn-outline" id="add-more-files-btn" style="padding: 6px 12px; font-size: 0.85rem;">
            <i data-lucide="plus" style="width: 14px; height: 14px;"></i> Add more images
          </button>
          <button class="btn-outline" id="clear-files-btn" style="padding: 6px 12px; font-size: 0.85rem;">
            <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i> Clear all
          </button>
        </div>
      </div>

      <div class="image-queue-grid">
        ${state.thumbnails
          .map(
            (thumb, idx) => `
          <div class="image-queue-card">
            <div class="image-queue-thumb">
              ${thumb.dataUrl ? `<img src="${thumb.dataUrl}" alt="${thumb.name || `Image ${idx + 1}`}" />` : `<i data-lucide="image" style="width: 32px; height: 32px; color: var(--text-muted);"></i>`}
            </div>
            <div class="image-queue-meta">
              <div class="image-queue-name" title="${thumb.name || state.selectedFiles[idx]?.name || ''}">
                ${thumb.name || state.selectedFiles[idx]?.name || `Image ${idx + 1}`}
              </div>
              <div class="image-queue-size">${formatBytes(thumb.size || state.selectedFiles[idx]?.size || 0)}</div>
            </div>
            <button class="image-queue-remove" data-remove-file="${idx}" title="Remove image">
              <i data-lucide="x" style="width: 14px; height: 14px;"></i>
            </button>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  // Case B: Merge PDF (multiple files list)
  if (tool.id === 'merge') {
    return `
      <div class="stage-preview-header">
        <div class="file-info-badge">
          <span style="font-weight: 800; font-size: 1.1rem; color: var(--text-main);">
            ${state.selectedFiles.length} Documents Selected
          </span>
          <span class="file-size-badge">
            ${formatBytes(state.selectedFiles.reduce((acc, f) => acc + f.size, 0))}
          </span>
        </div>
        <div style="display: flex; gap: 8px;">
          <button class="btn-outline" id="add-more-files-btn" style="padding: 6px 12px; font-size: 0.85rem;">
            <i data-lucide="plus" style="width: 14px; height: 14px;"></i> Add more files
          </button>
          <button class="btn-outline" id="clear-files-btn" style="padding: 6px 12px; font-size: 0.85rem;">
            <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i> Clear all
          </button>
        </div>
      </div>

      <div class="merge-files-list">
        ${state.selectedFiles
          .map(
            (file, idx) => `
          <div class="merge-file-row">
            <div class="merge-file-info">
              <span style="font-weight: 800; color: var(--primary); font-size: 0.95rem; width: 24px;">#${idx + 1}</span>
              <i data-lucide="file-text" style="width: 22px; height: 22px; color: var(--text-muted);"></i>
              <div>
                <div class="file-name-text">${file.name}</div>
                <div style="font-size: 0.8rem; color: var(--text-muted);">${formatBytes(file.size)}</div>
              </div>
            </div>
            <div class="merge-file-actions">
              <button class="icon-btn" data-move-up="${idx}" title="Move up" ${idx === 0 ? 'disabled style="opacity: 0.3;"' : ''}>
                <i data-lucide="arrow-up" style="width: 16px; height: 16px;"></i>
              </button>
              <button class="icon-btn" data-move-down="${idx}" title="Move down" ${idx === state.selectedFiles.length - 1 ? 'disabled style="opacity: 0.3;"' : ''}>
                <i data-lucide="arrow-down" style="width: 16px; height: 16px;"></i>
              </button>
              <button class="icon-btn delete" data-remove-file="${idx}" title="Remove file">
                <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
              </button>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  // Case C: Interactive Organize PDF Workspace (iLovePDF Style)
  if (tool.id === 'organize') {
    return renderOrganizeWorkspace(tool);
  }

  // Case D: Interactive PDF Editor (Sejda-Style)
  if (tool.id === 'edit-pdf') {
    return `
      <div id="interactive-pdf-editor-container" style="width: 100%;"></div>
    `;
  }

  // Case D: Single PDF or Images with thumbnails
  const firstFile = state.selectedFiles[0];
  return `
    <div class="stage-preview-header">
      <div class="file-info-badge">
        <i data-lucide="file" style="width: 20px; height: 20px; color: var(--primary);"></i>
        <div class="file-name-text" title="${firstFile.name}">${firstFile.name}</div>
        <span class="file-size-badge">${formatBytes(firstFile.size)}</span>
        ${state.totalPages ? `<span class="file-size-badge">${state.totalPages} Pages</span>` : ''}
      </div>
      <div>
        <button class="btn-outline" id="change-file-btn" style="padding: 6px 12px; font-size: 0.85rem;">
          <i data-lucide="refresh-cw" style="width: 14px; height: 14px;"></i> Choose another file
        </button>
      </div>
    </div>

    <!-- Thumbnails Gallery -->
    ${
      state.thumbnails.length > 0
        ? `
      <div class="thumbnails-grid">
        ${state.thumbnails
          .map(
            (thumb, idx) => `
          <div class="thumbnail-item" data-thumb-page="${thumb.pageNumber}" ${
              tool.id === 'organize' ? `data-thumb-idx="${idx}" draggable="true"` : ''
            }>
            ${tool.id === 'organize' ? `<div class="thumbnail-order-badge">${idx + 1}</div>` : ''}
            <div class="thumbnail-img-wrap">
              <img src="${thumb.dataUrl}" alt="Page ${thumb.pageNumber}" />
            </div>
            <div style="display: flex; justify-content: space-between; width: 100%; align-items: center;">
              <span class="page-badge">Page ${thumb.pageNumber}</span>
              ${
                tool.id === 'organize'
                  ? `<div style="display: flex; gap: 4px;">
                       <button class="icon-btn" data-move-page-up="${idx}" title="Move earlier" ${
                         idx === 0 ? 'disabled style="opacity: 0.3;"' : ''
                       } style="width: 24px; height: 24px;">
                         <i data-lucide="arrow-up" style="width: 12px; height: 12px;"></i>
                       </button>
                       <button class="icon-btn" data-move-page-down="${idx}" title="Move later" ${
                         idx === state.thumbnails.length - 1 ? 'disabled style="opacity: 0.3;"' : ''
                       } style="width: 24px; height: 24px;">
                         <i data-lucide="arrow-down" style="width: 12px; height: 12px;"></i>
                       </button>
                       <button class="icon-btn delete" data-delete-page="${idx}" title="Remove page" style="width: 24px; height: 24px;">
                         <i data-lucide="trash-2" style="width: 12px; height: 12px;"></i>
                       </button>
                     </div>`
                  : ''
              }
            </div>
          </div>
        `
          )
          .join('')}
      </div>
      `
        : `
      <div style="text-align: center; padding: 40px; color: var(--text-muted);">
        <i data-lucide="file-check" style="width: 48px; height: 48px; color: var(--primary); margin-bottom: 12px;"></i>
        <p>File loaded successfully. Configure options on the right and click <strong>${tool.actionButtonText}</strong>.</p>
      </div>
      `
    }
  `;
}

/**
 * Render Studio Sidebar Options
 */
function renderStudioSidebarContent(tool) {
  const minFiles = tool.id === 'merge' ? 2 : 1;
  const hasFiles = state.selectedFiles.length >= minFiles;
  const opts = state.toolOptions;

  return `
    <h3 class="sidebar-title">${tool.name} Settings</h3>

    <!-- Dynamic options per tool -->
    ${renderToolSpecificControls(tool, opts)}

    <p class="sidebar-privacy">
      <i data-lucide="lock" style="width: 14px; height: 14px;"></i>
      Your files stay on this device. Nothing is uploaded.
    </p>

    <!-- Main Execution Button -->
    <button class="execute-action-btn" id="execute-tool-action-btn" ${!hasFiles || state.isProcessing ? 'disabled' : ''}>
      <span>${tool.actionButtonText}</span>
      <i data-lucide="arrow-right" style="width: 18px; height: 18px;"></i>
    </button>
    ${
      !hasFiles && state.selectedFiles.length > 0
        ? `<p class="sidebar-hint">Add at least ${minFiles} PDF files to continue.</p>`
        : ''
    }
  `;
}

/**
 * Tool specific sidebar control inputs
 */
function renderToolSpecificControls(tool, opts) {
  switch (tool.id) {
    case 'edit-pdf':
      return `
        <div class="form-group">
          <span class="form-label">Full Interactive Editor</span>
          <p class="form-sublabel">Edit your document directly on the page:</p>
          <ul style="font-size: 0.82rem; color: var(--text-muted); padding-left: 18px; margin-top: 8px; line-height: 1.6;">
            <li><strong>Text:</strong> Click anywhere on page to type</li>
            <li><strong>Whiteout:</strong> Drag to cover an area (hides it, does not delete it)</li>
            <li><strong>Draw:</strong> Freehand pencil annotations</li>
            <li><strong>Sign:</strong> Draw, type cursive, or upload</li>
            <li><strong>Shapes:</strong> Rectangles, circles, lines</li>
            <li><strong>Highlight:</strong> Semi-transparent marker</li>
            <li><strong>Forms:</strong> Checkmarks, crosses, boxes</li>
            <li><strong>Images:</strong> Insert pictures and logos</li>
          </ul>
        </div>
        <div class="form-group" style="margin-top: 10px;">
          <div style="background: var(--bg-subtle); padding: 12px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); font-size: 0.8rem; color: var(--text-main);">
            <strong style="color: var(--primary);">Vector Native Embedding:</strong> All edits are baked directly into the native PDF layer when you click <strong>Apply Changes</strong>!
          </div>
        </div>
      `;

    case 'merge':
      return `
        <div class="form-group">
          <span class="form-label">Order of Assembly</span>
          <p class="form-sublabel">Documents will be combined from top to bottom. Use the arrow buttons on the left to reorder.</p>
        </div>
        <div class="form-group">
          <label class="form-label">Output Filename (optional)</label>
          <input type="text" class="form-input" id="merge-filename-input" placeholder="merged-document" value="${opts.mergeFilename}" />
          <span class="form-sublabel">Leave blank to use a default name</span>
        </div>
      `;

    case 'split':
      return `
        <div class="form-group">
          <label class="form-label">Split Method</label>
          <div class="radio-group-cards">
            <div class="radio-card ${opts.splitMode === 'all' ? 'active' : ''}" data-set-opt="splitMode" data-opt-val="all">
              <div class="radio-card-content">
                <h4>Extract all pages</h4>
                <p>Splits every page into a separate PDF file (bundled as ZIP)</p>
              </div>
            </div>
            <div class="radio-card ${opts.splitMode === 'selected' ? 'active' : ''}" data-set-opt="splitMode" data-opt-val="selected">
              <div class="radio-card-content">
                <h4>Select pages</h4>
                <p>Click thumbnails below to pick which pages to extract</p>
              </div>
            </div>
            <div class="radio-card ${opts.splitMode === 'range' ? 'active' : ''}" data-set-opt="splitMode" data-opt-val="range">
              <div class="radio-card-content">
                <h4>Custom page range</h4>
                <p>Type page numbers or ranges to extract into one PDF</p>
              </div>
            </div>
          </div>
        </div>

        ${opts.splitMode === 'selected' ? `
          <div class="form-group">
            <label class="form-label">Click pages to select / deselect</label>
            <p class="form-sublabel" style="margin-bottom:8px;">
              <strong>${opts.splitSelectedPages.length}</strong> page${opts.splitSelectedPages.length !== 1 ? 's' : ''} selected
            </p>
            <div id="split-page-grid" class="split-page-grid">
              ${(state.thumbnails || []).map((thumb, i) => `
                <div class="split-page-card ${opts.splitSelectedPages.includes(i) ? 'selected' : ''}" data-split-page="${i}">
                  <img src="${thumb}" alt="Page ${i+1}" />
                  <div class="split-page-num">Page ${i + 1}</div>
                  ${opts.splitSelectedPages.includes(i) ? '<div class="split-check">✓</div>' : ''}
                </div>
              `).join('')}
              ${(state.thumbnails || []).length === 0 ? '<p style="color:var(--text-muted);font-size:0.85rem;">Loading thumbnails…</p>' : ''}
            </div>
          </div>
        ` : ''}

        ${opts.splitMode === 'range' ? `
          <div class="form-group">
            <label class="form-label">Pages to extract</label>
            <input type="text" class="form-input" id="split-range-input" placeholder="e.g. 1-2, 3" value="${opts.splitRange}" />
            <span class="form-sublabel">Example: 1-2, 3 extracts pages 1, 2, and 3 as one PDF</span>
          </div>
        ` : ''}
      `;

    case 'compress':
      return `
        <div class="form-group">
          <label class="form-label">Compression Level</label>
          <div class="radio-group-cards">
            <div class="radio-card ${opts.compressLevel === 'extreme' ? 'active' : ''}" data-set-opt="compressLevel" data-opt-val="extreme">
              <div class="radio-card-content">
                <h4>Extreme Compression</h4>
                <p>Smallest file. Images are compressed hardest, with some visible quality loss</p>
              </div>
            </div>
            <div class="radio-card ${opts.compressLevel === 'recommended' ? 'active' : ''}" data-set-opt="compressLevel" data-opt-val="recommended">
              <div class="radio-card-content">
                <h4>Recommended</h4>
                <p>Balanced quality and size. Good for email and uploads</p>
              </div>
            </div>
            <div class="radio-card ${opts.compressLevel === 'less' ? 'active' : ''}" data-set-opt="compressLevel" data-opt-val="less">
              <div class="radio-card-content">
                <h4>Less Compression</h4>
                <p>Best image quality, smaller saving</p>
              </div>
            </div>
          </div>
        </div>
      `;

    case 'rotate':
      return `
        <div class="form-group">
          <label class="form-label">Rotation Angle</label>
          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px;">
            <button class="btn-outline ${opts.rotateAngle === 90 ? 'active' : ''}" data-set-rotate="90" style="padding: 10px; font-size: 0.85rem;">
              <i data-lucide="rotate-cw" style="width: 14px; height: 14px;"></i> 90° Right
            </button>
            <button class="btn-outline ${opts.rotateAngle === 270 ? 'active' : ''}" data-set-rotate="270" style="padding: 10px; font-size: 0.85rem;">
              <i data-lucide="rotate-ccw" style="width: 14px; height: 14px;"></i> 90° Left
            </button>
            <button class="btn-outline ${opts.rotateAngle === 180 ? 'active' : ''}" data-set-rotate="180" style="padding: 10px; font-size: 0.85rem;">
              180° Flip
            </button>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Scope</label>
          <div class="radio-group-cards">
            <div class="radio-card ${opts.rotateScope === 'all' ? 'active' : ''}" data-set-opt="rotateScope" data-opt-val="all">
              <div class="radio-card-content">
                <h4>All pages</h4>
                <p>Apply chosen rotation to every page</p>
              </div>
            </div>
            <div class="radio-card ${opts.rotateScope === 'perpage' ? 'active' : ''}" data-set-opt="rotateScope" data-opt-val="perpage">
              <div class="radio-card-content">
                <h4>Per-page control</h4>
                <p>Use ↺ ↻ buttons on each page thumbnail below</p>
              </div>
            </div>
            <div class="radio-card ${opts.rotateScope === 'first' ? 'active' : ''}" data-set-opt="rotateScope" data-opt-val="first">
              <div class="radio-card-content">
                <h4>First page only</h4>
                <p>Rotate only the first page</p>
              </div>
            </div>
          </div>
        </div>

        ${opts.rotateScope === 'perpage' && (state.thumbnails || []).length > 0 ? `
          <div class="form-group">
            <label class="form-label">Click ↺ ↻ to rotate each page</label>
            <div class="rotate-page-grid">
              ${(state.thumbnails || []).map((thumb, i) => {
                const delta = opts.rotatePerPage[i] || 0;
                return `
                  <div class="rotate-page-card" data-rotate-pg="${i}">
                    <div class="rotate-page-thumb-wrap">
                      <img src="${thumb}" alt="Page ${i+1}" style="transform: rotate(${delta}deg); transition: transform 0.2s;" />
                    </div>
                    <div class="rotate-page-label">Page ${i + 1}${delta ? ' ('+delta+'°)' : ''}</div>
                    <div class="rotate-page-btns">
                      <button class="btn-icon-sm" data-per-rot-left="${i}" title="Rotate left 90°">↺</button>
                      <button class="btn-icon-sm" data-per-rot-right="${i}" title="Rotate right 90°">↻</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        ` : ''}
      `;

    case 'organize':
      return renderOrganizeSidebar();

    case 'pdf-to-jpg':
      return `
        <div class="form-group">
          <label class="form-label">Image Format</label>
          <div style="display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: 2px solid #0284c7; border-radius: var(--radius-md); background: rgba(2, 132, 199, 0.1); font-weight: 700; font-size: 0.85rem; color: #0284c7;">
            <i data-lucide="image" style="width: 16px; height: 16px;"></i> JPG Output
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Resolution / Quality</label>
          <select class="form-select" id="img-scale-select">
            <option value="1.0" ${opts.imgScale === 1.0 ? 'selected' : ''}>Standard (1x - Fast)</option>
            <option value="1.5" ${opts.imgScale === 1.5 ? 'selected' : ''}>High Definition (1.5x - Recommended)</option>
            <option value="2.0" ${opts.imgScale === 2.0 ? 'selected' : ''}>Ultra HD (2x - Crisp Diagrams)</option>
          </select>
        </div>
      `;

    case 'pdf-to-png':
      return `
        <div class="form-group">
          <label class="form-label">Image Format</label>
          <div style="display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: 2px solid #10b981; border-radius: var(--radius-md); background: rgba(16, 185, 129, 0.1); font-weight: 700; font-size: 0.85rem; color: #10b981;">
            <i data-lucide="file-image" style="width: 16px; height: 16px;"></i> PNG Output
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Resolution / Quality</label>
          <select class="form-select" id="img-scale-select">
            <option value="1.0" ${opts.imgScale === 1.0 ? 'selected' : ''}>Standard (1x - Fast)</option>
            <option value="1.5" ${opts.imgScale === 1.5 ? 'selected' : ''}>High Definition (1.5x - Recommended)</option>
            <option value="2.0" ${opts.imgScale === 2.0 ? 'selected' : ''}>Ultra HD (2x - Crisp Diagrams)</option>
          </select>
        </div>
      `;

    case 'jpg-to-pdf':
      return `
        <div class="form-group">
          <label class="form-label">Page Orientation</label>
          <div class="radio-group-cards">
            <div class="radio-card ${opts.orientation === 'auto' ? 'active' : ''}" data-set-opt="orientation" data-opt-val="auto">
              <div class="radio-card-content">
                <h4>Auto (Recommended)</h4>
                <p>Each image fits its own page — portrait images get portrait pages, wide images get landscape pages</p>
              </div>
            </div>
            <div class="radio-card ${opts.orientation === 'portrait' ? 'active' : ''}" data-set-opt="orientation" data-opt-val="portrait">
              <div class="radio-card-content">
                <h4>Portrait</h4>
                <p>All pages are portrait orientation (tall)</p>
              </div>
            </div>
            <div class="radio-card ${opts.orientation === 'landscape' ? 'active' : ''}" data-set-opt="orientation" data-opt-val="landscape">
              <div class="radio-card-content">
                <h4>Landscape</h4>
                <p>All pages are landscape orientation (wide)</p>
              </div>
            </div>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Page Margins</label>
          <select class="form-select" id="img-margin-select">
            <option value="0" ${opts.imgMargin == 0 ? 'selected' : ''}>No Margin (Full Bleed)</option>
            <option value="20" ${opts.imgMargin == 20 ? 'selected' : ''}>Small Margin (20pt)</option>
            <option value="40" ${opts.imgMargin == 40 ? 'selected' : ''}>Large Margin (40pt)</option>
          </select>
        </div>

        <div class="form-group">
          <label class="form-label">Output Filename (optional)</label>
          <input type="text" class="form-input" id="img-custom-filename-input" placeholder="images-to-pdf" value="${opts.imgCustomFilename}" />
        </div>
      `;

    case 'pdf-to-text':
      return `
        <div class="form-group">
          <span class="form-label">Text Extraction Mode</span>
          <p class="form-sublabel">Extracts pure Unicode text from documents for citation analysis, search, and copy-pasting.</p>
        </div>
      `;

    case 'watermark':
      return `
        <div class="form-group">
          <label class="form-label">Watermark Text</label>
          <input type="text" class="form-input" id="watermark-text-input" value="${opts.watermarkText}" />
        </div>

        <div class="form-group">
          <label class="form-label">Font Size (${opts.watermarkSize}px)</label>
          <input type="range" min="20" max="80" value="${opts.watermarkSize}" id="watermark-size-slider" style="width: 100%; accent-color: var(--primary);" />
        </div>

        <div class="form-group">
          <label class="form-label">Opacity (${Math.round(opts.watermarkOpacity * 100)}%)</label>
          <input type="range" min="0.1" max="1" step="0.05" value="${opts.watermarkOpacity}" id="watermark-opacity-slider" style="width: 100%; accent-color: var(--primary);" />
        </div>

        <div class="form-group">
          <label class="form-label">Rotation Angle (${opts.watermarkRotation}°)</label>
          <input type="range" min="-90" max="90" step="5" value="${opts.watermarkRotation}" id="watermark-rotation-slider" style="width: 100%; accent-color: var(--primary);" />
        </div>

        <div class="form-group">
          <label class="form-label">Stamp Color</label>
          <div style="display: flex; gap: 8px;">
            ${['#dcbd54', '#005043', '#0984e3', '#2d3436']
              .map(
                (color) => `
              <div
                class="color-pick-circle"
                data-set-watermark-color="${color}"
                style="width: 32px; height: 32px; border-radius: 50%; background: ${color}; cursor: pointer; border: 2.5px solid ${opts.watermarkColor === color ? 'var(--text-main)' : 'transparent'};"
              ></div>
            `
              )
              .join('')}
          </div>
        </div>
      `;

    case 'page-numbers':
      return `
        <div class="form-group">
          <label class="form-label">Numbering Format</label>
          <select class="form-select" id="page-num-format-select">
            <option value="page_of_total" ${opts.pageNumberFormat === 'page_of_total' ? 'selected' : ''}>Page 1 of {total}</option>
            <option value="page_x" ${opts.pageNumberFormat === 'page_x' ? 'selected' : ''}>Page 1</option>
            <option value="number" ${opts.pageNumberFormat === 'number' ? 'selected' : ''}>1 (Just number)</option>
          </select>
        </div>

        <div class="form-group">
          <label class="form-label">Position</label>
          <div class="page-num-pos-grid">
            ${[
              { val: 'top-left',     label: '↖ Top Left' },
              { val: 'top-center',   label: '↑ Top Center' },
              { val: 'top-right',    label: '↗ Top Right' },
              { val: 'bottom-left',  label: '↙ Bottom Left' },
              { val: 'bottom-center',label: '↓ Bottom Center' },
              { val: 'bottom-right', label: '↘ Bottom Right' },
            ].map(p => `
              <button class="btn-outline pos-btn ${opts.pageNumberPosition === p.val ? 'active' : ''}"
                data-set-opt="pageNumberPosition" data-opt-val="${p.val}"
                style="font-size:0.78rem; padding: 8px 4px;">
                ${p.label}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">First Page Number</label>
          <input type="number" class="form-input" id="page-num-start-input" min="1" value="${opts.pageNumberStart}" />
        </div>

        <div class="form-group">
          <label class="form-label toggle-row" style="display:flex; align-items:center; gap:10px; cursor:pointer;">
            <input type="checkbox" id="skip-first-page-check" ${opts.skipFirstPageNum ? 'checked' : ''} style="width:18px; height:18px; accent-color: var(--primary);" />
            Skip first page (cover page)
          </label>
          <span class="form-sublabel">Numbers will start from page 2 onward</span>
        </div>
      `;

    case 'protect':
      return `
        <div class="form-group" style="background: rgba(220,189,84,0.12); border: 1px solid var(--accent-gold); border-radius: var(--radius-md); padding: 12px 14px; margin-bottom: 4px;">
          <div style="display:flex; align-items:flex-start; gap:8px;">
            <i data-lucide="lock" style="width:16px; height:16px; color: var(--accent-gold); flex-shrink:0; margin-top:2px;"></i>
            <p style="font-size:0.8rem; color: var(--text-main); margin:0; line-height:1.5;">
              <strong>Note:</strong> The file is encrypted with AES-256 and needs this password to open.
              If you forget the password it cannot be recovered, so keep it safe.
            </p>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Set Password</label>
          <input type="password" class="form-input" id="protect-password-input" placeholder="Enter secure password" value="${opts.password}" />
        </div>
        <div class="form-group">
          <label class="form-label">Confirm Password</label>
          <input type="password" class="form-input" id="protect-confirm-input" placeholder="Confirm password" value="${opts.confirmPassword}" />
        </div>
      `;

    case 'unlock':
      return `
        <div class="form-group">
          <label class="form-label">Enter Document Password</label>
          <input type="password" class="form-input" id="unlock-password-input" placeholder="Password to decrypt" value="${opts.password}" />
        </div>
      `;

    case 'png-to-jpg':
      return `
        <div class="form-group">
          <label class="form-label">JPG Image Quality (${Math.round(opts.pngQuality * 100)}%)</label>
          <input
            type="range"
            min="0.10"
            max="1.0"
            step="0.02"
            value="${opts.pngQuality}"
            id="png-quality-slider"
            style="width: 100%; accent-color: var(--primary);"
          />
          <div style="display: flex; justify-content: space-between; font-size: 0.75rem; color: var(--text-muted);">
            <span>Smaller File (10%)</span>
            <span>Balanced (80%)</span>
            <span>Best Quality (100%)</span>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Background Fill for Transparency</label>
          <p class="form-sublabel">JPG format cannot store transparent pixels. Select background fill color:</p>
          <div style="display: flex; gap: 8px; margin-top: 4px;">
            ${[
              { color: '#ffffff', label: 'White' },
              { color: '#000000', label: 'Black' },
              { color: '#005043', label: 'Brand Pine' },
              { color: '#f8fafc', label: 'Light Slate' },
            ]
              .map(
                (c) => `
              <div
                class="color-pick-circle ${opts.pngBgColor === c.color ? 'active' : ''}"
                data-set-png-bg="${c.color}"
                title="${c.label}"
                style="width: 32px; height: 32px; border-radius: 50%; background: ${c.color}; cursor: pointer; border: 2.5px solid ${opts.pngBgColor === c.color ? 'var(--accent-gold)' : 'var(--border-subtle)'}; box-shadow: 0 2px 6px rgba(0,0,0,0.1);"
              ></div>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="form-group" style="padding: 12px; background: var(--bg-subtle); border-radius: var(--radius-md); border: 1px solid var(--border-subtle);">
          <div style="display: flex; align-items: center; gap: 8px; font-size: 0.82rem; font-weight: 700; color: var(--text-main);">
            <i data-lucide="layers" style="width: 16px; height: 16px; color: var(--accent-gold);"></i>
            <span>Batch Processing Ready</span>
          </div>
          <p class="form-sublabel" style="margin-top: 4px;">
            Converts each image at full native resolution with high-speed client-side canvas rasterization.
          </p>
        </div>
      `;

    case 'jpg-to-png':
      return `
        <div class="form-group" style="padding: 14px; background: var(--bg-subtle); border-radius: var(--radius-md); border: 1px solid var(--border-subtle);">
          <div style="display: flex; align-items: center; gap: 8px; font-size: 0.88rem; font-weight: 700; color: var(--primary);">
            <i data-lucide="sparkles" style="width: 18px; height: 18px; color: var(--accent-gold);"></i>
            <span>Lossless PNG Output</span>
          </div>
          <p class="form-sublabel" style="margin-top: 6px; line-height: 1.5;">
            JPEG images will be converted into uncompressed, lossless PNG graphics with exact 24-bit RGB pixel fidelity and no re-compression artifacts.
          </p>
        </div>

        <div class="form-group">
          <label class="form-label">Batch Download Mode</label>
          <p class="form-sublabel">
            Single images are downloaded directly as .png. Multiple images are packaged in a ZIP archive with individual download options.
          </p>
        </div>
      `;

    default:
      return '';
  }
}

/**
 * Handle Tool Selection
 */
function openTool(toolId) {
  state.currentView = 'tool';
  state.activeToolId = toolId;
  state.selectedFiles = [];
  state.thumbnails = [];
  state.totalPages = 0;
  state.result = null;
  state.isProcessing = false;
  state.progress = 0;
  state.progressText = '';
  if (toolId === 'organize') {
    state.toolOptions.organizePages = [];
    state.toolOptions.organizeInitialPages = [];
    state.toolOptions.organizeCustomFilename = '';
  }
  renderApp();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/**
 * Go Back to Home View
 */
function goHome() {
  state.currentView = 'home';
  state.activeToolId = null;
  state.result = null;
  state.selectedFiles = [];
  renderApp();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/**
 * Handle File Selection for Organize Tool (iLovePDF Style)
 */
async function handleOrganizeFilesSelected(newFiles) {
  const pdfFiles = Array.from(newFiles).filter(
    (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
  );
  if (pdfFiles.length === 0) {
    showToast('Please select valid PDF documents.', 'error');
    return;
  }

  state.isProcessing = true;
  state.progress = 15;
  state.progressText = 'Extracting PDF pages...';
  renderApp();

  try {
    for (let fIdx = 0; fIdx < pdfFiles.length; fIdx++) {
      const file = pdfFiles[fIdx];
      let existingFileIdx = state.selectedFiles.indexOf(file);
      if (existingFileIdx === -1) {
        state.selectedFiles.push(file);
        existingFileIdx = state.selectedFiles.length - 1;
      }

      const { numPages, pages } = await renderAllPagesThumbnails(file, (curr, total) => {
        const subPct = Math.round(20 + ((fIdx + curr / total) / pdfFiles.length) * 60);
        state.progress = subPct;
        state.progressText = `Extracting page ${curr} of ${total} from ${file.name}...`;
        const bar = document.querySelector('.progress-bar-fill');
        if (bar) bar.style.width = `${subPct}%`;
        const lbl = document.querySelector('.processing-overlay p');
        if (lbl) lbl.textContent = `Extracting page ${curr} of ${total} from ${file.name}...`;
      });

      pages.forEach((p) => {
        state.toolOptions.organizePages.push({
          id: `org_${existingFileIdx}_${p.pageNumber}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          fileIndex: existingFileIdx,
          fileName: file.name,
          pageIndex: p.pageIndex,
          pageNumber: p.pageNumber,
          rotation: 0,
          dataUrl: p.dataUrl,
          width: p.width,
          height: p.height,
          isBlank: false,
        });
      });
    }

    state.toolOptions.organizeInitialPages = JSON.parse(JSON.stringify(state.toolOptions.organizePages));
    state.totalPages = state.toolOptions.organizePages.length;
    if (!state.toolOptions.organizeCustomFilename && state.selectedFiles[0]) {
      state.toolOptions.organizeCustomFilename =
        state.selectedFiles[0].name.replace(/\.[^/.]+$/, '') + '_organized.pdf';
    }
    showToast(`${state.toolOptions.organizePages.length} total pages ready to organize!`, 'success');
  } catch (err) {
    console.error('Error loading organize PDF pages', err);
    showToast('Failed to load some PDF pages. Please verify the files.', 'error');
  } finally {
    state.isProcessing = false;
    renderApp();
  }
}

/**
 * Load Sample Asset (PDF or Sample Image depending on active tool)
 */
async function loadSamplePdf() {
  try {
    const isImageTool = state.activeToolId === 'png-to-jpg' || state.activeToolId === 'jpg-to-png';
    if (isImageTool) {
      const format = state.activeToolId === 'png-to-jpg' ? 'png' : 'jpg';
      showToast(`Generating sample ${format.toUpperCase()} image...`, 'info');
      const sampleFile = await createSampleImage(format);
      await handleFilesSelected([sampleFile]);
      showToast(`Thinkcone sample ${format.toUpperCase()} loaded! Ready for conversion.`, 'success');
    } else {
      showToast('Generating Thinkcone test document...', 'info');
      const sampleFile = await createSamplePdf();
      await handleFilesSelected([sampleFile]);
      showToast('Thinkcone sample document loaded! Ready for testing.', 'success');
    }
  } catch (err) {
    console.error('Error generating sample asset', err);
    showToast('Failed to generate sample asset', 'error');
  }
}

/**
 * Handle File Selection
 */
function fileMatchesAccept(file, accept) {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return accept
    .split(',')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean)
    .some((p) => (p.startsWith('.') ? name.endsWith(p) : p.endsWith('/*') ? type.startsWith(p.slice(0, -1)) : type === p));
}

async function handleFilesSelected(fileList) {
  const tool = TOOLS.find((t) => t.id === state.activeToolId);
  let files = Array.from(fileList);

  if (files.length === 0) return;

  // Keep only files this tool can process, and tell the customer about the rest.
  if (tool) {
    const wrongType = [];
    const locked = [];
    const usable = [];
    for (const f of files) {
      if (!fileMatchesAccept(f, tool.accept)) {
        wrongType.push(f.name);
        continue;
      }
      const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
      if (isPdf && tool.id !== 'unlock' && (await isPdfEncrypted(f))) {
        locked.push(f.name);
        continue;
      }
      usable.push(f);
    }
    const kind = tool.accept.includes('.pdf') ? 'PDF files' : 'image files of the right format';
    if (wrongType.length) showToast(`${tool.name} only accepts ${kind}. Skipped: ${wrongType.join(', ')}`, 'error');
    if (locked.length) showToast(`Password-protected PDF skipped: ${locked.join(', ')}. Use the Unlock PDF tool first.`, 'error');
    files = usable;
    if (files.length === 0) return;
  }

  if (tool && tool.id === 'organize') {
    await handleOrganizeFilesSelected(files);
    return;
  }

  if (tool && tool.multiple) {
    state.selectedFiles = [...state.selectedFiles, ...files];
  } else {
    state.selectedFiles = [files[0]];
  }

  renderApp();

  // If Image Tool (PNG to JPG, JPG to PNG, or JPG to PDF), generate thumbnails for all images
  if (tool && (tool.id === 'png-to-jpg' || tool.id === 'jpg-to-png' || tool.id === 'jpg-to-pdf')) {
    try {
      const imageThumbs = await Promise.all(
        state.selectedFiles.map((f, i) => {
          return new Promise((res) => {
            const reader = new FileReader();
            reader.onload = () =>
              res({
                pageNumber: i + 1,
                dataUrl: reader.result,
                name: f.name,
                size: f.size,
              });
            reader.onerror = () =>
              res({
                pageNumber: i + 1,
                dataUrl: '',
                name: f.name,
                size: f.size,
              });
            reader.readAsDataURL(f);
          });
        })
      );
      state.thumbnails = imageThumbs;
      renderApp();
    } catch (e) {
      console.warn('Could not render image thumbnails', e);
    }
    return;
  }

  // If PDF, render thumbnails
  const firstFile = state.selectedFiles[0];
  if (firstFile && firstFile.type === 'application/pdf') {
    try {
      const { totalPages, thumbnails } = await renderPdfThumbnails(firstFile, 6);
      state.totalPages = totalPages;
      state.thumbnails = thumbnails;
      state.toolOptions.pageOrder = Array.from({ length: totalPages }, (_, i) => i);
      renderApp();
    } catch (e) {
      console.warn('Could not render thumbnail', e);
    }
  }
}

/**
 * Execute Current Tool
 */
async function executeTool() {
  const tool = TOOLS.find((t) => t.id === state.activeToolId);
  if (!tool || state.selectedFiles.length === 0) return;
  if (tool.id === 'merge' && state.selectedFiles.length < 2) {
    showToast('Add at least two PDF files to merge.', 'error');
    return;
  }

  state.isProcessing = true;
  state.progress = 10;
  state.progressText = 'Starting operation...';
  renderApp();

  const onProgress = (percent, text) => {
    state.progress = percent;
    state.progressText = text;
    const bar = document.querySelector('.progress-bar-fill');
    if (bar) bar.style.width = `${percent}%`;
    const label = document.querySelector('.processing-overlay p');
    if (label) label.textContent = text;
    const numLabel = document.querySelector('.processing-overlay span');
    if (numLabel) numLabel.textContent = `${percent}%`;
  };

  try {
    let result = null;
    const file = state.selectedFiles[0];

    switch (tool.id) {
      case 'edit-pdf':
        result = await applyPdfEdits(
          file,
          state.toolOptions.editorPagesEdits || {},
          onProgress
        );
        break;

      case 'merge':
        result = await mergePdfs(state.selectedFiles, onProgress, {
          filename: state.toolOptions.mergeFilename || '',
        });
        break;

      case 'split': {
        const splitOpts = {
          mode: state.toolOptions.splitMode,
          range: state.toolOptions.splitRange,
        };
        if (state.toolOptions.splitMode === 'selected') {
          if (!state.toolOptions.splitSelectedPages || state.toolOptions.splitSelectedPages.length === 0) {
            showToast('Please select at least one page to extract.', 'error');
            state.isProcessing = false;
            renderApp();
            return;
          }
          splitOpts.selectedPages = state.toolOptions.splitSelectedPages;
        }
        result = await splitPdf(file, splitOpts, onProgress);
        break;
      }

      case 'compress':
        result = await compressPdf(file, state.toolOptions.compressLevel, onProgress);
        break;

      case 'rotate': {
        let rotScope = state.toolOptions.rotateScope === 'all' ? 'all' : '1';
        let rotPerPage = null;
        if (state.toolOptions.rotateScope === 'perpage') {
          rotPerPage = state.toolOptions.rotatePerPage || {};
        }
        result = await rotatePdf(
          file,
          state.toolOptions.rotateAngle,
          rotScope,
          onProgress,
          rotPerPage
        );
        break;
      }

      case 'organize': {
        const pages = state.toolOptions.organizePages;
        if (!pages || pages.length === 0) {
          showToast('Your document has no pages. Please add at least one page.', 'error');
          state.isProcessing = false;
          renderApp();
          return;
        }
        const customName = state.toolOptions.organizeCustomFilename;
        result = await organizePdf(pages, state.selectedFiles, { filename: customName }, onProgress);
        break;
      }

      case 'pdf-to-jpg':
        result = await pdfToImages(file, 'jpg', state.toolOptions.imgScale, onProgress);
        break;

      case 'pdf-to-png':
        result = await pdfToImages(file, 'png', state.toolOptions.imgScale, onProgress);
        break;

      case 'jpg-to-pdf':
        result = await imagesToPdf(
          state.selectedFiles,
          {
            orientation: state.toolOptions.orientation,
            margin: parseInt(state.toolOptions.imgMargin, 10),
            filename: state.toolOptions.imgCustomFilename || '',
          },
          onProgress
        );
        break;

      case 'pdf-to-text':
        result = await pdfToText(file, onProgress);
        break;

      case 'watermark':
        result = await watermarkPdf(
          file,
          {
            text: state.toolOptions.watermarkText,
            fontSize: parseInt(state.toolOptions.watermarkSize, 10),
            colorHex: state.toolOptions.watermarkColor,
            opacity: parseFloat(state.toolOptions.watermarkOpacity),
            rotation: parseFloat(state.toolOptions.watermarkRotation),
            position: state.toolOptions.watermarkPosition,
          },
          onProgress
        );
        break;

      case 'page-numbers':
        result = await addPageNumbers(
          file,
          {
            format: state.toolOptions.pageNumberFormat,
            position: state.toolOptions.pageNumberPosition,
            fontSize: 11,
            startNum: state.toolOptions.pageNumberStart,
            skipFirstPage: state.toolOptions.skipFirstPageNum,
          },
          onProgress
        );
        break;

      case 'protect':
        result = await protectPdf(file, state.toolOptions.password, onProgress);
        break;

      case 'unlock':
        result = await unlockPdf(file, state.toolOptions.password, onProgress);
        break;

      case 'png-to-jpg':
        result = await convertPngToJpg(
          state.selectedFiles,
          {
            quality: state.toolOptions.pngQuality,
            bgColor: state.toolOptions.pngBgColor,
          },
          onProgress
        );
        break;

      case 'jpg-to-png':
        result = await convertJpgToPng(
          state.selectedFiles,
          {},
          onProgress
        );
        break;
    }

    state.isProcessing = false;
    state.result = result;
    renderApp();

    showToast('Success! File ready for download.', 'success');
  } catch (err) {
    console.error('Operation error:', err);
    state.isProcessing = false;
    renderApp();
    showToast(
      err instanceof UserFacingError
        ? err.message
        : 'Sorry, this file could not be processed. It may be damaged or in an unsupported format. Please try another file.',
      'error'
    );
  }
}

/**
 * Open Access & Token Modal (Informational Only - 100% Free)
 */
function openAccessModal() {
  showToast('Thinkcone Tools is 100% free with unlimited local processing!', 'info');
}

/**
 * Open Auth Modal (Informational Only - No Login Needed)
 */
function openAuthModal() {
  showToast('No sign-in or account needed! Full unlimited access is open.', 'info');
}

function closeModal() {
  const container = document.getElementById('modal-container-slot');
  if (container) container.innerHTML = '';
}

/**
 * Attach Global DOM Listeners
 */
function attachGlobalListeners() {
  // Navigation: Home Logo
  document.getElementById('logo-home-btn')?.addEventListener('click', () => {
    closeMobileMenu();
    goHome();
  });
  document.getElementById('nav-all-tools')?.addEventListener('click', () => {
    closeMobileMenu();
    goHome();
  });

  // Mobile drawer categories work from any screen (they used to do nothing inside a tool)
  document.querySelectorAll('.mobile-cat-btn[data-cat-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeCategory = btn.getAttribute('data-cat-id');
      state.searchQuery = '';
      closeMobileMenu();
      if (state.currentView === 'home') reRenderHome();
      else goHome();
    });
  });

  // Mobile Drawer Event Handlers
  document.getElementById('mobile-nav-backdrop')?.addEventListener('click', closeMobileMenu);
  document.getElementById('mobile-nav-close-btn')?.addEventListener('click', closeMobileMenu);
  document.getElementById('mobile-all-tools-btn')?.addEventListener('click', () => {
    closeMobileMenu();
    goHome();
  });

  // Mobile tool items
  document.querySelectorAll('[data-mobile-tool]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      closeMobileMenu();
      openTool(el.getAttribute('data-mobile-tool'));
    });
  });

  // Quick nav links
  document.querySelectorAll('[data-nav-tool]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      closeMobileMenu();
      openTool(el.getAttribute('data-nav-tool'));
    });
  });

  // Footer tool links
  document.querySelectorAll('[data-footer-tool]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      openTool(el.getAttribute('data-footer-tool'));
    });
  });

  // Footer links
  document.getElementById('footer-privacy-btn')?.addEventListener('click', (e) => {
    e.preventDefault();
    showToast('Your files are processed 100% locally on your machine. Zero cloud uploads.', 'success');
  });

  // Global Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMobileMenu();
      closeModal();
    } else if (
      e.key === '/' &&
      document.activeElement.tagName !== 'INPUT' &&
      document.activeElement.tagName !== 'TEXTAREA' &&
      state.currentView === 'home'
    ) {
      e.preventDefault();
      document.getElementById('tool-search-input')?.focus();
    }
  });

  // Home view listeners
  attachHomeListeners();

  // Studio listeners
  attachStudioListeners();
}

function attachHomeListeners() {
  // Search: only the results area is re-rendered, so the input keeps focus and caret.
  const searchInput = document.getElementById('tool-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      reRenderHomeResults();
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = getFilteredTools()[0];
        if (first) openTool(first.id);
      }
    });
  }
  attachHomeResultListeners();
}

function attachHomeResultListeners() {
  // Category filter tabs
  document.querySelectorAll('.th-tab[data-cat-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeCategory = btn.getAttribute('data-cat-id');
      reRenderHomeResults();
    });
  });

  // Tool cards
  document.querySelectorAll('[data-tool-card-id]').forEach((card) => {
    card.addEventListener('click', () => openTool(card.getAttribute('data-tool-card-id')));
  });

  // Reset search button (empty state)
  document.getElementById('reset-search-btn')?.addEventListener('click', () => {
    state.searchQuery = '';
    state.activeCategory = 'all';
    const input = document.getElementById('tool-search-input');
    if (input) input.value = '';
    reRenderHomeResults();
  });
}

function reRenderHomeResults() {
  const box = document.getElementById('home-results');
  if (!box) return reRenderHome();
  box.innerHTML = renderHomeResults();
  createIcons({ icons, root: box });
  attachHomeResultListeners();
}

function reRenderHome() {
  const main = document.getElementById('main-content-view');
  if (main && state.currentView === 'home') {
    main.innerHTML = renderHomeView();
    createIcons({ icons });
    attachHomeListeners();
  }
}

function attachStudioListeners() {
  // Back button
  document.getElementById('studio-back-btn')?.addEventListener('click', goHome);

  // Trigger file selection
  const fileInput = document.getElementById('file-picker-input');
  document.getElementById('trigger-file-select-btn')?.addEventListener('click', () => {
    fileInput?.click();
  });

  fileInput?.addEventListener('change', (e) => {
    handleFilesSelected(e.target.files);
  });

  // Try sample document button
  document.getElementById('try-sample-doc-btn')?.addEventListener('click', loadSamplePdf);

  // Drag and drop zone
  const dropZone = document.getElementById('file-drop-zone');
  if (dropZone) {
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });
    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('drag-over');
    });
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
      handleFilesSelected(e.dataTransfer.files);
    });
  }

  // Change file / Clear
  document.getElementById('change-file-btn')?.addEventListener('click', () => {
    state.selectedFiles = [];
    state.thumbnails = [];
    state.result = null;
    renderApp();
  });
  document.getElementById('clear-files-btn')?.addEventListener('click', () => {
    state.selectedFiles = [];
    state.thumbnails = [];
    state.result = null;
    renderApp();
  });

  // Add more files (merge or image converter)
  document.getElementById('add-more-files-btn')?.addEventListener('click', () => {
    const tool = TOOLS.find((t) => t.id === state.activeToolId);
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = tool ? tool.accept : '*';
    input.onchange = (e) => handleFilesSelected(e.target.files);
    input.click();
  });

  // Merge reorder actions
  document.querySelectorAll('[data-move-up]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.getAttribute('data-move-up'), 10);
      if (idx > 0) {
        const temp = state.selectedFiles[idx];
        state.selectedFiles[idx] = state.selectedFiles[idx - 1];
        state.selectedFiles[idx - 1] = temp;
        if (state.thumbnails.length > idx) {
          const tTemp = state.thumbnails[idx];
          state.thumbnails[idx] = state.thumbnails[idx - 1];
          state.thumbnails[idx - 1] = tTemp;
        }
        renderApp();
      }
    });
  });

  document.querySelectorAll('[data-move-down]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.getAttribute('data-move-down'), 10);
      if (idx < state.selectedFiles.length - 1) {
        const temp = state.selectedFiles[idx];
        state.selectedFiles[idx] = state.selectedFiles[idx + 1];
        state.selectedFiles[idx + 1] = temp;
        if (state.thumbnails.length > idx) {
          const tTemp = state.thumbnails[idx];
          state.thumbnails[idx] = state.thumbnails[idx + 1];
          state.thumbnails[idx + 1] = tTemp;
        }
        renderApp();
      }
    });
  });

  document.querySelectorAll('[data-remove-file]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.getAttribute('data-remove-file'), 10);
      state.selectedFiles.splice(idx, 1);
      if (state.thumbnails.length > idx) {
        state.thumbnails.splice(idx, 1);
      }
      renderApp();
    });
  });

  // Individual image download button (png2jpg style)
  document.querySelectorAll('[data-download-single-img]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.getAttribute('data-download-single-img'), 10);
      const item = state.result?.items?.[idx];
      if (item) {
        const mime = item.filename.endsWith('.png') ? 'image/png' : 'image/jpeg';
        const buf = await item.blob.arrayBuffer();
        downloadFile(buf, item.filename, mime);
        showToast(`Downloading ${item.filename}...`, 'success');
      }
    });
  });

  // PNG to JPG options
  const pngQualitySlider = document.getElementById('png-quality-slider');
  if (pngQualitySlider) {
    pngQualitySlider.addEventListener('input', (e) => {
      state.toolOptions.pngQuality = parseFloat(e.target.value);
      const label = pngQualitySlider.parentElement.querySelector('.form-label');
      if (label) {
        label.textContent = `JPG Image Quality (${Math.round(state.toolOptions.pngQuality * 100)}%)`;
      }
    });
  }

  document.querySelectorAll('[data-set-png-bg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.toolOptions.pngBgColor = btn.getAttribute('data-set-png-bg');
      renderApp();
    });
  });

  // ==========================================================================
  // Organize PDF (iLovePDF Style) Interactive Listeners
  // ==========================================================================
  if (state.activeToolId === 'organize') {
    // 1. Output filename input
    document.getElementById('organize-filename-input')?.addEventListener('input', (e) => {
      state.toolOptions.organizeCustomFilename = e.target.value;
    });

    // 2. Add more files via hidden file input
    const orgFileInput = document.getElementById('organize-file-input');
    const triggerFileAdd = () => orgFileInput?.click();
    document.getElementById('organize-add-files-btn')?.addEventListener('click', triggerFileAdd);
    document.getElementById('organize-empty-add-btn')?.addEventListener('click', triggerFileAdd);

    orgFileInput?.addEventListener('change', async (e) => {
      if (e.target.files && e.target.files.length > 0) {
        await handleOrganizeFilesSelected(e.target.files);
        orgFileInput.value = '';
      }
    });

    // 3. Add Blank Page
    const handleAddBlank = () => {
      state.toolOptions.organizePages.push({
        id: `blank_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fileIndex: -1,
        fileName: 'Blank Page',
        pageIndex: -1,
        pageNumber: null,
        rotation: 0,
        dataUrl: '',
        width: 200,
        height: 282,
        isBlank: true,
      });
      state.totalPages = state.toolOptions.organizePages.length;
      renderApp();
      showToast('Blank page inserted', 'success');
    };
    document.getElementById('organize-add-blank-btn')?.addEventListener('click', handleAddBlank);
    document.getElementById('sidebar-add-blank')?.addEventListener('click', handleAddBlank);
    document.getElementById('organize-empty-blank-btn')?.addEventListener('click', handleAddBlank);

    // 4. Rotate All Pages
    const handleRotateAll = (delta) => {
      if (!state.toolOptions.organizePages || state.toolOptions.organizePages.length === 0) return;
      state.toolOptions.organizePages.forEach((p) => {
        p.rotation = ((p.rotation + delta) % 360 + 360) % 360;
      });
      renderApp();
      showToast(`Rotated all pages ${delta > 0 ? '+90°' : '-90°'}`, 'info');
    };
    document.getElementById('organize-rot-all-left')?.addEventListener('click', () => handleRotateAll(-90));
    document.getElementById('sidebar-rot-all-left')?.addEventListener('click', () => handleRotateAll(-90));
    document.getElementById('organize-rot-all-right')?.addEventListener('click', () => handleRotateAll(90));
    document.getElementById('sidebar-rot-all-right')?.addEventListener('click', () => handleRotateAll(90));

    // 5. Sort Menu & Options
    const sortToggleBtn = document.getElementById('organize-sort-toggle-btn');
    const sortMenu = document.getElementById('organize-sort-menu');
    sortToggleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      sortMenu?.classList.toggle('hidden');
    });
    document.addEventListener('click', () => {
      sortMenu?.classList.add('hidden');
    });

    document.querySelectorAll('[data-org-sort]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sortType = btn.getAttribute('data-org-sort');
        sortMenu?.classList.add('hidden');
        if (sortType === 'original') {
          if (state.toolOptions.organizeInitialPages && state.toolOptions.organizeInitialPages.length > 0) {
            state.toolOptions.organizePages = JSON.parse(JSON.stringify(state.toolOptions.organizeInitialPages));
            renderApp();
            showToast('Restored original page order', 'info');
          }
        } else if (sortType === 'reverse') {
          state.toolOptions.organizePages.reverse();
          renderApp();
          showToast('Reversed page sequence', 'info');
        } else if (sortType === 'name') {
          state.toolOptions.organizePages.sort((a, b) => {
            if (a.fileName === b.fileName) return (a.pageIndex || 0) - (b.pageIndex || 0);
            return a.fileName.localeCompare(b.fileName);
          });
          renderApp();
          showToast('Sorted pages by file name', 'info');
        }
      });
    });

    document.getElementById('sidebar-reverse-order')?.addEventListener('click', () => {
      state.toolOptions.organizePages.reverse();
      renderApp();
      showToast('Reversed page sequence', 'info');
    });

    // 6. Reset & Clear All
    document.getElementById('organize-reset-btn')?.addEventListener('click', () => {
      if (state.toolOptions.organizeInitialPages && state.toolOptions.organizeInitialPages.length > 0) {
        state.toolOptions.organizePages = JSON.parse(JSON.stringify(state.toolOptions.organizeInitialPages));
        renderApp();
        showToast('Reset pages to initial order', 'info');
      }
    });

    document.getElementById('organize-clear-all-btn')?.addEventListener('click', () => {
      state.selectedFiles = [];
      state.toolOptions.organizePages = [];
      state.toolOptions.organizeInitialPages = [];
      state.totalPages = 0;
      renderApp();
      showToast('Cleared all pages', 'info');
    });

    // 7. Individual Card Actions (Rotate Left, Rotate Right, Duplicate, Delete)
    document.querySelectorAll('[data-org-rot-left]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-org-rot-left'), 10);
        const page = state.toolOptions.organizePages[idx];
        if (page) {
          page.rotation = ((page.rotation - 90) % 360 + 360) % 360;
          renderApp();
        }
      });
    });

    document.querySelectorAll('[data-org-rot-right]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-org-rot-right'), 10);
        const page = state.toolOptions.organizePages[idx];
        if (page) {
          page.rotation = (page.rotation + 90) % 360;
          renderApp();
        }
      });
    });

    // Move earlier / later (touch-friendly alternative to drag and drop)
    document.querySelectorAll('[data-org-move]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-org-move'), 10);
        const to = idx + parseInt(btn.getAttribute('data-dir'), 10);
        const list = state.toolOptions.organizePages;
        if (to < 0 || to >= list.length) return;
        const [moved] = list.splice(idx, 1);
        list.splice(to, 0, moved);
        renderApp();
      });
    });

    document.querySelectorAll('[data-org-dup]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-org-dup'), 10);
        const page = state.toolOptions.organizePages[idx];
        if (page) {
          const clone = {
            ...page,
            id: `org_${page.fileIndex}_${page.pageNumber}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          };
          state.toolOptions.organizePages.splice(idx + 1, 0, clone);
          state.totalPages = state.toolOptions.organizePages.length;
          renderApp();
          showToast('Page duplicated', 'success');
        }
      });
    });

    document.querySelectorAll('[data-org-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-org-del'), 10);
        state.toolOptions.organizePages.splice(idx, 1);
        state.totalPages = state.toolOptions.organizePages.length;
        renderApp();
        showToast('Page removed', 'info');
      });
    });

    // 8. Drag and Drop Reordering (HTML5)
    let orgDragSrcIdx = null;
    document.querySelectorAll('.organize-card[draggable="true"]').forEach((card) => {
      card.addEventListener('dragstart', (e) => {
        orgDragSrcIdx = parseInt(card.getAttribute('data-org-idx'), 10);
        card.classList.add('org-dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(orgDragSrcIdx));
      });

      card.addEventListener('dragend', () => {
        card.classList.remove('org-dragging');
        document.querySelectorAll('.organize-card.org-drag-over').forEach((el) => {
          el.classList.remove('org-drag-over');
        });
        orgDragSrcIdx = null;
      });

      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        card.classList.add('org-drag-over');
      });

      card.addEventListener('dragleave', () => {
        card.classList.remove('org-drag-over');
      });

      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('org-drag-over');
        const targetIdx = parseInt(card.getAttribute('data-org-idx'), 10);
        const srcIdx = orgDragSrcIdx !== null ? orgDragSrcIdx : parseInt(e.dataTransfer.getData('text/plain'), 10);
        if (!isNaN(srcIdx) && !isNaN(targetIdx) && srcIdx !== targetIdx) {
          const [movedItem] = state.toolOptions.organizePages.splice(srcIdx, 1);
          state.toolOptions.organizePages.splice(targetIdx, 0, movedItem);
          renderApp();
        }
      });
    });
  }

  // Generic option set buttons (data-set-opt)
  document.querySelectorAll('[data-set-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const optKey = btn.getAttribute('data-set-opt');
      const val = btn.getAttribute('data-opt-val');
      state.toolOptions[optKey] = val;
      renderApp();
    });
  });

  // Rotate angle buttons
  document.querySelectorAll('[data-set-rotate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.toolOptions.rotateAngle = parseInt(btn.getAttribute('data-set-rotate'), 10);
      renderApp();
    });
  });

  // Watermark color picker
  document.querySelectorAll('[data-set-watermark-color]').forEach((el) => {
    el.addEventListener('click', () => {
      state.toolOptions.watermarkColor = el.getAttribute('data-set-watermark-color');
      renderApp();
    });
  });

  // Sliders and inputs
  const watermarkInput = document.getElementById('watermark-text-input');
  if (watermarkInput) {
    watermarkInput.addEventListener('input', (e) => {
      state.toolOptions.watermarkText = e.target.value;
    });
  }

  const watermarkSize = document.getElementById('watermark-size-slider');
  if (watermarkSize) {
    watermarkSize.addEventListener('input', (e) => {
      state.toolOptions.watermarkSize = e.target.value;
      const label = watermarkSize.parentElement.querySelector('.form-label');
      if (label) label.textContent = `Font Size (${e.target.value}px)`;
    });
  }

  const watermarkOpacity = document.getElementById('watermark-opacity-slider');
  if (watermarkOpacity) {
    watermarkOpacity.addEventListener('input', (e) => {
      state.toolOptions.watermarkOpacity = e.target.value;
      const label = watermarkOpacity.parentElement.querySelector('.form-label');
      if (label) label.textContent = `Opacity (${Math.round(e.target.value * 100)}%)`;
    });
  }

  const watermarkRot = document.getElementById('watermark-rotation-slider');
  if (watermarkRot) {
    watermarkRot.addEventListener('input', (e) => {
      state.toolOptions.watermarkRotation = e.target.value;
      const label = watermarkRot.parentElement.querySelector('.form-label');
      if (label) label.textContent = `Rotation Angle (${e.target.value}°)`;
    });
  }

  const splitRangeInput = document.getElementById('split-range-input');
  if (splitRangeInput) {
    splitRangeInput.addEventListener('input', (e) => {
      state.toolOptions.splitRange = e.target.value;
    });
  }

  const protectPass = document.getElementById('protect-password-input');
  if (protectPass) {
    protectPass.addEventListener('input', (e) => {
      state.toolOptions.password = e.target.value;
    });
  }

  const unlockPass = document.getElementById('unlock-password-input');
  if (unlockPass) {
    unlockPass.addEventListener('input', (e) => {
      state.toolOptions.password = e.target.value;
    });
  }

  const pageNumFormat = document.getElementById('page-num-format-select');
  if (pageNumFormat) {
    pageNumFormat.addEventListener('change', (e) => {
      state.toolOptions.pageNumberFormat = e.target.value;
    });
  }

  const pageNumPos = document.getElementById('page-num-pos-select');
  if (pageNumPos) {
    pageNumPos.addEventListener('change', (e) => {
      state.toolOptions.pageNumberPosition = e.target.value;
    });
  }

  const imgScaleSelect = document.getElementById('img-scale-select');
  if (imgScaleSelect) {
    imgScaleSelect.addEventListener('change', (e) => {
      state.toolOptions.imgScale = parseFloat(e.target.value);
    });
  }

  // Merge filename input
  const mergeFilenameInput = document.getElementById('merge-filename-input');
  if (mergeFilenameInput) {
    mergeFilenameInput.addEventListener('input', (e) => {
      state.toolOptions.mergeFilename = e.target.value;
    });
  }

  // JPG-to-PDF custom filename
  const imgCustomFilenameInput = document.getElementById('img-custom-filename-input');
  if (imgCustomFilenameInput) {
    imgCustomFilenameInput.addEventListener('input', (e) => {
      state.toolOptions.imgCustomFilename = e.target.value;
    });
  }

  // Page numbers: skip first page toggle
  const skipFirstPageCheck = document.getElementById('skip-first-page-check');
  if (skipFirstPageCheck) {
    skipFirstPageCheck.addEventListener('change', (e) => {
      state.toolOptions.skipFirstPageNum = e.target.checked;
    });
  }

  // Page numbers: start number
  const pageNumStartInput = document.getElementById('page-num-start-input');
  if (pageNumStartInput) {
    pageNumStartInput.addEventListener('input', (e) => {
      state.toolOptions.pageNumberStart = parseInt(e.target.value, 10) || 1;
    });
  }

  // Split: visual page select — click thumbnail cards to toggle
  document.querySelectorAll('[data-split-page]').forEach((card) => {
    card.addEventListener('click', () => {
      const idx = parseInt(card.getAttribute('data-split-page'), 10);
      const selected = state.toolOptions.splitSelectedPages;
      const pos = selected.indexOf(idx);
      if (pos === -1) {
        selected.push(idx);
      } else {
        selected.splice(pos, 1);
      }
      renderApp();
    });
  });

  // Rotate: per-page rotate left/right buttons
  document.querySelectorAll('[data-per-rot-left]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.getAttribute('data-per-rot-left'), 10);
      if (!state.toolOptions.rotatePerPage) state.toolOptions.rotatePerPage = {};
      state.toolOptions.rotatePerPage[idx] = ((state.toolOptions.rotatePerPage[idx] || 0) - 90 + 360) % 360;
      // Update just the image transform without full re-render for smoothness
      const img = btn.closest('.rotate-page-card')?.querySelector('img');
      if (img) img.style.transform = `rotate(${state.toolOptions.rotatePerPage[idx]}deg)`;
      const label = btn.closest('.rotate-page-card')?.querySelector('.rotate-page-label');
      if (label) label.textContent = `Page ${idx + 1}${state.toolOptions.rotatePerPage[idx] ? ' ('+state.toolOptions.rotatePerPage[idx]+'°)' : ''}`;
    });
  });

  document.querySelectorAll('[data-per-rot-right]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = parseInt(btn.getAttribute('data-per-rot-right'), 10);
      if (!state.toolOptions.rotatePerPage) state.toolOptions.rotatePerPage = {};
      state.toolOptions.rotatePerPage[idx] = ((state.toolOptions.rotatePerPage[idx] || 0) + 90) % 360;
      const img = btn.closest('.rotate-page-card')?.querySelector('img');
      if (img) img.style.transform = `rotate(${state.toolOptions.rotatePerPage[idx]}deg)`;
      const label = btn.closest('.rotate-page-card')?.querySelector('.rotate-page-label');
      if (label) label.textContent = `Page ${idx + 1}${state.toolOptions.rotatePerPage[idx] ? ' ('+state.toolOptions.rotatePerPage[idx]+'°)' : ''}`;
    });
  });

  // Execute Action Button
  document.getElementById('execute-tool-action-btn')?.addEventListener('click', executeTool);

  // Initialize PDF Editor (Sejda-Style) if active
  const editorContainer = document.getElementById('interactive-pdf-editor-container');
  if (editorContainer && state.activeToolId === 'edit-pdf' && state.selectedFiles[0] && !state.result && !state.isProcessing) {
    new PdfEditor(editorContainer, state.selectedFiles[0], {
      onApplyChanges: (pagesEdits) => {
        state.toolOptions.editorPagesEdits = pagesEdits;
        executeTool();
      },
      onBack: () => {
        goHome();
      },
    });
  }

  // Result actions
  document.getElementById('result-download-btn')?.addEventListener('click', () => {
    if (state.result) {
      const mime =
        state.result.type === 'zip'
          ? 'application/zip'
          : state.result.type === 'txt'
          ? 'text/plain'
          : state.result.type === 'png'
          ? 'image/png'
          : state.result.type === 'jpg'
          ? 'image/jpeg'
          : 'application/pdf';
      downloadFile(state.result.data, state.result.filename, mime);
      showToast('Download started!', 'success');
    }
  });

  document.getElementById('copy-extracted-text-btn')?.addEventListener('click', () => {
    if (state.result && state.result.text) {
      navigator.clipboard.writeText(state.result.text);
      showToast('Text copied to clipboard!', 'success');
    }
  });

  document.getElementById('process-another-btn')?.addEventListener('click', () => {
    state.result = null;
    state.selectedFiles = [];
    state.thumbnails = [];
    renderApp();
  });

  document.getElementById('result-back-tools-btn')?.addEventListener('click', goHome);
}

// Initial render
renderApp();
