/**
 * adminService.js - Tầng nghiệp vụ phục vụ trang Quản Trị Viên (Admin Portal)
 * Quản lý Chuyến Bay, Tour Du Lịch, Đơn Đặt Chỗ, Google Map & RBAC Vai Trò / Phân Quyền
 */
import { dbInstance } from '../db/database.js';

const CURRENT_USER_KEY = 'vietjet_admin_current_user_v1';

export const adminService = {
    // ==========================================
    // 1. DASHBOARD THỐNG KÊ
    // ==========================================
    async getDashboardStats() {
        await dbInstance.init();
        const flightCount = dbInstance.queryOne('SELECT COUNT(*) as count FROM flights')?.count || 0;
        const tourCount = dbInstance.queryOne('SELECT COUNT(*) as count FROM tours')?.count || 0;
        const orderCount = dbInstance.queryOne('SELECT COUNT(*) as count FROM orders')?.count || 0;
        const mapCount = dbInstance.queryOne('SELECT COUNT(*) as count FROM map_locations WHERE is_active = 1')?.count || 0;
        const newsCount = dbInstance.queryOne('SELECT COUNT(*) as count FROM news')?.count || 0;
        const revenue = dbInstance.queryOne('SELECT SUM(total_amount) as total FROM orders')?.total || 0;

        return {
            flightCount,
            tourCount,
            orderCount,
            mapCount,
            newsCount,
            revenue
        };
    },

    // ==========================================
    // 2. QUẢN LÝ CHUYẾN BAY (FLIGHTS)
    // ==========================================
    async getAllFlights() {
        await dbInstance.init();
        const sql = `
            SELECT f.*, a.name AS airline_name, a.code AS airline_code,
                   dep.city AS dep_city, arr.city AS arr_city
            FROM flights f
            JOIN airlines a ON f.airline_id = a.id
            JOIN airports dep ON f.departure_airport = dep.code
            JOIN airports arr ON f.arrival_airport = arr.code
            ORDER BY f.id DESC
        `;
        return dbInstance.query(sql);
    },

    async saveFlight(flight) {
        await dbInstance.init();
        if (flight.id) {
            // Cập nhật
            const sql = `
                UPDATE flights SET 
                    flight_number = ?, airline_id = ?, departure_airport = ?, arrival_airport = ?,
                    departure_time = ?, arrival_time = ?, duration = ?, aircraft_type = ?,
                    price_economy = ?, price_business = ?, seats_available = ?, is_direct = ?,
                    baggage_info = ?, meal_info = ?
                WHERE id = ?
            `;
            dbInstance.execute(sql, [
                flight.flight_number, flight.airline_id, flight.departure_airport, flight.arrival_airport,
                flight.departure_time, flight.arrival_time, flight.duration, flight.aircraft_type,
                flight.price_economy, flight.price_business, flight.seats_available, flight.is_direct,
                flight.baggage_info, flight.meal_info, flight.id
            ]);
        } else {
            // Thêm mới
            const sql = `
                INSERT INTO flights (
                    flight_number, airline_id, departure_airport, arrival_airport,
                    departure_time, arrival_time, duration, aircraft_type,
                    price_economy, price_business, seats_available, is_direct,
                    baggage_info, meal_info
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;
            dbInstance.execute(sql, [
                flight.flight_number, flight.airline_id, flight.departure_airport, flight.arrival_airport,
                flight.departure_time, flight.arrival_time, flight.duration, flight.aircraft_type,
                flight.price_economy, flight.price_business, flight.seats_available, flight.is_direct,
                flight.baggage_info, flight.meal_info
            ]);
        }
        return true;
    },

    async deleteFlight(id) {
        await dbInstance.init();
        return dbInstance.execute('DELETE FROM flights WHERE id = ?', [id]);
    },

    // ==========================================
    // 3. QUẢN LÝ TOUR DU LỊCH (TOURS & MAP)
    // ==========================================
    async getAllTours() {
        await dbInstance.init();
        const sql = `
            SELECT t.*, a.name AS airline_name,
                   (SELECT COUNT(*) FROM tour_itineraries WHERE tour_id = t.id) AS days_count
            FROM tours t
            JOIN airlines a ON t.airline_id = a.id
            ORDER BY t.id DESC
        `;
        return dbInstance.query(sql);
    },

    async saveTour(tour) {
        await dbInstance.init();
        if (tour.id) {
            // Cập nhật
            const sql = `
                UPDATE tours SET 
                    title = ?, destination = ?, thumbnail_url = ?, airline_id = ?,
                    duration_days = ?, duration_nights = ?, price = ?, departure_date = ?,
                    aircraft_type = ?, departure_airport = ?, is_featured = ?, overview = ?,
                    map_url = ?
                WHERE id = ?
            `;
            dbInstance.execute(sql, [
                tour.title, tour.destination, tour.thumbnail_url, tour.airline_id,
                tour.duration_days, tour.duration_nights, tour.price, tour.departure_date,
                tour.aircraft_type, tour.departure_airport || 'SGN', tour.is_featured ? 1 : 0, tour.overview,
                tour.map_url || null,
                tour.id
            ]);
        } else {
            // Thêm mới
            const sql = `
                INSERT INTO tours (
                    title, destination, thumbnail_url, airline_id,
                    duration_days, duration_nights, price, departure_date,
                    aircraft_type, departure_airport, is_featured, overview,
                    map_url
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;
            dbInstance.execute(sql, [
                tour.title, tour.destination, tour.thumbnail_url, tour.airline_id,
                tour.duration_days, tour.duration_nights, tour.price, tour.departure_date,
                tour.aircraft_type, tour.departure_airport || 'SGN', tour.is_featured ? 1 : 0, tour.overview,
                tour.map_url || null
            ]);
        }
        return true;
    },

    async deleteTour(id) {
        await dbInstance.init();
        dbInstance.execute('DELETE FROM tour_itineraries WHERE tour_id = ?', [id]);
        return dbInstance.execute('DELETE FROM tours WHERE id = ?', [id]);
    },

    // ==========================================
    // 4. QUẢN LÝ ĐƠN HÀNG (ORDERS)
    // ==========================================
    async getAllOrders() {
        await dbInstance.init();
        const sql = `
            SELECT o.*, 
                   (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) AS total_items
            FROM orders o
            ORDER BY o.id DESC
        `;
        return dbInstance.query(sql);
    },

    async getOrderDetails(orderId) {
        await dbInstance.init();
        const order = dbInstance.queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!order) return null;
        const items = dbInstance.query('SELECT * FROM order_items WHERE order_id = ?', [orderId]);
        return {
            ...order,
            items
        };
    },

    async updateOrderStatus(orderId, status) {
        await dbInstance.init();
        return dbInstance.execute('UPDATE orders SET status = ? WHERE id = ?', [status, orderId]);
    },

    async deleteOrder(orderId) {
        await dbInstance.init();
        dbInstance.execute('DELETE FROM order_items WHERE order_id = ?', [orderId]);
        return dbInstance.execute('DELETE FROM orders WHERE id = ?', [orderId]);
    },

    // ==========================================
    // 5. QUẢN LÝ GOOGLE MAP (MAP LOCATIONS)
    // ==========================================
    async getAllMapLocations() {
        await dbInstance.init();
        const sql = `
            SELECT * FROM map_locations
            ORDER BY display_order ASC, id DESC
        `;
        return dbInstance.query(sql);
    },

    async getMapLocationById(id) {
        await dbInstance.init();
        return dbInstance.queryOne('SELECT * FROM map_locations WHERE id = ?', [id]);
    },

    async saveMapLocation(loc) {
        await dbInstance.init();
        // Chuẩn hóa embed_url nếu người dùng dán cả thẻ iframe
        let embedUrl = loc.embed_url ? loc.embed_url.trim() : '';
        if (embedUrl.includes('<iframe')) {
            const match = embedUrl.match(/src=["']([^"']+)["']/);
            if (match && match[1]) {
                embedUrl = match[1];
            }
        }
        if (!embedUrl.startsWith('http')) {
            embedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(loc.address || loc.title)}&t=&z=14&ie=UTF8&iwloc=&output=embed`;
        }

        if (loc.id) {
            const sql = `
                UPDATE map_locations SET
                    title = ?, category = ?, address = ?, phone = ?,
                    embed_url = ?, lat = ?, lng = ?, is_active = ?, display_order = ?
                WHERE id = ?
            `;
            dbInstance.execute(sql, [
                loc.title, loc.category, loc.address, loc.phone || '',
                embedUrl, loc.lat || 0, loc.lng || 0, loc.is_active ? 1 : 0, loc.display_order || 0,
                loc.id
            ]);
        } else {
            const sql = `
                INSERT INTO map_locations (
                    title, category, address, phone, embed_url, lat, lng, is_active, display_order
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;
            dbInstance.execute(sql, [
                loc.title, loc.category, loc.address, loc.phone || '',
                embedUrl, loc.lat || 0, loc.lng || 0, loc.is_active ? 1 : 0, loc.display_order || 0
            ]);
        }
        return true;
    },

    async deleteMapLocation(id) {
        await dbInstance.init();
        return dbInstance.execute('DELETE FROM map_locations WHERE id = ?', [id]);
    },

    // ==========================================
    // 6. QUẢN LÝ RBAC: VAI TRÒ & PHÂN QUYỀN (ROLES & USERS)
    // ==========================================
    async getAllRoles() {
        await dbInstance.init();
        const sql = `
            SELECT r.*,
                   (SELECT COUNT(*) FROM admin_users WHERE role_id = r.id) AS user_count
            FROM admin_roles r
            ORDER BY r.id ASC
        `;
        return dbInstance.query(sql);
    },

    async getRoleById(id) {
        await dbInstance.init();
        return dbInstance.queryOne('SELECT * FROM admin_roles WHERE id = ?', [id]);
    },

    async saveRole(role) {
        await dbInstance.init();
        const permissionsStr = typeof role.permissions === 'string' 
            ? role.permissions 
            : JSON.stringify(role.permissions || []);

        if (role.id) {
            const sql = `
                UPDATE admin_roles SET
                    code = ?, name = ?, description = ?, badge_color = ?, permissions = ?
                WHERE id = ?
            `;
            dbInstance.execute(sql, [
                role.code, role.name, role.description, role.badge_color || 'gradient-red', permissionsStr,
                role.id
            ]);
        } else {
            const sql = `
                INSERT INTO admin_roles (code, name, description, badge_color, permissions)
                VALUES (?, ?, ?, ?, ?)
            `;
            dbInstance.execute(sql, [
                role.code, role.name, role.description, role.badge_color || 'gradient-red', permissionsStr
            ]);
        }
        return true;
    },

    async deleteRole(id) {
        await dbInstance.init();
        // Không xóa super_admin
        if (id === 1) throw new Error('Không thể xóa vai trò Super Admin gốc của hệ thống!');
        const userCount = dbInstance.queryOne('SELECT COUNT(*) as count FROM admin_users WHERE role_id = ?', [id])?.count || 0;
        if (userCount > 0) throw new Error(`Còn ${userCount} người dùng thuộc vai trò này. Hãy chuyển vai trò của họ trước khi xóa!`);
        return dbInstance.execute('DELETE FROM admin_roles WHERE id = ?', [id]);
    },

    async getAllUsers() {
        await dbInstance.init();
        const sql = `
            SELECT u.id, u.email, u.full_name, u.role_id, u.avatar, u.status, u.created_at,
                   r.code AS role_code, r.name AS role_name, r.badge_color, r.permissions
            FROM admin_users u
            JOIN admin_roles r ON u.role_id = r.id
            ORDER BY u.id ASC
        `;
        return dbInstance.query(sql);
    },

    async getUserById(id) {
        await dbInstance.init();
        const sql = `
            SELECT u.*, r.code AS role_code, r.name AS role_name, r.permissions
            FROM admin_users u
            JOIN admin_roles r ON u.role_id = r.id
            WHERE u.id = ?
        `;
        return dbInstance.queryOne(sql, [id]);
    },

    async saveUser(user) {
        await dbInstance.init();
        if (user.id) {
            let sql = `
                UPDATE admin_users SET
                    email = ?, full_name = ?, role_id = ?, avatar = ?, status = ?
            `;
            const params = [user.email, user.full_name, user.role_id, user.avatar || '👤', user.status || 'ACTIVE'];
            
            if (user.password && user.password.trim().length > 0) {
                sql += `, password = ?`;
                params.push(user.password);
            }
            sql += ` WHERE id = ?`;
            params.push(user.id);
            dbInstance.execute(sql, params);
        } else {
            const sql = `
                INSERT INTO admin_users (email, full_name, password, role_id, avatar, status)
                VALUES (?, ?, ?, ?, ?, ?)
            `;
            dbInstance.execute(sql, [
                user.email, user.full_name, user.password || '123456',
                user.role_id, user.avatar || '👤', user.status || 'ACTIVE'
            ]);
        }
        return true;
    },

    async deleteUser(id) {
        await dbInstance.init();
        if (id === 1) throw new Error('Không thể xóa tài khoản Super Admin quản trị cao nhất!');
        return dbInstance.execute('DELETE FROM admin_users WHERE id = ?', [id]);
    },

    async toggleUserStatus(id) {
        await dbInstance.init();
        if (id === 1) throw new Error('Không thể khóa tài khoản Super Admin!');
        const user = await this.getUserById(id);
        if (!user) throw new Error('Không tìm thấy người dùng!');
        const newStatus = user.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
        dbInstance.execute('UPDATE admin_users SET status = ? WHERE id = ?', [newStatus, id]);
        return newStatus;
    },

    // ==========================================
    // 7. XÁC THỰC & PHÂN QUYỀN HIỆN TẠI (CURRENT AUTH)
    // ==========================================
    async authenticateUser(email, password, remember = false) {
        await dbInstance.init();
        const input = (email || '').trim().toLowerCase();
        const inputWithCom = input.endsWith('@gmail') ? input + '.com' : input;
        const inputWithoutCom = input.endsWith('@gmail.com') ? input.replace(/\.com$/, '') : input;

        const sql = `
            SELECT u.*, r.code AS role_code, r.name AS role_name, r.permissions
            FROM admin_users u
            JOIN admin_roles r ON u.role_id = r.id
            WHERE (
                LOWER(u.email) = ? 
                OR LOWER(u.email) = ? 
                OR LOWER(u.email) = ?
            ) AND u.password = ?
        `;
        const user = dbInstance.queryOne(sql, [input, inputWithCom, inputWithoutCom, password]);
        if (!user) return null;
        if (user.status !== 'ACTIVE') throw new Error('Tài khoản này hiện đang bị khóa!');
        this.setCurrentUser(user, remember);
        return user;
    },

    getCurrentUser() {
        try {
            const saved = sessionStorage.getItem(CURRENT_USER_KEY) || localStorage.getItem(CURRENT_USER_KEY);
            if (saved) {
                const user = JSON.parse(saved);
                if (user && user.id === 1) {
                    user.email = 'hiensoft@gmail.com';
                    user.full_name = 'Hien Soft (Super Admin)';
                }
                return user;
            }
        } catch (e) {
            console.warn('Lỗi đọc user từ storage:', e);
        }
        return null;
    },

    setCurrentUser(user, remember = false) {
        try {
            const dataStr = JSON.stringify(user);
            sessionStorage.setItem(CURRENT_USER_KEY, dataStr);
            if (remember) {
                localStorage.setItem(CURRENT_USER_KEY, dataStr);
                localStorage.setItem('vietjet_current_admin_user', dataStr);
            } else {
                localStorage.removeItem(CURRENT_USER_KEY);
                localStorage.removeItem('vietjet_current_admin_user');
            }
        } catch (e) {
            console.error('Lỗi lưu user vào storage:', e);
        }
    },

    logout() {
        try {
            sessionStorage.removeItem(CURRENT_USER_KEY);
            localStorage.removeItem(CURRENT_USER_KEY);
            localStorage.removeItem('vietjet_current_admin_user');
        } catch (e) {
            console.error('Lỗi khi đăng xuất:', e);
        }
    },

    async getUserByEmail(email) {
        await dbInstance.init();
        if (!email) return null;
        const input = email.trim().toLowerCase();
        const inputWithCom = input.endsWith('@gmail') ? input + '.com' : input;
        const inputWithoutCom = input.endsWith('@gmail.com') ? input.replace(/\.com$/, '') : input;

        const sql = `
            SELECT u.*, r.code AS role_code, r.name AS role_name
            FROM admin_users u
            JOIN admin_roles r ON u.role_id = r.id
            WHERE LOWER(u.email) = ? 
               OR LOWER(u.email) = ? 
               OR LOWER(u.email) = ?
        `;
        return dbInstance.queryOne(sql, [input, inputWithCom, inputWithoutCom]);
    },

    async resetPassword(email, newPassword) {
        await dbInstance.init();
        const user = await this.getUserByEmail(email);
        if (!user) {
            throw new Error('Không tìm thấy tài khoản quản trị nào với email này!');
        }
        if (!newPassword || newPassword.trim().length < 6) {
            throw new Error('Mật khẩu mới phải có tối thiểu 6 ký tự!');
        }
        dbInstance.execute('UPDATE admin_users SET password = ? WHERE id = ?', [newPassword.trim(), user.id]);
        return true;
    },

    hasPermission(permissionCode) {
        const user = this.getCurrentUser();
        if (!user) return false;
        if (user.role_code === 'super_admin') return true;

        let perms = [];
        try {
            perms = typeof user.permissions === 'string' ? JSON.parse(user.permissions) : (user.permissions || []);
        } catch (e) {
            perms = [];
        }

        return perms.includes(permissionCode);
    }
};
