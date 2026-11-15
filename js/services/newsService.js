/**
 * newsService.js - Tầng dịch vụ quản lý Tin Tức & Cẩm Nang Du Lịch (CMS)
 * Hỗ trợ toàn diện các thao tác CRUD và truy vấn lọc tìm kiếm
 */
import { dbInstance } from '../db/database.js';

/**
 * Chuyển đổi tiêu đề tiếng Việt thành slug URL thân thiện
 */
function toSlug(str) {
    if (!str) return 'tin-tuc-' + Date.now();
    let slug = str.toLowerCase();
    slug = slug.replace(/[áàảãạăắằẳẵặâấầẩẫậ]/g, 'a');
    slug = slug.replace(/[éèẻẽẹêếềểễệ]/g, 'e');
    slug = slug.replace(/[íìỉĩị]/g, 'i');
    slug = slug.replace(/[óòỏõọôốồổỗộơớờởỡợ]/g, 'o');
    slug = slug.replace(/[úùủũụưứừửữự]/g, 'u');
    slug = slug.replace(/[ýỳỷỹỵ]/g, 'y');
    slug = slug.replace(/đ/g, 'd');
    slug = slug.replace(/[^a-z0-9\s-]/g, '');
    slug = slug.replace(/[\s-]+/g, '-').trim();
    return slug.replace(/^-+|-+$/g, '') || ('tin-tuc-' + Date.now());
}

