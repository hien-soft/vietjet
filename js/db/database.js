/**
 * database.js - Wrapper SQLite WebAssembly qua sql.js
 * Hỗ trợ nạp trực tiếp từ file sqlite/vietjet.db và lưu bền vững vào LocalStorage
 * Tự động đồng bộ Schema Migration (Map Locations & RBAC Phân Quyền)
 */
import { SCHEMA_SQL } from './schema.js';
import { SEED_SQL } from './seed.js';

const DB_STORAGE_KEY = 'vietjet_sqlite_db_v1';

class VietjetDatabase {
    constructor() {
        this.db = null;
        this.SQL = null;
        this.initPromise = null;
    }

    async init() {
        if (this.db) return this.db;
        if (this.initPromise) return this.initPromise;

        this.initPromise = (async () => {
            // 1. Tải thư viện sql.js từ WebAssembly CDN
            if (typeof window.initSqlJs !== 'function') {
                await this.loadScript('https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.8.0/sql-wasm.js');
            }

            this.SQL = await window.initSqlJs({
                locateFile: file => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.8.0/${file}`
            });

            // 2. Kiểm tra dữ liệu đã lưu trong localStorage (để bảo toàn giỏ hàng, đơn hàng)
            const savedDb = localStorage.getItem(DB_STORAGE_KEY);
            if (savedDb) {
                try {
                    const binaryString = atob(savedDb);
                    const bytes = new Uint8Array(binaryString.length);
                    for (let i = 0; i < binaryString.length; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }
                    this.db = new this.SQL.Database(bytes);
                    this.migrate();
                    console.log('✅ Khôi phục SQLite Database từ LocalStorage thành công');
                    return this.db;
                } catch (err) {
                    console.warn('⚠️ Lỗi giải mã DB từ LocalStorage, thử tải từ file sqlite/vietjet.db:', err);
                }
            }

            // 3. Nếu chưa có trong LocalStorage, nạp trực tiếp từ file sqlite/vietjet.db
            try {
                const dbPath = this.getDbFilePath();
                const response = await fetch(dbPath);
                if (response.ok) {
                    const buffer = await response.arrayBuffer();
                    if (buffer.byteLength > 0) {
                        this.db = new this.SQL.Database(new Uint8Array(buffer));
                        this.migrate();
                        this.save();
                        console.log(`✅ Nạp trực tiếp thành công SQLite Database từ file: ${dbPath} (${buffer.byteLength} bytes)`);
                        return this.db;
                    }
                }
            } catch (err) {
                console.warn('⚠️ Không thể nạp qua fetch (có thể do xem qua file:///), chuyển sang nạp Schema & Seed Data dự phòng:', err);
            }

            // 4. Dự phòng nếu không fetch được file: Tạo mới trong RAM và chạy Schema + Seed
            this.db = new this.SQL.Database();
            this.db.run(SCHEMA_SQL);
            this.db.run(SEED_SQL);
            this.migrate();
            this.save();
            console.log('✅ Khởi tạo SQLite Database & nạp Seed Data mới thành công');
            return this.db;
        })();

        return this.initPromise;
    }

    migrate() {
        if (!this.db) return;
        try {
            // 1. Tạo các bảng mới nếu chưa tồn tại
            this.db.run(`
                CREATE TABLE IF NOT EXISTS map_locations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    category TEXT NOT NULL DEFAULT 'office',
                    address TEXT NOT NULL,
                    phone TEXT,
                    embed_url TEXT NOT NULL,
                    lat REAL,
                    lng REAL,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    display_order INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS admin_roles (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    code TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL,
                    description TEXT,
                    badge_color TEXT DEFAULT 'gradient-red',
                    permissions TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS admin_users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    email TEXT UNIQUE NOT NULL,
                    full_name TEXT NOT NULL,
                    password TEXT NOT NULL DEFAULT '123456',
                    role_id INTEGER NOT NULL,
                    avatar TEXT,
                    status TEXT NOT NULL DEFAULT 'ACTIVE',
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (role_id) REFERENCES admin_roles(id)
                );
            `);

            // 2. Thêm cột map_url vào bảng tours nếu chưa có
            try {
                this.db.run('ALTER TABLE tours ADD COLUMN map_url TEXT');
            } catch (e) {
                // Đã có cột map_url, bỏ qua lỗi duplicate column
            }

            // 3. Khởi tạo roles nếu rỗng
            const rolesCount = this.queryOne('SELECT COUNT(*) as cnt FROM admin_roles')?.cnt || 0;
            if (rolesCount === 0) {
                this.db.run(`
                    INSERT INTO admin_roles (id, code, name, description, badge_color, permissions) VALUES
                    (1, 'super_admin', 'Tổng Quản Trị Viên (Super Admin)', 'Toàn quyền điều hành toàn bộ hệ thống, quản lý tài khoản, phân quyền vai trò và sao lưu CSDL', 'gradient-red', '["dashboard_view","flights_view","flights_manage","tours_view","tours_manage","orders_view","orders_manage","maps_view","maps_manage","rbac_manage","backup_manage"]'),
                    (2, 'flight_manager', 'Quản Trị Chuyến Bay (Flight Admin)', 'Quản lý lịch trình chuyến bay, thêm mới, sửa đổi thông tin giờ bay, giá vé và số ghế', 'gradient-blue', '["dashboard_view","flights_view","flights_manage","orders_view"]'),
                    (3, 'tour_manager', 'Quản Trị Tour & Bản Đồ (Tour Admin)', 'Quản lý danh sách tour, lịch trình từng ngày và chỉnh sửa bản đồ Google Maps điểm đến', 'gradient-gold', '["dashboard_view","tours_view","tours_manage","maps_view","maps_manage"]'),
                    (4, 'order_manager', 'Quản Trị Đơn Hàng (Order Admin)', 'Theo dõi đơn đặt chỗ của khách, xác nhận thanh toán và đổi trạng thái đơn hàng', 'gradient-green', '["dashboard_view","orders_view","orders_manage"]'),
                    (5, 'support_staff', 'Nhân Viên Hỗ Trợ (Support Staff)', 'Tra cứu thông tin chuyến bay, tour du lịch, đơn đặt chỗ phục vụ tư vấn khách hàng (Chỉ xem)', 'gradient-purple', '["dashboard_view","flights_view","tours_view","orders_view","maps_view"]');
                `);
            }

            // 4. Khởi tạo admin_users nếu rỗng
            const usersCount = this.queryOne('SELECT COUNT(*) as cnt FROM admin_users')?.cnt || 0;
            if (usersCount === 0) {
                this.db.run(`
                    INSERT INTO admin_users (id, email, full_name, password, role_id, avatar, status) VALUES
                    (1, 'nvhai061993@gmail.com', 'Nguyễn Văn Hải (Super Admin)', '123456', 1, '👨‍💼', 'ACTIVE'),
                    (2, 'flight.admin@vietjet.com', 'Trần Thanh Thảo (Flight Manager)', '123456', 2, '✈️', 'ACTIVE'),
                    (3, 'tour.admin@vietjet.com', 'Lê Hoàng Long (Tour Manager)', '123456', 3, '🏖️', 'ACTIVE'),
                    (4, 'order.admin@vietjet.com', 'Phạm Quỳnh Nga (Order Manager)', '123456', 4, '📋', 'ACTIVE'),
                    (5, 'support@vietjet.com', 'Hoàng Minh Tú (Customer Support)', '123456', 5, '🎧', 'ACTIVE');
                `);
            }

            // 5. Khởi tạo map_locations nếu rỗng
            const mapsCount = this.queryOne('SELECT COUNT(*) as cnt FROM map_locations')?.cnt || 0;
            if (mapsCount === 0) {
                this.db.run(`
                    INSERT INTO map_locations (id, title, category, address, phone, embed_url, is_active, display_order) VALUES
                    (1, 'Trụ Sở Chính Vietjet TP.HCM', 'office', 'Tòa nhà Vietjet Plaza, 60A Trường Sơn, P. 2, Q. Tân Bình, TP.HCM', '1900 1886', 'https://maps.google.com/maps?q=Vietjet+Air+Plaza+Ho+Chi+Minh&t=&z=15&ie=UTF8&iwloc=&output=embed', 1, 1),
                    (2, 'Phòng Vé Sân Bay Quốc Tế Tân Sơn Nhất', 'airport', 'Ga Quốc Nội & Quốc Tế Sân bay Tân Sơn Nhất, Q. Tân Bình, TP.HCM', '028 3547 1866', 'https://maps.google.com/maps?q=Tan+Son+Nhat+International+Airport&t=&z=15&ie=UTF8&iwloc=&output=embed', 1, 2),
                    (3, 'Phòng Vé Trung Tâm Hà Nội', 'office', '32 Trần Hưng Đạo, P. Phan Chu Trinh, Q. Hoàn Kiếm, Hà Nội', '024 3936 8866', 'https://maps.google.com/maps?q=32+Tran+Hung+Dao+Hoan+Kiem+Ha+Noi&t=&z=15&ie=UTF8&iwloc=&output=embed', 1, 3),
                    (4, 'Phòng Vé Sân Bay Quốc Tế Nội Bài', 'airport', 'Tầng 2, Nhà ga T1, Sân bay Quốc tế Nội Bài, Sóc Sơn, Hà Nội', '024 3584 4866', 'https://maps.google.com/maps?q=Noi+Bai+International+Airport&t=&z=14&ie=UTF8&iwloc=&output=embed', 1, 4),
                    (5, 'Chi Nhánh & Phòng Vé Đà Nẵng', 'office', '157 Nguyễn Văn Linh, P. Nam Dương, Q. Hải Châu, TP. Đà Nẵng', '0236 382 6866', 'https://maps.google.com/maps?q=157+Nguyen+Van+Linh+Da+Nang&t=&z=15&ie=UTF8&iwloc=&output=embed', 1, 5),
                    (6, 'Điểm Đến Tour: Cầu Vàng Bà Nà Hills', 'destination', 'Khu du lịch Sun World Ba Na Hills, Hòa Ninh, Hòa Vang, Đà Nẵng', '1900 1886', 'https://maps.google.com/maps?q=Golden+Bridge+Ba+Na+Hills+Da+Nang&t=&z=14&ie=UTF8&iwloc=&output=embed', 1, 6),
                    (7, 'Điểm Đến Tour: Grand World Phú Quốc', 'destination', 'Khu Bãi Dài, Gành Dầu, TP. Phú Quốc, Kiên Giang', '1900 1886', 'https://maps.google.com/maps?q=Grand+World+Phu+Quoc&t=&z=14&ie=UTF8&iwloc=&output=embed', 1, 7),
                    (8, 'Điểm Đến Tour: VinWonders Nha Trang', 'destination', 'Đảo Hòn Tre, P. Vĩnh Nguyên, TP. Nha Trang, Khánh Hòa', '1900 1886', 'https://maps.google.com/maps?q=VinWonders+Nha+Trang&t=&z=14&ie=UTF8&iwloc=&output=embed', 1, 8);
                `);
            }

            // 6. Cập nhật map_url cho các tour chưa có
            const tourMapDefaults = [
                { id: 1, url: 'https://maps.google.com/maps?q=Golden+Bridge+Ba+Na+Hills+Da+Nang&t=&z=14&ie=UTF8&iwloc=&output=embed' },
                { id: 2, url: 'https://maps.google.com/maps?q=Grand+World+Phu+Quoc&t=&z=14&ie=UTF8&iwloc=&output=embed' },
                { id: 3, url: 'https://maps.google.com/maps?q=VinWonders+Nha+Trang&t=&z=14&ie=UTF8&iwloc=&output=embed' },
                { id: 4, url: 'https://maps.google.com/maps?q=Wat+Arun+Bangkok&t=&z=14&ie=UTF8&iwloc=&output=embed' },
                { id: 5, url: 'https://maps.google.com/maps?q=Gardens+by+the+Bay+Singapore&t=&z=14&ie=UTF8&iwloc=&output=embed' },
                { id: 6, url: 'https://maps.google.com/maps?q=Ha+Long+Bay+Quang+Ninh&t=&z=13&ie=UTF8&iwloc=&output=embed' },
                { id: 7, url: 'https://maps.google.com/maps?q=Lempuyang+Temple+Bali&t=&z=13&ie=UTF8&iwloc=&output=embed' },
                { id: 8, url: 'https://maps.google.com/maps?q=Mount+Fuji+Japan&t=&z=12&ie=UTF8&iwloc=&output=embed' }
            ];

            for (const item of tourMapDefaults) {
                this.db.run('UPDATE tours SET map_url = ? WHERE id = ? AND (map_url IS NULL OR map_url = "")', [item.url, item.id]);
            }

            // 7. Cập nhật logo hãng hàng không sang SVG nội bộ siêu nhẹ & nét
            try {
                this.db.run(`UPDATE airlines SET logo_url = 'images/airlines/vietjet.svg' WHERE code = 'VJ' AND (logo_url LIKE '%wikimedia%' OR logo_url IS NULL)`);
                this.db.run(`UPDATE airlines SET logo_url = 'images/airlines/vietnam-airlines.svg' WHERE code = 'VN' AND (logo_url LIKE '%wikimedia%' OR logo_url IS NULL)`);
                this.db.run(`UPDATE airlines SET logo_url = 'images/airlines/singapore-airlines.svg' WHERE code = 'SQ' AND (logo_url LIKE '%wikimedia%' OR logo_url IS NULL)`);
                this.db.run(`UPDATE airlines SET logo_url = 'images/airlines/bamboo-airways.svg' WHERE code = 'QH' AND (logo_url LIKE '%wikimedia%' OR logo_url IS NULL)`);
                this.db.run(`UPDATE airlines SET logo_url = 'images/airlines/qatar-airways.svg' WHERE code = 'QR' AND (logo_url LIKE '%wikimedia%' OR logo_url IS NULL)`);
            } catch (e) {
                console.warn('Lỗi migrate logo hãng bay:', e);
            }

            // 8. Cập nhật ảnh tour mẫu sang ảnh chất lượng cao & nhẹ nội bộ
            try {
                const tourThumbnails = [
                    { id: 1, thumb: 'images/tours/tour-danang.jpg' },
                    { id: 2, thumb: 'images/tours/tour-phuquoc.jpg' },
                    { id: 3, thumb: 'images/tours/tour-nhatrang.jpg' },
                    { id: 4, thumb: 'images/tours/tour-bangkok.jpg' },
                    { id: 5, thumb: 'images/tours/tour-singapore.jpg' },
                    { id: 6, thumb: 'images/tours/tour-halong.jpg' },
                    { id: 7, thumb: 'images/tours/tour-bali.jpg' },
                    { id: 8, thumb: 'images/tours/tour-tokyo.jpg' }
                ];
                for (const t of tourThumbnails) {
                    this.db.run('UPDATE tours SET thumbnail_url = ? WHERE id = ? AND (thumbnail_url LIKE "%unsplash%" OR thumbnail_url IS NULL)', [t.thumb, t.id]);
                }
            } catch (e) {
                console.warn('Lỗi migrate thumbnail tour:', e);
            }

            this.save();
            console.log('✅ CSDL đã tự động đồng bộ Migration (Map Locations & RBAC Roles) thành công');
        } catch (err) {
            console.error('Lỗi khi thực thi migrate database:', err);
        }
    }

    getDbFilePath() {
        const currentPath = window.location.pathname;
        if (currentPath.includes('/pages/')) {
            return '../../sqlite/vietjet.db';
        }
        return 'sqlite/vietjet.db';
    }

    loadScript(src) {
        return new Promise((resolve, reject) => {
            const existingScript = document.querySelector(`script[src="${src}"]`);
            if (existingScript) {
                resolve();
                return;
            }
            const script = document.createElement('script');
            script.src = src;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error(`Không thể tải script ${src}`));
            document.head.appendChild(script);
        });
    }

    save() {
        if (!this.db) return;
        try {
            const data = this.db.export();
            let binary = '';
            const chunkSize = 8192;
            for (let i = 0; i < data.length; i += chunkSize) {
                binary += String.fromCharCode.apply(null, data.subarray(i, i + chunkSize));
            }
            localStorage.setItem(DB_STORAGE_KEY, btoa(binary));
        } catch (e) {
            console.error('Không thể lưu Database vào LocalStorage:', e);
        }
    }

    query(sql, params = []) {
        if (!this.db) throw new Error('Database chưa được khởi tạo!');
        const stmt = this.db.prepare(sql);
        stmt.bind(params);
        const results = [];
        while (stmt.step()) {
            results.push(stmt.getAsObject());
        }
        stmt.free();
        return results;
    }

    queryOne(sql, params = []) {
        const results = this.query(sql, params);
        return results.length > 0 ? results[0] : null;
    }

    execute(sql, params = []) {
        if (!this.db) throw new Error('Database chưa được khởi tạo!');
        this.db.run(sql, params);
        this.save();
        return true;
    }

    resetDatabase() {
        localStorage.removeItem(DB_STORAGE_KEY);
        this.db = null;
        this.initPromise = null;
        return this.init();
    }

    exportDatabaseFile(filename = 'vietjet.db') {
        if (!this.db) throw new Error('Database chưa được khởi tạo!');
        const data = this.db.export();
        const blob = new Blob([data], { type: 'application/x-sqlite3' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    importDatabaseFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                try {
                    const bytes = new Uint8Array(reader.result);
                    this.db = new this.SQL.Database(bytes);
                    this.migrate();
                    this.save();
                    resolve(true);
                } catch (e) {
                    reject(e);
                }
            };
            reader.onerror = reject;
            reader.readAsArrayBuffer(file);
        });
    }
}

export const dbInstance = new VietjetDatabase();
