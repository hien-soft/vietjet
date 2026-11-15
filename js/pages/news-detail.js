/**
 * news-detail.js - Điều khiển trang Chi Tiết Bài Viết & Cẩm Nang Du Lịch
 */
import { newsService } from '../services/newsService.js';
import { renderHeader } from '../components/header.js';
import { renderFooter } from '../components/footer.js';

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Render Header & Footer
    await renderHeader('news');
    renderFooter();

    // 2. Tải chi tiết bài viết dựa theo Query URL
    await loadArticleDetail();
});

/**
 * Tải và hiển thị bài viết chi tiết
 */
async function loadArticleDetail() {
    const articleContainer = document.getElementById('news-article-content');
    const breadcrumbTitle = document.getElementById('breadcrumb-title');
    const sidebarContainer = document.getElementById('sidebar-related-news');

    const urlParams = new URLSearchParams(window.location.search);
    const idParam = urlParams.get('id');
    const slugParam = urlParams.get('slug');

    if (!idParam && !slugParam) {
        showNotFound('Không tìm thấy mã hoặc đường dẫn bài viết yêu cầu.');
        return;
    }

    try {
        let article = null;
        if (idParam) {
            article = await newsService.getNewsById(parseInt(idParam, 10));
        } else if (slugParam) {
            article = await newsService.getNewsBySlug(slugParam);
        }

        if (!article) {
            showNotFound('Bài viết không tồn tại hoặc đã bị gỡ bỏ.');
            return;
        }

        // Tăng lượt xem cho bài viết
        try {
            await newsService.incrementViews(article.id);
            article.views_count = (article.views_count || 0) + 1;
        } catch (e) {
            console.warn('Không thể tăng lượt xem:', e);
        }

        // Cập nhật tiêu đề trang và Breadcrumb
        document.title = `${article.title} - Vietjet Travel Portal`;
        if (breadcrumbTitle) {
            breadcrumbTitle.textContent = article.title;
        }

        // Hiển thị nội dung bài viết
        if (articleContainer) {
            articleContainer.innerHTML = renderArticleHtml(article);
            initShareButtons(article);
        }

        // Tải các bài viết liên quan ở Sidebar
        if (sidebarContainer) {
            await loadRelatedArticles(article.id, article.category, sidebarContainer);
        }

    } catch (err) {
        console.error('Lỗi khi tải chi tiết bài viết:', err);
        showNotFound(`Đã có lỗi xảy ra: ${err.message}`);
    }
}

/**
 * Hiển thị giao diện khi không tìm thấy bài viết
 */
function showNotFound(msg) {
    const articleContainer = document.getElementById('news-article-content');
    const breadcrumbTitle = document.getElementById('breadcrumb-title');
    if (breadcrumbTitle) breadcrumbTitle.textContent = 'Không tìm thấy bài viết';

    if (articleContainer) {
        articleContainer.innerHTML = `
            <div style="text-align: center; padding: 60px 20px;">
                <div style="font-size: 54px; margin-bottom: 16px;">📰</div>
                <h2 style="font-size: 1.5rem; color: #1e293b; margin-bottom: 12px;">Bài Viết Không Khả Dụng</h2>
                <p style="color: #64748b; max-width: 500px; margin: 0 auto 24px;">${escapeHtml(msg)}</p>
                <div style="display: flex; gap: 12px; justify-content: center;">
                    <a href="news.html" class="btn btn-primary">Xem Danh Sách Tin Tức</a>
                    <a href="index.html" class="btn btn-outline">Về Trang Chủ</a>
                </div>
            </div>
        `;
    }
}

/**
 * Tạo HTML hiển thị bài viết chi tiết
 */
function renderArticleHtml(article) {
    const dateFormatted = formatDate(article.published_at);
    const badgeHtml = getCategoryBadgeHtml(article.category);
    const formattedBody = formatArticleContent(article.content || '');

    return `
        <div class="article-header">
            <div>${badgeHtml}</div>
            <h1>${escapeHtml(article.title)}</h1>
            <div class="article-meta-row">
                <div class="article-meta-item">
                    <span>✍️</span>
                    <span>Tác giả: <strong>${escapeHtml(article.author || 'Ban Biên Tập Vietjet')}</strong></span>
                </div>
                <div class="article-meta-item">
                    <span>📅</span>
                    <span>Đăng ngày: ${dateFormatted}</span>
                </div>
                <div class="article-meta-item">
                    <span>👁️</span>
                    <span>${article.views_count || 1} lượt xem</span>
                </div>
            </div>
        </div>

        ${article.thumbnail_url ? `
            <div class="article-hero-image-box">
                <img src="${escapeHtml(article.thumbnail_url)}" alt="${escapeHtml(article.title)}" onerror="this.src='images/plane.jpg'">
            </div>
        ` : ''}

        ${article.summary ? `
            <div class="article-summary-callout">
                ${escapeHtml(article.summary)}
            </div>
        ` : ''}

        <div class="article-body-content">
            ${formattedBody}
        </div>

        <div class="article-share-bar">
            <div style="font-size: 13.5px; font-weight: 700; color: #1e293b;">
                Chia sẻ bài viết này:
            </div>
            <div class="share-buttons-group">
                <button type="button" class="btn-share" id="btn-share-fb" title="Chia sẻ qua Facebook">
                    <span>📘</span> Facebook
                </button>
                <button type="button" class="btn-share" id="btn-share-zalo" title="Chia sẻ qua Zalo">
                    <span>💬</span> Zalo
                </button>
                <button type="button" class="btn-share" id="btn-copy-link" title="Sao chép liên kết">
                    <span>🔗</span> Sao chép link
                </button>
            </div>
        </div>

        <div style="margin-top: 32px; padding-top: 20px; border-top: 1px dashed var(--color-border); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
            <a href="news.html" class="btn btn-outline" style="font-size: 13px;">
                ← Xem tất cả tin tức
            </a>
            <a href="flights.html" class="btn btn-primary" style="font-size: 13px;">
                ✈️ Đặt vé máy bay Vietjet ngay
            </a>
        </div>
    `;
}

