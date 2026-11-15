/**
 * news.js - Điều khiển trang Danh Sách Tin Tức & Cẩm Nang Du Lịch (Public News Portal)
 */
import { newsService } from '../services/newsService.js';
import { renderHeader } from '../components/header.js';
import { renderFooter } from '../components/footer.js';

let currentCategory = 'all';
let currentSearch = '';
let currentSort = 'latest';

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Render Header & Footer
    await renderHeader('news');
    renderFooter();

    // 2. Đọc query params từ URL nếu có (?category=... &search=...)
    parseUrlParams();

    // 3. Đăng ký các sự kiện tương tác
    initEventListeners();

    // 4. Tải tin nổi bật và danh sách bài viết
    await Promise.all([
        loadFeaturedNews(),
        loadAllNews()
    ]);
});

/**
 * Đọc tham số trên thanh địa chỉ URL
 */
function parseUrlParams() {
    const urlParams = new URLSearchParams(window.location.search);
    const cat = urlParams.get('category');
    const q = urlParams.get('search') || urlParams.get('q');
    const sort = urlParams.get('sort');

    if (cat) {
        currentCategory = cat;
        // Kích hoạt tab tương ứng
        document.querySelectorAll('.category-pill-btn').forEach(btn => {
            if (btn.getAttribute('data-category') === cat) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });
    }

    if (q) {
        currentSearch = q.trim();
        const searchInput = document.getElementById('public-news-search');
        if (searchInput) searchInput.value = currentSearch;
    }

    if (sort) {
        currentSort = sort;
        const sortSelect = document.getElementById('news-sort-select');
        if (sortSelect) sortSelect.value = sort;
    }
}

/**
 * Gắn các sự kiện tìm kiếm, lọc danh mục, sắp xếp
 */
function initEventListeners() {
    // 1. Tìm kiếm bài viết
    const searchInput = document.getElementById('public-news-search');
    const searchBtn = document.getElementById('btn-public-search-news');

    if (searchBtn) {
        searchBtn.addEventListener('click', () => {
            currentSearch = searchInput ? searchInput.value.trim() : '';
            loadAllNews();
        });
    }

    if (searchInput) {
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                currentSearch = searchInput.value.trim();
                loadAllNews();
            }
        });
    }

    // 2. Tabs lọc theo danh mục
    const categoryTabs = document.querySelectorAll('.category-pill-btn');
    categoryTabs.forEach(btn => {
        btn.addEventListener('click', () => {
            categoryTabs.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentCategory = btn.getAttribute('data-category') || 'all';
            loadAllNews();
        });
    });

    // 3. Sắp xếp bài viết
    const sortSelect = document.getElementById('news-sort-select');
    if (sortSelect) {
        sortSelect.addEventListener('change', () => {
            currentSort = sortSelect.value;
            loadAllNews();
        });
    }

    // 4. Nút reset tìm kiếm trong empty state
    const resetBtn = document.getElementById('btn-reset-news-search');
    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            currentCategory = 'all';
            currentSearch = '';
            if (searchInput) searchInput.value = '';
            
            categoryTabs.forEach(b => {
                if (b.getAttribute('data-category') === 'all') b.classList.add('active');
                else b.classList.remove('active');
            });

            loadAllNews();
        });
    }
}

/**
 * Tải danh sách bài viết nổi bật (Featured)
 */
async function loadFeaturedNews() {
    const featuredSection = document.getElementById('news-featured-section');
    const container = document.getElementById('featured-news-grid');
    if (!container || !featuredSection) return;

    try {
        const featuredList = await newsService.getFeaturedNews(2);
        if (!featuredList || featuredList.length === 0) {
            featuredSection.style.display = 'none';
            return;
        }

        featuredSection.style.display = 'block';
        container.innerHTML = featuredList.map(item => createFeaturedCardHtml(item)).join('');
    } catch (err) {
        console.error('Lỗi khi tải bài viết nổi bật:', err);
        featuredSection.style.display = 'none';
    }
}

/**
 * Tải toàn bộ danh sách bài viết theo bộ lọc
 */
async function loadAllNews() {
    const gridContainer = document.getElementById('all-news-grid');
    const emptyState = document.getElementById('news-empty-state');
    const countBadge = document.getElementById('news-total-count');

    if (!gridContainer) return;

    // Loading indicator
    gridContainer.innerHTML = `
        <div style="grid-column: 1/-1; text-align: center; padding: 40px 0; color: #64748b;">
            <p>Đang nạp bài viết từ CSDL...</p>
        </div>
    `;

    try {
        const { items, total } = await newsService.getAllNews({
            category: currentCategory,
            search: currentSearch,
            sort: currentSort,
            status: 'PUBLISHED',
            limit: 60
        });

        if (countBadge) {
            countBadge.textContent = `${total} bài viết`;
        }

        if (!items || items.length === 0) {
            gridContainer.classList.add('d-none');
            if (emptyState) emptyState.classList.remove('d-none');
        } else {
            if (emptyState) emptyState.classList.add('d-none');
            gridContainer.classList.remove('d-none');
            gridContainer.innerHTML = items.map(item => createNewsCardHtml(item)).join('');
        }
    } catch (err) {
        console.error('Lỗi khi tải danh sách tin tức:', err);
        gridContainer.innerHTML = `
            <div style="grid-column: 1/-1; text-align: center; color: var(--color-primary); padding: 40px 0;">
                <p>Không thể tải dữ liệu bài viết: ${escapeHtml(err.message)}</p>
            </div>
        `;
    }
}