export const newsService = {
    /**
     * Lấy danh sách tin tức với các bộ lọc
     */
    async getAllNews(options = {}) {
        await dbInstance.init();
        const {
            category = 'all',
            search = '',
            status = 'PUBLISHED',
            isFeatured = null,
            limit = 50,
            offset = 0,
            sort = 'latest'
        } = options;

        let conditions = [];
        let params = [];

        if (status && status !== 'all') {
            conditions.push('status = ?');
            params.push(status);
        }

        if (category && category !== 'all') {
            conditions.push('category = ?');
            params.push(category);
        }

        if (isFeatured !== null) {
            conditions.push('is_featured = ?');
            params.push(isFeatured ? 1 : 0);
        }

        if (search && search.trim()) {
            conditions.push('(title LIKE ? OR summary LIKE ? OR author LIKE ?)');
            const s = `%${search.trim()}%`;
            params.push(s, s, s);
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

        let orderClause = 'ORDER BY published_at DESC, id DESC';
        if (sort === 'views_desc') orderClause = 'ORDER BY views_count DESC';
        if (sort === 'oldest') orderClause = 'ORDER BY published_at ASC, id ASC';
        if (sort === 'title_asc') orderClause = 'ORDER BY title ASC';

        const sql = `
            SELECT * FROM news 
            ${whereClause} 
            ${orderClause} 
            LIMIT ? OFFSET ?
        `;
        params.push(limit, offset);

        const items = dbInstance.query(sql, params);

        // Đếm tổng số lượng
        const countSql = `SELECT COUNT(*) as total FROM news ${whereClause}`;
        const total = dbInstance.queryOne(countSql, params.slice(0, -2))?.total || 0;

        return { items, total };
    },

    /**
     * Lấy danh sách tin nổi bật cho trang chủ hoặc banner
     */
    async getFeaturedNews(limit = 4) {
        await dbInstance.init();
        const sql = `
            SELECT * FROM news 
            WHERE status = 'PUBLISHED' AND is_featured = 1 
            ORDER BY published_at DESC, id DESC 
            LIMIT ?
        `;
        return dbInstance.query(sql, [limit]);
    },

    /**
     * Lấy chi tiết bài viết theo ID
     */
    async getNewsById(id) {
        await dbInstance.init();
        return dbInstance.queryOne('SELECT * FROM news WHERE id = ?', [id]);
    },

    /**
     * Lấy chi tiết bài viết theo Slug
     */
    async getNewsBySlug(slug) {
        await dbInstance.init();
        return dbInstance.queryOne('SELECT * FROM news WHERE slug = ?', [slug]);
    },

    /**
     * Tăng số lượt xem của bài viết
     */
    async incrementViews(id) {
        await dbInstance.init();
        return dbInstance.execute('UPDATE news SET views_count = views_count + 1 WHERE id = ?', [id]);
    },

    /**
     * Lấy danh mục tin tức và số lượng bài viết tương ứng
     */
    async getCategories() {
        await dbInstance.init();
        const sql = `
            SELECT category, COUNT(*) as count 
            FROM news 
            WHERE status = 'PUBLISHED' 
            GROUP BY category 
            ORDER BY count DESC
        `;
        return dbInstance.query(sql);
    },

    /**
     * Lấy các bài viết liên quan hoặc mới nhất (loại trừ bài hiện tại)
     */
    async getRelatedNews(currentId, category, limit = 4) {
        await dbInstance.init();
        const sql = `
            SELECT * FROM news 
            WHERE status = 'PUBLISHED' AND id != ? AND (category = ? OR 1=1) 
            ORDER BY (category = ?) DESC, published_at DESC 
            LIMIT ?
        `;
        return dbInstance.query(sql, [currentId, category, category, limit]);
    },

    // ==========================================
    // CÁC PHƯƠNG THỨC CRUD PHỤC VỤ CMS ADMIN
    // ==========================================

    /**
     * Lưu bài viết (Thêm mới hoặc Cập nhật)
     */
    async saveNews(newsData) {
        await dbInstance.init();
        const title = (newsData.title || '').trim();
        if (!title) throw new Error('Vui lòng nhập tiêu đề bài viết.');

        let slug = newsData.slug && newsData.slug.trim() ? toSlug(newsData.slug) : toSlug(title);
        const category = newsData.category || 'Khuyến mãi';
        const thumbnail_url = newsData.thumbnail_url || 'images/tours/tour-phuquoc.jpg';
        const summary = (newsData.summary || '').trim();
        const content = (newsData.content || '').trim();
        const author = (newsData.author || 'Ban Biên Tập Vietjet').trim();
        const published_at = newsData.published_at || new Date().toISOString().split('T')[0];
        const is_featured = newsData.is_featured ? 1 : 0;
        const status = newsData.status || 'PUBLISHED';

        if (newsData.id) {
            // Cập nhật bài viết
            const checkDuplicate = dbInstance.queryOne('SELECT id FROM news WHERE slug = ? AND id != ?', [slug, newsData.id]);
            if (checkDuplicate) {
                slug += '-' + Date.now().toString().slice(-4);
            }

            const sql = `
                UPDATE news SET
                    title = ?, slug = ?, category = ?, thumbnail_url = ?,
                    summary = ?, content = ?, author = ?, published_at = ?,
                    is_featured = ?, status = ?
                WHERE id = ?
            `;
            dbInstance.execute(sql, [
                title, slug, category, thumbnail_url,
                summary, content, author, published_at,
                is_featured, status, newsData.id
            ]);
        } else {
            // Thêm bài viết mới
            const checkDuplicate = dbInstance.queryOne('SELECT id FROM news WHERE slug = ?', [slug]);
            if (checkDuplicate) {
                slug += '-' + Date.now().toString().slice(-4);
            }

            const sql = `
                INSERT INTO news (
                    title, slug, category, thumbnail_url,
                    summary, content, author, published_at,
                    is_featured, views_count, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            `;
            dbInstance.execute(sql, [
                title, slug, category, thumbnail_url,
                summary, content, author, published_at,
                is_featured, status
            ]);
        }

        return true;
    },

    /**
     * Xóa bài viết
     */
    async deleteNews(id) {
        await dbInstance.init();
        return dbInstance.execute('DELETE FROM news WHERE id = ?', [id]);
    },

    /**
     * Bật/Tắt cờ nổi bật (Featured)
     */
    async toggleFeatured(id) {
        await dbInstance.init();
        return dbInstance.execute('UPDATE news SET is_featured = (1 - is_featured) WHERE id = ?', [id]);
    },

    /**
     * Cập nhật trạng thái bài viết (PUBLISHED | DRAFT)
     */
    async updateStatus(id, newStatus) {
        await dbInstance.init();
        return dbInstance.execute('UPDATE news SET status = ? WHERE id = ?', [newStatus, id]);
    },

    /**
     * Thống kê bài viết cho Dashboard Admin CMS
     */
    async getCmsStats() {
        await dbInstance.init();
        const total = dbInstance.queryOne('SELECT COUNT(*) as count FROM news')?.count || 0;
        const published = dbInstance.queryOne("SELECT COUNT(*) as count FROM news WHERE status = 'PUBLISHED'")?.count || 0;
        const draft = dbInstance.queryOne("SELECT COUNT(*) as count FROM news WHERE status = 'DRAFT'")?.count || 0;
        const views = dbInstance.queryOne('SELECT SUM(views_count) as total FROM news')?.total || 0;

        return { total, published, draft, views };
    }
};