/**
 * Xử lý định dạng nội dung bài viết (Markdown đơn giản / Đoạn văn)
 */
function formatArticleContent(rawContent) {
    if (!rawContent) return '<p>Nội dung đang được cập nhật...</p>';

    // Nếu đã chứa các thẻ HTML cấu trúc (như <p>, <h3>, <div>, <ul>)
    if (/<(p|h2|h3|ul|ol|table|div)[^>]*>/i.test(rawContent)) {
        return rawContent;
    }

    // Tách theo dòng đôi để tạo thành các đoạn văn <p>
    const paragraphs = rawContent.split(/\n\s*\n/);
    return paragraphs.map(p => {
        let text = escapeHtml(p.trim());

        // Hỗ trợ bullet points bắt đầu bằng dấu gạch ngang hoặc hoa thị
        if (text.startsWith('- ') || text.startsWith('* ')) {
            const listItems = text.split(/\n/).map(line => {
                const cleanLine = line.replace(/^[-*]\s*/, '').trim();
                return `<li>${cleanLine}</li>`;
            }).join('');
            return `<ul>${listItems}</ul>`;
        }

        // Hỗ trợ tiêu đề markdown ### hoặc ##
        if (text.startsWith('### ')) {
            return `<h4 style="font-size: 1.15rem; font-weight: 700; color: #1e293b; margin: 20px 0 10px;">${text.replace(/^###\s*/, '')}</h4>`;
        }
        if (text.startsWith('## ')) {
            return `<h3 style="font-size: 1.3rem; font-weight: 800; color: #1e293b; margin: 24px 0 12px;">${text.replace(/^##\s*/, '')}</h3>`;
        }

        // Thay đổi dòng đơn thành <br>
        text = text.replace(/\n/g, '<br>');
        return `<p>${text}</p>`;
    }).join('');
}

/**
 * Tải danh sách bài viết liên quan vào Sidebar
 */
async function loadRelatedArticles(currentId, category, container) {
    try {
        const related = await newsService.getRelatedNews(currentId, category, 5);
        if (!related || related.length === 0) {
            container.innerHTML = '<p style="color: #64748b; font-size: 13px;">Chưa có bài viết liên quan.</p>';
            return;
        }

        container.innerHTML = related.map(item => {
            const detailUrl = `news-detail.html?id=${item.id}&slug=${encodeURIComponent(item.slug || '')}`;
            const dateFormatted = formatDate(item.published_at);
            return `
                <a href="${detailUrl}" class="sidebar-news-item">
                    <img src="${escapeHtml(item.thumbnail_url)}" alt="${escapeHtml(item.title)}" class="sidebar-news-thumb" onerror="this.src='images/plane.jpg'">
                    <div class="sidebar-news-info">
                        <h4 class="sidebar-news-title">${escapeHtml(item.title)}</h4>
                        <div class="sidebar-news-date">📅 ${dateFormatted}</div>
                    </div>
                </a>
            `;
        }).join('');
    } catch (err) {
        console.error('Lỗi khi tải bài viết liên quan:', err);
        container.innerHTML = '<p style="color: #64748b; font-size: 13px;">Không thể tải bài viết liên quan.</p>';
    }
}

/**
 * Khởi tạo sự kiện chia sẻ
 */
function initShareButtons(article) {
    const currentUrl = window.location.href;
    const shareTitle = article.title;

    // Nút copy link
    const copyBtn = document.getElementById('btn-copy-link');
    if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(currentUrl);
                } else {
                    const tempInput = document.createElement('input');
                    tempInput.value = currentUrl;
                    document.body.appendChild(tempInput);
                    tempInput.select();
                    document.execCommand('copy');
                    document.body.removeChild(tempInput);
                }
                alert('Đã sao chép liên kết bài viết vào bộ nhớ tạm (Clipboard)!');
            } catch (err) {
                alert('Vui lòng sao chép liên kết trên thanh địa chỉ trình duyệt: ' + currentUrl);
            }
        });
    }

    // Nút Facebook
    const fbBtn = document.getElementById('btn-share-fb');
    if (fbBtn) {
        fbBtn.addEventListener('click', () => {
            const fbUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(currentUrl)}`;
            window.open(fbUrl, '_blank', 'width=600,height=400');
        });
    }

    // Nút Zalo
    const zaloBtn = document.getElementById('btn-share-zalo');
    if (zaloBtn) {
        zaloBtn.addEventListener('click', () => {
            const zaloUrl = `https://zalo.me/share?url=${encodeURIComponent(currentUrl)}&title=${encodeURIComponent(shareTitle)}`;
            window.open(zaloUrl, '_blank', 'width=600,height=400');
        });
    }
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