/**
 * Tạo HTML cho Card bài viết nổi bật (Featured)
 */
function createFeaturedCardHtml(item) {
    const dateFormatted = formatDate(item.published_at);
    const detailUrl = `news-detail.html?id=${item.id}&slug=${encodeURIComponent(item.slug || '')}`;
    const badgeHtml = getCategoryBadgeHtml(item.category);

    return `
        <article class="featured-card">
            <div class="featured-thumb-box">
                <a href="${detailUrl}">
                    <img src="${escapeHtml(item.thumbnail_url)}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.src='images/plane.jpg'">
                </a>
                <div class="featured-badge-float">
                    ${badgeHtml}
                </div>
            </div>
            <div class="featured-body">
                <div class="featured-meta">
                    <span>✍️ ${escapeHtml(item.author || 'Vietjet')}</span>
                    <span>•</span>
                    <span>📅 ${dateFormatted}</span>
                    <span>•</span>
                    <span>👁️ ${item.views_count || 0} lượt xem</span>
                </div>
                <h3 class="featured-title">
                    <a href="${detailUrl}" style="color: inherit; text-decoration: none;">
                        ${escapeHtml(item.title)}
                    </a>
                </h3>
                <p class="featured-summary">
                    ${escapeHtml(item.summary || '')}
                </p>
                <div style="margin-top: auto; padding-top: 14px;">
                    <a href="${detailUrl}" class="news-read-more-link">
                        Đọc chi tiết <span>→</span>
                    </a>
                </div>
            </div>
        </article>
    `;
}

/**
 * Tạo HTML cho Card bài viết thông thường
 */
function createNewsCardHtml(item) {
    const dateFormatted = formatDate(item.published_at);
    const detailUrl = `news-detail.html?id=${item.id}&slug=${encodeURIComponent(item.slug || '')}`;
    const badgeHtml = getCategoryBadgeHtml(item.category);

    return `
        <article class="news-card">
            <div class="news-thumb-box">
                <a href="${detailUrl}">
                    <img src="${escapeHtml(item.thumbnail_url)}" alt="${escapeHtml(item.title)}" loading="lazy" onerror="this.src='images/plane.jpg'">
                </a>
                <div style="position: absolute; top: 10px; left: 10px; z-index: 2;">
                    ${badgeHtml}
                </div>
            </div>
            <div class="news-card-body">
                <div class="news-card-meta">
                    <span>📅 ${dateFormatted}</span>
                    <span>👁️ ${item.views_count || 0} lượt</span>
                </div>
                <h3 class="news-card-title">
                    <a href="${detailUrl}" style="color: inherit; text-decoration: none;">
                        ${escapeHtml(item.title)}
                    </a>
                </h3>
                <p class="news-card-summary">
                    ${escapeHtml(item.summary || '')}
                </p>
                <div style="margin-top: auto; padding-top: 12px; border-top: 1px dashed var(--color-border);">
                    <a href="${detailUrl}" class="news-read-more-link">
                        Xem tiếp <span>→</span>
                    </a>
                </div>
            </div>
        </article>
    `;
}

/**
 * Lấy Badge danh mục tương ứng
 */
function getCategoryBadgeHtml(category) {
    switch (category) {
        case 'Khuyến mãi':
            return '<span class="badge badge-primary-gradient">🎁 Khuyến Mãi</span>';
        case 'Cẩm nang du lịch':
            return '<span class="badge badge-eco">🎒 Cẩm Nang Du Lịch</span>';
        case 'Tin Vietjet':
            return '<span class="badge badge-business">✈️ Tin Vietjet</span>';
        case 'Điểm đến':
            return '<span class="badge badge-purple">🏖️ Điểm Đến</span>';
        default:
            return `<span class="badge badge-primary">${escapeHtml(category || 'Tin tức')}</span>`;
    }
}

/**
 * Định dạng ngày YYYY-MM-DD -> DD/MM/YYYY
 */
function formatDate(dateStr) {
    if (!dateStr) return '';
    try {
        const parts = dateStr.split('-');
        if (parts.length === 3) {
            return `${parts[2]}/${parts[1]}/${parts[0]}`;
        }
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return dateStr;
        return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    } catch {
        return dateStr;
    }
}

/**
 * Thoát ký tự HTML an toàn
 */
function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
