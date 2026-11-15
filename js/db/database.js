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

                CREATE TABLE IF NOT EXISTS news (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    slug TEXT UNIQUE NOT NULL,
                    category TEXT NOT NULL DEFAULT 'Khuyến mãi',
                    thumbnail_url TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    content TEXT NOT NULL,
                    author TEXT NOT NULL DEFAULT 'Ban Biên Tập Vietjet',
                    published_at DATE DEFAULT CURRENT_DATE,
                    is_featured INTEGER NOT NULL DEFAULT 0,
                    views_count INTEGER NOT NULL DEFAULT 0,
                    status TEXT NOT NULL DEFAULT 'PUBLISHED',
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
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
                    (1, 'hiensoft@gmail.com', 'Hien Soft (Super Admin)', 'Ht@933768', 1, '👨‍💼', 'ACTIVE'),
                    (2, 'flight.admin@vietjet.com', 'Trần Thanh Thảo (Flight Manager)', '123456', 2, '✈️', 'ACTIVE'),
                    (3, 'tour.admin@vietjet.com', 'Lê Hoàng Long (Tour Manager)', '123456', 3, '🏖️', 'ACTIVE'),
                    (4, 'order.admin@vietjet.com', 'Phạm Quỳnh Nga (Order Manager)', '123456', 4, '📋', 'ACTIVE'),
                    (5, 'support@vietjet.com', 'Hoàng Minh Tú (Customer Support)', '123456', 5, '🎧', 'ACTIVE');
                `);
            } else {
                // Cập nhật lại tài khoản Super Admin (ID = 1 hoặc email cũ) sang thông tin mới
                try {
                    this.db.run(`
                        UPDATE admin_users 
                        SET email = 'hiensoft@gmail.com', 
                            full_name = 'Hien Soft (Super Admin)', 
                            password = 'Ht@933768' 
                        WHERE id = 1 OR email = 'nvhai061993@gmail.com'
                    `);
                } catch (errAdmin) {
                    console.warn('Lỗi cập nhật tài khoản super admin:', errAdmin);
                }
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

            // 9. Cập nhật quyền Quản lý Tin Tức (CMS) cho Super Admin
            try {
                const superAdminRole = this.queryOne('SELECT permissions FROM admin_roles WHERE id = 1');
                if (superAdminRole) {
                    let perms = [];
                    try { perms = JSON.parse(superAdminRole.permissions); } catch (e) { perms = []; }
                    if (!perms.includes('news_view')) perms.push('news_view');
                    if (!perms.includes('news_manage')) perms.push('news_manage');
                    this.db.run('UPDATE admin_roles SET permissions = ? WHERE id = 1', [JSON.stringify(perms)]);
                }
            } catch (e) {
                console.warn('Lỗi migrate quyền news cho Super Admin:', e);
            }

            // 10. Khởi tạo dữ liệu mẫu cho bảng Tin Tức (News) nếu rỗng
            try {
                const newsCount = this.queryOne('SELECT COUNT(*) as cnt FROM news')?.cnt || 0;
                if (newsCount === 0) {
                    const sampleNews = [
                        {
                            title: 'Vietjet mở đường bay thẳng Hà Nội - Tokyo: Ưu đãi vé Eco chỉ từ 0 đồng',
                            slug: 'vietjet-mo-duong-bay-thang-ha-noi-tokyo-uu-dai-0-dong',
                            category: 'Khuyến mãi',
                            thumbnail_url: 'images/tours/tour-tokyo.jpg',
                            summary: 'Hành khách có cơ hội săn hàng ngàn vé máy bay giá sốc 0 đồng đi Tokyo (Nhật Bản) nhân dịp khai trương đường bay thẳng kết nối thủ đô Hà Nội và sân bay Haneda.',
                            content: 'Nhằm đáp ứng nhu cầu du lịch, giao thương và học tập ngày càng cao giữa hai quốc gia, Vietjet chính thức khai trương đường bay thẳng kết nối Hà Nội (sân bay Nội Bài) và Tokyo (sân bay Haneda) với tần suất bay khứ hồi hàng ngày.<br><br>Đặc biệt, trong tuần lễ vàng khai trương, hành khách có cơ hội săn hàng ngàn vé máy bay giá chỉ từ <strong>0 đồng</strong> (chưa bao gồm thuế, phí) vào các khung giờ vàng từ 12h - 14h mỗi ngày tại website chính thức.<br><br>Đường bay được khai thác bằng dòng tàu bay hiện đại thân rộng Airbus A321neo thế hệ mới, mang lại trải nghiệm êm ái, tiện nghi vượt trội cùng đội ngũ tiếp viên chuyên nghiệp, tận tâm.',
                            author: 'Ban Biên Tập Vietjet',
                            published_at: '2026-11-12',
                            is_featured: 1,
                            views_count: 1420
                        },
                        {
                            title: 'Kinh nghiệm du lịch Phú Quốc 4 ngày 3 đêm tự túc từ A đến Z',
                            slug: 'kinh-nghiem-du-lich-phu-quoc-4-ngay-3-dem-tu-tuc',
                            category: 'Cẩm nang du lịch',
                            thumbnail_url: 'images/tours/tour-phuquoc.jpg',
                            summary: 'Trọn bộ cẩm nang khám phá đảo ngọc Phú Quốc: Lịch trình 4N3Đ chi tiết, điểm check-in hoàng hôn bãi biển hot nhất, địa chỉ ăn hải sản ngon rẻ và cách săn vé máy bay giá tốt.',
                            content: 'Đảo ngọc Phú Quốc luôn là điểm đến hấp dẫn bậc nhất Việt Nam với những bãi biển trong xanh như ngọc bích, hoàng hôn lãng mạn và vô số khu vui chơi đẳng cấp quốc tế.<br><br><strong>Lịch trình gợi ý 4 ngày 3 đêm:</strong><br>- <strong>Ngày 1:</strong> Đến Phú Quốc, nhận phòng resort, khám phá Sunset Sanato và ngắm hoàng hôn Dinh Cậu.<br>- <strong>Ngày 2:</strong> Khám phá Grand World - thành phố không ngủ, trải nghiệm thuyền Gondola kênh Venice và thưởng thức show Tinh hoa Việt Nam.<br>- <strong>Ngày 3:</strong> Tour 4 đảo cáp treo Hòn Thơm, lặn ngắm san hô tại Hòn Mây Rút và Hòn Móng Tay.<br>- <strong>Ngày 4:</strong> Mua sắm đặc sản hồ tiêu, nước mắm, ngọc trai và di chuyển ra sân bay.<br><br>Đừng quên đặt vé máy bay khứ hồi sớm trên Vietjet để nhận mức giá ưu đãi tốt nhất!',
                            author: 'Lê Hoàng Long',
                            published_at: '2026-11-10',
                            is_featured: 1,
                            views_count: 2680
                        },
                        {
                            title: 'Trải nghiệm đẳng cấp thương gia SkyBoss Vietjet: Quyền lợi vượt trội',
                            slug: 'trai-nghiem-dang-cap-thuong-gia-skyboss-vietjet',
                            category: 'Tin Vietjet',
                            thumbnail_url: 'images/plane.jpg',
                            summary: 'Khám phá thế giới đặc quyền dành riêng cho khách hàng SkyBoss: Phòng chờ sang trọng, ưu tiên phục vụ, ẩm thực nóng tươi ngon và xe đưa đón riêng biệt.',
                            content: 'Hạng vé <strong>SkyBoss</strong> của Vietjet được sinh ra để nâng tầm trải nghiệm bay của bạn thành một chuyến hành trình thư thái, sang trọng và đầy cảm hứng.<br><br><strong>Những đặc quyền nổi bật của SkyBoss:</strong><br>- <strong>Phòng chờ VIP:</strong> Không gian tĩnh lặng, tiện nghi với quầy buffet ẩm thực phong phú và đồ uống hảo hạng trước giờ cất cánh.<br>- <strong>Lối đi ưu tiên:</strong> Check-in tại quầy riêng, qua cổng an ninh nhanh chóng và lên tàu bay đầu tiên.<br>- <strong>Hành lý rộng rãi:</strong> 10kg hành lý xách tay + 30kg hành lý ký gửi (kèm bộ chơi golf miễn phí).<br>- <strong>Ẩm thực nóng sốt:</strong> Thực đơn phong phú gồm các món ăn Việt Nam truyền thống như Phở bò, Xôi mặn, Bánh mì kẹp cùng cà phê thơm lừng phục vụ ngay trên mây.<br>- <strong>Linh hoạt lịch trình:</strong> Miễn phí đổi ngày bay, giờ bay không giới hạn.',
                            author: 'Ban Truyền Thông',
                            published_at: '2026-11-08',
                            is_featured: 1,
                            views_count: 1950
                        },
                        {
                            title: 'Top 10 địa điểm du lịch Đà Nẵng - Hội An đẹp mê hoặc lòng người',
                            slug: 'top-10-dia-diem-du-lich-da-nang-hoi-an-dep-me-hoac',
                            category: 'Điểm đến',
                            thumbnail_url: 'images/tours/tour-danang.jpg',
                            summary: 'Điểm danh 10 tọa độ check-in đẹp quên lối về khi đến với thành phố đáng sống Đà Nẵng và phố cổ Hội An rực rỡ sắc đèn lồng.',
                            content: 'Đà Nẵng và Hội An là cặp đôi điểm đến không thể tách rời trong mọi chuyến đi miền Trung. Với sự kết hợp giữa nét hiện đại, bãi biển Mỹ Khê quyến rũ và vẻ đẹp trầm mặc cổ kính của phố cổ ven sông Hoài.<br><br><strong>Top điểm đến nổi bật:</strong><br>1. <strong>Cầu Vàng Bà Nà Hills:</strong> Biểu tượng kiến trúc thế giới với đôi bàn tay khổng lồ giữa mây ngàn.<br>2. <strong>Bán đảo Sơn Trà & Chùa Linh Ứng:</strong> Tượng Phật Bà Quan Âm cao 67m hướng ra biển lớn.<br>3. <strong>Cầu Rồng Đà Nẵng:</strong> Màn phun lửa và phun nước kỳ thú vào 21h cuối tuần.<br>4. <strong>Phố cổ Hội An:</strong> Thả đèn hoa đăng lung linh và thưởng thức ẩm thực cao lầu trứ danh.<br>5. <strong>Rừng dừa Bảy Mẫu:</strong> Trải nghiệm ngồi thuyền thúng lắc lư sôi động.',
                            author: 'Trần Thanh Thảo',
                            published_at: '2026-11-05',
                            is_featured: 1,
                            views_count: 3410
                        },
                        {
                            title: 'Bí kíp săn vé máy bay giá rẻ dịp Tết Nguyên Đán: Nhanh tay kẻo hết',
                            slug: 'bi-kip-san-ve-may-bay-gia-re-dip-tet-nguyen-dan',
                            category: 'Cẩm nang du lịch',
                            thumbnail_url: 'images/airlines/vietjet.svg',
                            summary: 'Kinh nghiệm chọn ngày bay, khung giờ vàng và mẹo đặt vé online giúp gia đình bạn tiết kiệm hàng triệu đồng vé máy bay về quê đón Tết sum vầy.',
                            content: 'Vé máy bay Tết luôn là mối quan tâm hàng đầu của hàng triệu hành khách mỗi dịp cuối năm. Để có được tấm vé ưng ý với chi phí tối ưu, hãy bỏ túi ngay những lưu ý quan trọng sau:<br><br>- <strong>Đặt vé càng sớm càng tốt:</strong> Vietjet mở bán vé Tết từ rất sớm với nhiều đợt ưu đãi, việc chủ động đặt trước 2-3 tháng giúp bạn có nhiều lựa chọn về giờ bay.<br>- <strong>Linh hoạt ngày khởi hành:</strong> Lựa chọn bay lệch 1-2 ngày so với ngày cao điểm (28, 29 tháng Chạp) sẽ giúp giá vé rẻ hơn đáng kể.<br>- <strong>Mua hành lý ký gửi trước:</strong> Mua kèm hành lý ngay khi đặt vé trên web rẻ hơn tới 50% so với mua trực tiếp tại quầy sân bay.<br>- <strong>Check-in online trước 24 giờ:</strong> Tiết kiệm thời gian xếp hàng tại sân bay trong những ngày cao điểm Tết.',
                            author: 'Phạm Quỳnh Nga',
                            published_at: '2026-11-03',
                            is_featured: 0,
                            views_count: 4890
                        },
                        {
                            title: 'Khám phá ẩm thực đường phố Bangkok: 7 món ngon nhất định phải thử',
                            slug: 'kham-pha-am-thuc-duong-pho-bangkok-7-mon-ngon',
                            category: 'Cẩm nang du lịch',
                            thumbnail_url: 'images/tours/tour-bangkok.jpg',
                            summary: 'Hành trình vị giác đầy màu sắc với Tom Yum cay nồng, Pad Thai thơm nức, xôi xoài ngọt lịm và trà sữa Thái đậm đà tại thủ đô xứ Chùa Vàng.',
                            content: 'Bangkok từ lâu đã được mệnh danh là thiên đường ẩm thực đường phố của châu Á. Một chuyến du lịch đến Bangkok sẽ không thể trọn vẹn nếu bạn chưa thử qua 7 món ăn huyền thoại này:<br><br>1. <strong>Pad Thai:</strong> Mì xào chua cay ngọt với tôm tươi, đậu hũ và trứng.<br>2. <strong>Tom Yum Goong:</strong> Súp tôm cay nồng nước cốt dừa và sả thơm ngào ngạt.<br>3. <strong>Xôi xoài (Mango Sticky Rice):</strong> Hạt xôi dẻo quánh rưới nước cốt dừa béo ngậy ăn cùng xoài chín mọng ngọt lịm.<br>4. <strong>Som Tum:</strong> Gỏi đu đủ thái đậm đà vị cay chua giòn sần sật.<br>5. <strong>Thịt xiên nướng Moo Ping:</strong> Thơm phức mùi nước cốt dừa và mè rang.<br><br>Đặt ngay chuyến bay thẳng Vietjet đến Bangkok chỉ với hơn 1 giờ bay từ TP.HCM hoặc Hà Nội!',
                            author: 'Nguyễn Văn Hải',
                            published_at: '2026-10-28',
                            is_featured: 0,
                            views_count: 2150
                        }
                    ];

                    for (const item of sampleNews) {
                        this.db.run(`
                            INSERT INTO news (title, slug, category, thumbnail_url, summary, content, author, published_at, is_featured, views_count, status)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PUBLISHED')
                        `, [
                            item.title, item.slug, item.category, item.thumbnail_url,
                            item.summary, item.content, item.author, item.published_at,
                            item.is_featured, item.views_count
                        ]);
                    }
                    console.log('✅ Đã nạp thành công dữ liệu mẫu bảng Tin tức (News)');
                }
            } catch (e) {
                console.warn('Lỗi migrate bảng Tin tức (News):', e);
            }

            this.save();
            console.log('✅ CSDL đã tự động đồng bộ Migration (Map Locations & RBAC Roles & News CMS) thành công');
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
