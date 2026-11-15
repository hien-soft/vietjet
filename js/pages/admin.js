/**
 * admin.js - Logic điều khiển trang Quản Trị Viên (Admin Portal)
 * Gradient Edition + Google Maps + RBAC Phân Quyền
 */
import { adminService } from '../services/adminService.js';
import { flightService } from '../services/flightService.js';
import { newsService } from '../services/newsService.js';
import { dbInstance } from '../db/database.js';
import { showToast } from '../components/notification.js';
import { initChatbotWidget } from '../components/chatbotWidget.js';

let currentTab = 'dashboard';
let currentMapFilter = 'all';
let currentRbacSubTab = 'users';
let cachedAirlines = [];
let cachedAirports = [];

document.addEventListener('DOMContentLoaded', async () => {
    await dbInstance.init();
    cachedAirlines = await flightService.getAirlines();
    cachedAirports = await flightService.getAirports();

    initAuth();
    updateAuthUI();
    initNavigation();
    initModals();
    initMapTab();
    initNewsTab();
    initRbacTab();
    initBackupTab();
    initChatbotWidget();

    const currentUser = adminService.getCurrentUser();
    if (!currentUser) {
        openAuthModal(true);
    } else {
        await switchTab('dashboard');
    }

    // Tự động mở modal Đăng Nhập nếu URL có tham số ?action=login
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('action') === 'login') {
        openAuthModal(false);
    }
});

// ==========================================
// 1. QUẢN LÝ PHÂN QUYỀN & GIAO DIỆN HIỆN TẠI
// ==========================================
function updateAuthUI() {
    const user = adminService.getCurrentUser();
    
    // Cập nhật Topbar
    const avatarEl = document.getElementById('current-user-avatar');
    const nameEl = document.getElementById('current-user-name');
    const badgeEl = document.getElementById('current-user-role-badge');
    const btnTopbarLogout = document.getElementById('btn-topbar-logout');
    const btnTopbarLogin = document.getElementById('btn-topbar-login');
    const btnSidebarLogout = document.getElementById('btn-sidebar-logout');

    if (user) {
        if (avatarEl) avatarEl.textContent = user.avatar || '👨‍💼';
        if (nameEl) nameEl.textContent = user.full_name;
        if (badgeEl) {
            badgeEl.textContent = user.role_name || user.role_code;
            badgeEl.className = 'role-badge';
            if (user.role_code === 'super_admin') badgeEl.classList.add('gradient-red');
            else if (user.role_code === 'flight_manager') badgeEl.classList.add('gradient-blue');
            else if (user.role_code === 'tour_manager') badgeEl.classList.add('gradient-gold');
            else if (user.role_code === 'order_manager') badgeEl.classList.add('gradient-green');
            else badgeEl.classList.add('gradient-purple');
        }
        if (btnTopbarLogout) btnTopbarLogout.style.display = 'inline-flex';
        if (btnTopbarLogin) btnTopbarLogin.style.display = 'none';
        if (btnSidebarLogout) btnSidebarLogout.style.display = 'flex';
    } else {
        if (avatarEl) avatarEl.textContent = '🔒';
        if (nameEl) nameEl.textContent = 'Chưa Đăng Nhập';
        if (badgeEl) {
            badgeEl.textContent = 'Khách';
            badgeEl.className = 'role-badge';
            badgeEl.style.background = '#64748b';
            badgeEl.style.color = '#fff';
        }
        if (btnTopbarLogout) btnTopbarLogout.style.display = 'none';
        if (btnTopbarLogin) btnTopbarLogin.style.display = 'inline-flex';
        if (btnSidebarLogout) btnSidebarLogout.style.display = 'none';
    }

    // Ẩn/Hiện các tab trong Sidebar dựa trên phân quyền
    const navItems = document.querySelectorAll('.admin-nav-item[data-perm]');
    navItems.forEach(item => {
        const perm = item.dataset.perm;
        if (perm && (!user || !adminService.hasPermission(perm))) {
            item.classList.add('d-none');
        } else {
            item.classList.remove('d-none');
        }
    });

    // Ẩn/Hiện các nút hành động thêm mới theo quyền
    const btnAddFlight = document.getElementById('btn-add-flight');
    if (btnAddFlight) {
        if (!user || !adminService.hasPermission('flights_manage')) btnAddFlight.classList.add('d-none');
        else btnAddFlight.classList.remove('d-none');
    }

    const btnAddTour = document.getElementById('btn-add-tour');
    if (btnAddTour) {
        if (!user || !adminService.hasPermission('tours_manage')) btnAddTour.classList.add('d-none');
        else btnAddTour.classList.remove('d-none');
    }

    const btnAddMap = document.getElementById('btn-add-map');
    if (btnAddMap) {
        if (!user || !adminService.hasPermission('maps_manage')) btnAddMap.classList.add('d-none');
        else btnAddMap.classList.remove('d-none');
    }
}

// ==========================================
// 2. CHUYỂN ĐỔI TAB QUẢN TRỊ
// ==========================================
function initNavigation() {
    const navItems = document.querySelectorAll('.admin-nav-item[data-tab]');
    navItems.forEach(item => {
        item.addEventListener('click', async () => {
            const tabName = item.dataset.tab;
            const perm = item.dataset.perm;

            const currentUser = adminService.getCurrentUser();
            if (!currentUser) {
                openAuthModal(true);
                return;
            }

            if (perm && !adminService.hasPermission(perm)) {
                showToast('Bạn không có quyền truy cập chức năng này!', 'warning');
                return;
            }

            if (tabName) {
                navItems.forEach(i => i.classList.remove('active'));
                item.classList.add('active');
                await switchTab(tabName);
            }
        });
    });

    // Quick export DB button trên topbar
    const quickExportBtn = document.getElementById('btn-quick-export');
    if (quickExportBtn) {
        quickExportBtn.addEventListener('click', () => {
            if (!adminService.hasPermission('backup_manage')) {
                showToast('Bạn không có quyền tải file CSDL!', 'warning');
                return;
            }
            dbInstance.exportDatabaseFile('vietjet.db');
            showToast('Đã xuất file vietjet.db thành công!', 'success');
        });
    }
}

async function switchTab(tabName) {
    const currentUser = adminService.getCurrentUser();
    if (!currentUser) {
        openAuthModal(true);
        return;
    }

    currentTab = tabName;
    const views = document.querySelectorAll('.admin-view');
    views.forEach(v => v.classList.add('d-none'));

    const activeView = document.getElementById(`view-${tabName}`);
    if (activeView) activeView.classList.remove('d-none');

    const titleEl = document.getElementById('admin-page-title');

    switch (tabName) {
        case 'dashboard':
            if (titleEl) titleEl.textContent = 'Bảng Điều Khiển Tổng Quan';
            await loadDashboard();
            break;
        case 'flights':
            if (titleEl) titleEl.textContent = 'Quản Lý Chuyến Bay';
            await loadFlights();
            break;
        case 'tours':
            if (titleEl) titleEl.textContent = 'Quản Lý Tour Du Lịch';
            await loadTours();
            break;
        case 'orders':
            if (titleEl) titleEl.textContent = 'Quản Lý Đơn Đặt Chỗ';
            await loadOrders();
            break;
        case 'maps':
            if (titleEl) titleEl.textContent = 'Quản Lý Bản Đồ Google Map';
            await loadMaps();
            break;
        case 'news':
            if (titleEl) titleEl.textContent = 'Quản Lý Nội Dung Tin Tức & Cẩm Nang (CMS)';
            await loadNews();
            break;
        case 'rbac':
            if (titleEl) titleEl.textContent = 'Quản Lý Vai Trò & Phân Quyền (RBAC)';
            await loadRbac();
            break;
        case 'backup':
            if (titleEl) titleEl.textContent = 'Sao Lưu & Khôi Phục CSDL';
            break;
    }
}

// ==========================================
// 3. DASHBOARD
// ==========================================
async function loadDashboard() {
    try {
        const stats = await adminService.getDashboardStats();
        const flEl = document.getElementById('stat-flights');
        const trEl = document.getElementById('stat-tours');
        const odEl = document.getElementById('stat-orders');
        const mpEl = document.getElementById('stat-maps');
        const nwEl = document.getElementById('stat-news');
        const rvEl = document.getElementById('stat-revenue');

        if (flEl) flEl.textContent = stats.flightCount;
        if (trEl) trEl.textContent = stats.tourCount;
        if (odEl) odEl.textContent = stats.orderCount;
        if (mpEl) mpEl.textContent = stats.mapCount;
        if (nwEl) nwEl.textContent = stats.newsCount || 0;
        if (rvEl) rvEl.textContent = `${stats.revenue.toLocaleString('vi-VN')} đ`;

        // Nạp các đơn hàng mới nhất
        const orders = await adminService.getAllOrders();
        const recentTbody = document.getElementById('recent-orders-tbody');
        if (recentTbody) {
            if (orders.length === 0) {
                recentTbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding: 24px;">Chưa có đơn hàng nào được tạo.</td></tr>`;
                return;
            }

            recentTbody.innerHTML = orders.slice(0, 5).map(o => `
                <tr>
                    <td><strong>${o.booking_code}</strong></td>
                    <td>${o.customer_name}</td>
                    <td>${o.customer_phone}</td>
                    <td class="font-bold text-gradient-red">${o.total_amount.toLocaleString('vi-VN')} đ</td>
                    <td><span class="badge-status ${o.status.toLowerCase()}">${o.status}</span></td>
                    <td style="font-size: 13px; color: #64748b;">${o.created_at || 'Mới đây'}</td>
                </tr>
            `).join('');
        }
    } catch (e) {
        console.error('Lỗi load dashboard:', e);
    }
}

// ==========================================
// 4. QUẢN LÝ CHUYẾN BAY (FLIGHTS)
// ==========================================
async function loadFlights() {
    try {
        const flights = await adminService.getAllFlights();
        const badge = document.getElementById('flights-count-badge');
        if (badge) badge.textContent = `${flights.length} chuyến bay`;

        const tbody = document.getElementById('flights-table-tbody');
        if (!tbody) return;

        if (flights.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding: 24px;">Chưa có chuyến bay nào trong hệ thống.</td></tr>`;
            return;
        }

        const canManage = adminService.hasPermission('flights_manage');

        tbody.innerHTML = flights.map(f => `
            <tr>
                <td><strong>${f.flight_number}</strong></td>
                <td>${f.airline_name}</td>
                <td><strong>${f.dep_city} (${f.departure_airport})</strong> → <strong>${f.arr_city} (${f.arrival_airport})</strong></td>
                <td>${f.departure_time} - ${f.arrival_time} <span style="font-size: 12px; color: #64748b;">(${f.duration})</span></td>
                <td><span class="badge badge-dark" style="font-size: 11px;">${f.aircraft_type}</span></td>
                <td>
                    <div style="font-size: 13px;">Eco: <strong class="text-primary">${f.price_economy.toLocaleString('vi-VN')} đ</strong></div>
                    <div style="font-size: 12px; color: #d97706;">SkyBoss: <strong>${f.price_business.toLocaleString('vi-VN')} đ</strong></div>
                </td>
                <td>${f.is_direct ? '<span style="color: #10b981; font-weight: 700;">✔ Thẳng</span>' : '<span style="color: #64748b;">Quá cảnh</span>'}</td>
                <td>
                    ${canManage ? `
                        <div class="flex gap-1">
                            <button class="btn-icon edit btn-edit-flight" data-id="${f.id}" title="Chỉnh sửa chuyến bay">✏️</button>
                            <button class="btn-icon delete btn-delete-flight" data-id="${f.id}" title="Xóa chuyến bay">🗑️</button>
                        </div>
                    ` : '<span style="font-size: 11px; color: #94a3b8;">Chỉ xem</span>'}
                </td>
            </tr>
        `).join('');

        if (canManage) {
            document.querySelectorAll('.btn-edit-flight').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = parseInt(btn.dataset.id, 10);
                    const flight = flights.find(item => item.id === id);
                    if (flight) openFlightModal(flight);
                });
            });

            document.querySelectorAll('.btn-delete-flight').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = parseInt(btn.dataset.id, 10);
                    if (confirm('Bạn có chắc chắn muốn xóa chuyến bay này?')) {
                        await adminService.deleteFlight(id);
                        showToast('Đã xóa chuyến bay thành công!', 'success');
                        await loadFlights();
                    }
                });
            });
        }
    } catch (e) {
        console.error('Lỗi load flights:', e);
    }
}

function openFlightModal(flight = null) {
    const modal = document.getElementById('flight-modal');
    const title = document.getElementById('flight-modal-title');
    const form = document.getElementById('flight-form');
    if (!modal || !form) return;

    form.reset();

    // Điền danh sách hãng bay & sân bay vào select
    const airlineSelect = document.getElementById('fl-airline');
    airlineSelect.innerHTML = cachedAirlines.map(a => `<option value="${a.id}">${a.name} (${a.code})</option>`).join('');

    const fromSelect = document.getElementById('fl-from');
    const toSelect = document.getElementById('fl-to');
    fromSelect.innerHTML = cachedAirports.map(ap => `<option value="${ap.code}">${ap.city} (${ap.code})</option>`).join('');
    toSelect.innerHTML = cachedAirports.map(ap => `<option value="${ap.code}">${ap.city} (${ap.code})</option>`).join('');

    if (flight) {
        title.textContent = `Chỉnh Sửa Chuyến Bay: ${flight.flight_number}`;
        document.getElementById('fl-id').value = flight.id;
        document.getElementById('fl-number').value = flight.flight_number;
        document.getElementById('fl-airline').value = flight.airline_id;
        document.getElementById('fl-from').value = flight.departure_airport;
        document.getElementById('fl-to').value = flight.arrival_airport;
        document.getElementById('fl-dep-time').value = flight.departure_time;
        document.getElementById('fl-arr-time').value = flight.arrival_time;
        document.getElementById('fl-duration').value = flight.duration;
        document.getElementById('fl-aircraft').value = flight.aircraft_type;
        document.getElementById('fl-seats').value = flight.seats_available;
        document.getElementById('fl-price-eco').value = flight.price_economy;
        document.getElementById('fl-price-bus').value = flight.price_business;
        document.getElementById('fl-baggage').value = flight.baggage_info;
        document.getElementById('fl-meal').value = flight.meal_info;
        document.getElementById('fl-direct').checked = flight.is_direct === 1;
    } else {
        title.textContent = 'Thêm Chuyến Bay Mới';
        document.getElementById('fl-id').value = '';
        document.getElementById('fl-seats').value = 150;
        document.getElementById('fl-direct').checked = true;
    }

    modal.classList.add('show');
}

// ==========================================
// 5. QUẢN LÝ TOUR DU LỊCH (TOURS & MAP)
// ==========================================
async function loadTours() {
    try {
        const tours = await adminService.getAllTours();
        const badge = document.getElementById('tours-count-badge');
        if (badge) badge.textContent = `${tours.length} tour`;

        const tbody = document.getElementById('tours-table-tbody');
        if (!tbody) return;

        if (tours.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted" style="padding: 24px;">Chưa có tour nào trong hệ thống.</td></tr>`;
            return;
        }

        const canManage = adminService.hasPermission('tours_manage');

        tbody.innerHTML = tours.map(t => `
            <tr>
                <td><img src="${t.thumbnail_url}" alt="${t.title}" style="width: 76px; height: 50px; object-fit: cover; border-radius: 6px;" onerror="this.onerror=null; this.src='images/tours/tour-danang.jpg';"></td>
                <td>
                    <div style="font-weight: 700; font-size: 14px; margin-bottom: 2px;">${t.title}</div>
                    <div style="font-size: 12px; color: #ee1d23;">📍 ${t.destination}</div>
                </td>
                <td>${t.airline_name}</td>
                <td><span class="badge badge-dark">${t.duration_days}N${t.duration_nights}Đ</span></td>
                <td><strong class="text-gradient-red">${t.price.toLocaleString('vi-VN')} đ</strong></td>
                <td>${t.departure_date}</td>
                <td>
                    ${t.map_url ? `
                        <a href="${t.map_url}" target="_blank" class="badge badge-success" title="Bấm để xem bản đồ Google Maps">
                            🗺️ Có Map
                        </a>
                    ` : '<span style="font-size: 11px; color: #94a3b8;">Chưa gắn</span>'}
                </td>
                <td>${t.is_featured ? '<span class="badge badge-business">★ Nổi Bật</span>' : '<span style="color: #94a3b8;">Thường</span>'}</td>
                <td>
                    ${canManage ? `
                        <div class="flex gap-1">
                            <button class="btn-icon edit btn-edit-tour" data-id="${t.id}" title="Chỉnh sửa tour">✏️</button>
                            <button class="btn-icon delete btn-delete-tour" data-id="${t.id}" title="Xóa tour">🗑️</button>
                        </div>
                    ` : '<span style="font-size: 11px; color: #94a3b8;">Chỉ xem</span>'}
                </td>
            </tr>
        `).join('');

        if (canManage) {
            document.querySelectorAll('.btn-edit-tour').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = parseInt(btn.dataset.id, 10);
                    const tour = tours.find(item => item.id === id);
                    if (tour) openTourModal(tour);
                });
            });

            document.querySelectorAll('.btn-delete-tour').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = parseInt(btn.dataset.id, 10);
                    if (confirm('Bạn có chắc chắn muốn xóa tour du lịch này? Lịch trình kèm theo cũng sẽ được xóa.')) {
                        await adminService.deleteTour(id);
                        showToast('Đã xóa tour thành công!', 'success');
                        await loadTours();
                    }
                });
            });
        }
    } catch (e) {
        console.error('Lỗi load tours:', e);
    }
}

function openTourModal(tour = null) {
    const modal = document.getElementById('tour-modal');
    const title = document.getElementById('tour-modal-title');
    const form = document.getElementById('tour-form');
    if (!modal || !form) return;

    form.reset();

    const airlineSelect = document.getElementById('tour-airline');
    airlineSelect.innerHTML = cachedAirlines.map(a => `<option value="${a.id}">${a.name} (${a.code})</option>`).join('');

    const mapInput = document.getElementById('tour-map-url');
    const previewBox = document.getElementById('tour-map-preview-box');
    const previewFrame = document.getElementById('tour-map-preview-frame');

    if (tour) {
        title.textContent = `Chỉnh Sửa Tour: ${tour.title}`;
        document.getElementById('tour-id').value = tour.id;
        document.getElementById('tour-title').value = tour.title;
        document.getElementById('tour-destination').value = tour.destination;
        document.getElementById('tour-airline').value = tour.airline_id;
        document.getElementById('tour-thumb').value = tour.thumbnail_url;
        document.getElementById('tour-days').value = tour.duration_days;
        document.getElementById('tour-nights').value = tour.duration_nights;
        document.getElementById('tour-price').value = tour.price;
        document.getElementById('tour-date').value = tour.departure_date;
        document.getElementById('tour-aircraft').value = tour.aircraft_type || 'Airbus A321neo';
        document.getElementById('tour-overview').value = tour.overview || '';
        document.getElementById('tour-featured').checked = tour.is_featured === 1;
        
        mapInput.value = tour.map_url || '';
        if (tour.map_url) {
            previewFrame.src = tour.map_url;
            previewBox.classList.remove('d-none');
        } else {
            previewBox.classList.add('d-none');
        }
    } else {
        title.textContent = 'Thêm Tour Du Lịch Mới';
        document.getElementById('tour-id').value = '';
        document.getElementById('tour-days').value = 4;
        document.getElementById('tour-nights').value = 3;
        document.getElementById('tour-featured').checked = true;
        mapInput.value = '';
        previewBox.classList.add('d-none');
    }

    modal.classList.add('show');
}

// ==========================================
// 6. QUẢN LÝ ĐƠN HÀNG (ORDERS)
// ==========================================
async function loadOrders() {
    try {
        const orders = await adminService.getAllOrders();
        const badge = document.getElementById('orders-count-badge');
        if (badge) badge.textContent = `${orders.length} đơn hàng`;

        const tbody = document.getElementById('orders-table-tbody');
        if (!tbody) return;

        if (orders.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted" style="padding: 24px;">Chưa có đơn đặt chỗ nào trong hệ thống.</td></tr>`;
            return;
        }

        const canManage = adminService.hasPermission('orders_manage');

        tbody.innerHTML = orders.map(o => `
            <tr>
                <td><strong>${o.booking_code}</strong></td>
                <td>
                    <div style="font-weight: 700;">${o.customer_name}</div>
                    <div style="font-size: 12px; color: #64748b;">${o.customer_phone} | ${o.customer_email}</div>
                </td>
                <td><span style="font-family: monospace;">${o.customer_id_card}</span></td>
                <td><strong class="text-gradient-red">${o.total_amount.toLocaleString('vi-VN')} đ</strong></td>
                <td>
                    <select class="form-select order-status-select" data-id="${o.id}" style="height: 32px; font-size: 12px; font-weight: 700; padding: 2px 8px;" ${canManage ? '' : 'disabled'}>
                        <option value="CONFIRMED" ${o.status === 'CONFIRMED' ? 'selected' : ''}>CONFIRMED</option>
                        <option value="COMPLETED" ${o.status === 'COMPLETED' ? 'selected' : ''}>COMPLETED</option>
                        <option value="CANCELLED" ${o.status === 'CANCELLED' ? 'selected' : ''}>CANCELLED</option>
                    </select>
                </td>
                <td style="font-size: 13px; color: #64748b;">${o.created_at || 'Mới đây'}</td>
                <td>
                    <div class="flex gap-1">
                        <button class="btn-icon btn-view-order" data-id="${o.id}" title="Xem chi tiết đơn">👁️</button>
                        ${canManage ? `<button class="btn-icon delete btn-delete-order" data-id="${o.id}" title="Xóa đơn">🗑️</button>` : ''}
                    </div>
                </td>
            </tr>
        `).join('');

        // Đổi trạng thái đơn hàng
        if (canManage) {
            document.querySelectorAll('.order-status-select').forEach(sel => {
                sel.addEventListener('change', async (e) => {
                    const id = parseInt(sel.dataset.id, 10);
                    await adminService.updateOrderStatus(id, e.target.value);
                    showToast(`Đã cập nhật trạng thái đơn sang ${e.target.value}`, 'success');
                });
            });

            document.querySelectorAll('.btn-delete-order').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = parseInt(btn.dataset.id, 10);
                    if (confirm('Bạn có chắc chắn muốn xóa đơn hàng này khỏi cơ sở dữ liệu?')) {
                        await adminService.deleteOrder(id);
                        showToast('Đã xóa đơn hàng thành công!', 'success');
                        await loadOrders();
                    }
                });
            });
        }

        // Xem chi tiết đơn hàng
        document.querySelectorAll('.btn-view-order').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = parseInt(btn.dataset.id, 10);
                const order = await adminService.getOrderDetails(id);
                openOrderModal(order);
            });
        });

    } catch (e) {
        console.error('Lỗi load orders:', e);
    }
}

function openOrderModal(order) {
    const modal = document.getElementById('order-detail-modal');
    if (!order || !modal) return;

    document.getElementById('modal-order-code').textContent = order.booking_code;
    document.getElementById('modal-order-customer').textContent = `${order.customer_name} (${order.customer_phone} - ${order.customer_email})`;
    document.getElementById('modal-order-idcard').textContent = order.customer_id_card;
    document.getElementById('modal-order-notes').textContent = order.special_requests || 'Không có';
    document.getElementById('modal-order-total').textContent = `${order.total_amount.toLocaleString('vi-VN')} đ`;

    const itemsContainer = document.getElementById('modal-order-items-list');
    itemsContainer.innerHTML = order.items.map((item, idx) => `
        <div style="background: #f8fafc; padding: 12px; border-radius: 6px; margin-bottom: 8px; border: 1px solid #e2e8f0;">
            <div style="font-weight: 700; font-size: 14px;">${idx + 1}. ${item.title}</div>
            <div style="font-size: 12px; color: #64748b; margin-top: 2px;">
                Loại vé/Hạng: <strong>${item.ticket_class || 'Tiêu chuẩn'}</strong> | Số lượng: <strong>${item.quantity}</strong> | Đơn giá: <strong>${item.unit_price.toLocaleString('vi-VN')} đ</strong>
            </div>
            <div style="text-align: right; font-weight: 700; color: #ee1d23; margin-top: 4px;">
                Thành tiền: ${item.subtotal.toLocaleString('vi-VN')} đ
            </div>
        </div>
    `).join('');

    modal.classList.add('show');
}

// ==========================================
// 7. QUẢN LÝ GOOGLE MAP (MAPS VIEW & MODAL)
// ==========================================
function initMapTab() {
    // Filter theo category
    document.querySelectorAll('.map-filter-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            document.querySelectorAll('.map-filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentMapFilter = btn.dataset.cat;
            await loadMaps();
        });
    });

    // Mở modal thêm map
    const btnAddMap = document.getElementById('btn-add-map');
    if (btnAddMap) {
        btnAddMap.addEventListener('click', () => openMapModal(null));
    }

    // Live preview khi người dùng nhập Embed URL trong map modal
    const embedInput = document.getElementById('map-embed-url');
    const previewFrame = document.getElementById('map-modal-preview-frame');
    if (embedInput && previewFrame) {
        const updatePreview = () => {
            let val = embedInput.value.trim();
            if (val.includes('<iframe')) {
                const match = val.match(/src=["']([^"']+)["']/);
                if (match && match[1]) val = match[1];
            }
            if (!val.startsWith('http')) {
                const addr = document.getElementById('map-address')?.value || document.getElementById('map-title')?.value || 'Vietjet TP.HCM';
                val = `https://maps.google.com/maps?q=${encodeURIComponent(addr)}&t=&z=14&ie=UTF8&iwloc=&output=embed`;
            }
            previewFrame.src = val;
        };

        embedInput.addEventListener('input', updatePreview);
        embedInput.addEventListener('paste', () => setTimeout(updatePreview, 50));
    }

    // Live preview cho tour modal map url
    const tourMapInput = document.getElementById('tour-map-url');
    const tourPreviewBox = document.getElementById('tour-map-preview-box');
    const tourPreviewFrame = document.getElementById('tour-map-preview-frame');
    if (tourMapInput && tourPreviewFrame) {
        tourMapInput.addEventListener('input', () => {
            let val = tourMapInput.value.trim();
            if (val.includes('<iframe')) {
                const match = val.match(/src=["']([^"']+)["']/);
                if (match && match[1]) val = match[1];
                tourMapInput.value = val;
            }
            if (val.length > 0) {
                tourPreviewFrame.src = val;
                tourPreviewBox.classList.remove('d-none');
            } else {
                tourPreviewBox.classList.add('d-none');
            }
        });
    }

    // Submit form map
    const mapForm = document.getElementById('map-form');
    if (mapForm) {
        mapForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const idVal = document.getElementById('map-id').value;
            const mapData = {
                id: idVal ? parseInt(idVal, 10) : null,
                title: document.getElementById('map-title').value.trim(),
                category: document.getElementById('map-category').value,
                address: document.getElementById('map-address').value.trim(),
                phone: document.getElementById('map-phone').value.trim(),
                embed_url: document.getElementById('map-embed-url').value.trim(),
                display_order: parseInt(document.getElementById('map-order').value || '1', 10),
                is_active: document.getElementById('map-active').checked ? 1 : 0
            };

            await adminService.saveMapLocation(mapData);
            showToast('Lưu điểm bản đồ Google Map thành công!', 'success');
            document.getElementById('map-modal').classList.remove('show');
            await loadMaps();
        });
    }
}

async function loadMaps() {
    try {
        const allLocations = await adminService.getAllMapLocations();
        const badge = document.getElementById('maps-count-badge');
        if (badge) badge.textContent = `${allLocations.length} địa điểm`;

        let filtered = allLocations;
        if (currentMapFilter !== 'all') {
            filtered = allLocations.filter(item => item.category === currentMapFilter);
        }

        const tbody = document.getElementById('maps-table-tbody');
        if (!tbody) return;

        if (filtered.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding: 24px;">Không tìm thấy điểm bản đồ nào theo bộ lọc.</td></tr>`;
            return;
        }

        const canManage = adminService.hasPermission('maps_manage');

        tbody.innerHTML = filtered.map((loc, idx) => {
            let catBadge = '';
            if (loc.category === 'office') catBadge = '<span class="role-badge gradient-red">🏢 Trụ sở / Phòng vé</span>';
            else if (loc.category === 'airport') catBadge = '<span class="role-badge gradient-blue">🛫 Sân bay</span>';
            else catBadge = '<span class="role-badge gradient-gold">🏖️ Điểm đến tour</span>';

            return `
                <tr>
                    <td><strong>${idx + 1}</strong></td>
                    <td>
                        <div style="font-weight: 700; font-size: 14px;">${loc.title}</div>
                        <div style="font-size: 11px; color: #64748b;">Thứ tự: ${loc.display_order}</div>
                    </td>
                    <td>${catBadge}</td>
                    <td style="max-width: 260px;">${loc.address}</td>
                    <td><strong>${loc.phone || '1900 1886'}</strong></td>
                    <td>
                        <button type="button" class="btn btn-outline btn-sm btn-preview-map" data-url="${loc.embed_url}" data-title="${loc.title}">
                            🔍 Xem Map
                        </button>
                    </td>
                    <td>
                        ${loc.is_active ? '<span class="badge badge-success">✔ Hoạt động</span>' : '<span class="badge badge-dark">Tạm ẩn</span>'}
                    </td>
                    <td>
                        ${canManage ? `
                            <div class="flex gap-1">
                                <button class="btn-icon edit btn-edit-map" data-id="${loc.id}" title="Chỉnh sửa">✏️</button>
                                <button class="btn-icon delete btn-delete-map" data-id="${loc.id}" title="Xóa">🗑️</button>
                            </div>
                        ` : '<span style="font-size: 11px; color: #94a3b8;">Chỉ xem</span>'}
                    </td>
                </tr>
            `;
        }).join('');

        // Xem preview trực tiếp
        document.querySelectorAll('.btn-preview-map').forEach(btn => {
            btn.addEventListener('click', () => {
                const url = btn.dataset.url;
                const title = btn.dataset.title;
                window.open(url, '_blank');
            });
        });

        if (canManage) {
            document.querySelectorAll('.btn-edit-map').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = parseInt(btn.dataset.id, 10);
                    const loc = allLocations.find(item => item.id === id);
                    if (loc) openMapModal(loc);
                });
            });

            document.querySelectorAll('.btn-delete-map').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = parseInt(btn.dataset.id, 10);
                    if (confirm('Bạn có chắc chắn muốn xóa điểm bản đồ này?')) {
                        await adminService.deleteMapLocation(id);
                        showToast('Đã xóa điểm bản đồ thành công!', 'success');
                        await loadMaps();
                    }
                });
            });
        }
    } catch (e) {
        console.error('Lỗi load maps:', e);
    }
}

function openMapModal(loc = null) {
    const modal = document.getElementById('map-modal');
    const title = document.getElementById('map-modal-title');
    const form = document.getElementById('map-form');
    if (!modal || !form) return;

    form.reset();
    const previewFrame = document.getElementById('map-modal-preview-frame');

    if (loc) {
        title.textContent = `Chỉnh Sửa Điểm Bản Đồ: ${loc.title}`;
        document.getElementById('map-id').value = loc.id;
        document.getElementById('map-title').value = loc.title;
        document.getElementById('map-category').value = loc.category;
        document.getElementById('map-address').value = loc.address;
        document.getElementById('map-phone').value = loc.phone || '';
        document.getElementById('map-order').value = loc.display_order;
        document.getElementById('map-embed-url').value = loc.embed_url;
        document.getElementById('map-active').checked = loc.is_active === 1;

        if (previewFrame) previewFrame.src = loc.embed_url;
    } else {
        title.textContent = 'Thêm Điểm Bản Đồ Google Map Mới';
        document.getElementById('map-id').value = '';
        document.getElementById('map-order').value = 1;
        document.getElementById('map-active').checked = true;
        const defaultUrl = 'https://maps.google.com/maps?q=Vietjet+Air+Plaza+Ho+Chi+Minh&t=&z=15&ie=UTF8&iwloc=&output=embed';
        document.getElementById('map-embed-url').value = defaultUrl;
        if (previewFrame) previewFrame.src = defaultUrl;
    }

    modal.classList.add('show');
}

// ==========================================
// 8. QUẢN LÝ RBAC: VAI TRÒ & PHÂN QUYỀN
// ==========================================
function initRbacTab() {
    // Chuyển đổi Sub-tab giữa Users và Roles
    document.querySelectorAll('.sub-tab-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            document.querySelectorAll('.sub-tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentRbacSubTab = btn.dataset.subtab;

            const usersView = document.getElementById('rbac-subview-users');
            const rolesView = document.getElementById('rbac-subview-roles');

            if (currentRbacSubTab === 'users') {
                usersView.classList.remove('d-none');
                rolesView.classList.add('d-none');
            } else {
                usersView.classList.add('d-none');
                rolesView.classList.remove('d-none');
            }
            await loadRbac();
        });
    });

    // Nút mở modal thêm user
    const btnAddUser = document.getElementById('btn-add-user');
    if (btnAddUser) {
        btnAddUser.addEventListener('click', () => openUserModal(null));
    }

    // Nút mở modal thêm role
    const btnAddRole = document.getElementById('btn-add-role');
    if (btnAddRole) {
        btnAddRole.addEventListener('click', () => openRoleModal(null));
    }

    // Submit form user
    const userForm = document.getElementById('user-form');
    if (userForm) {
        userForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const idVal = document.getElementById('user-id').value;
            const userData = {
                id: idVal ? parseInt(idVal, 10) : null,
                full_name: document.getElementById('user-fullname').value.trim(),
                email: document.getElementById('user-email').value.trim(),
                password: document.getElementById('user-password').value,
                avatar: document.getElementById('user-avatar').value,
                role_id: parseInt(document.getElementById('user-role-select').value, 10),
                status: document.getElementById('user-status-select').value
            };

            await adminService.saveUser(userData);
            showToast('Lưu tài khoản quản trị thành công!', 'success');
            document.getElementById('user-modal').classList.remove('show');
            await loadRbac();
        });
    }

    // Submit form role
    const roleForm = document.getElementById('role-form');
    if (roleForm) {
        roleForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const idVal = document.getElementById('role-id').value;
            
            // Lấy danh sách permissions được tick
            const selectedPerms = [];
            document.querySelectorAll('input[name="role_perm"]:checked').forEach(cb => {
                selectedPerms.push(cb.value);
            });

            const roleData = {
                id: idVal ? parseInt(idVal, 10) : null,
                name: document.getElementById('role-name').value.trim(),
                code: document.getElementById('role-code').value.trim(),
                description: document.getElementById('role-desc').value.trim(),
                badge_color: document.getElementById('role-badge-color').value,
                permissions: selectedPerms
            };

            await adminService.saveRole(roleData);
            showToast('Lưu vai trò và phân quyền thành công!', 'success');
            document.getElementById('role-modal').classList.remove('show');
            await loadRbac();
        });
    }
}

async function loadRbac() {
    try {
        if (currentRbacSubTab === 'users') {
            await loadRbacUsers();
        } else {
            await loadRbacRoles();
        }
    } catch (e) {
        console.error('Lỗi load RBAC:', e);
    }
}

async function loadRbacUsers() {
    const users = await adminService.getAllUsers();
    const badge = document.getElementById('users-count-badge');
    if (badge) badge.textContent = `${users.length} tài khoản`;

    const tbody = document.getElementById('users-table-tbody');
    if (!tbody) return;

    tbody.innerHTML = users.map(u => `
        <tr>
            <td>
                <div class="flex items-center gap-2">
                    <span style="font-size: 20px;">${u.avatar || '👤'}</span>
                    <strong>${u.full_name}</strong>
                </div>
            </td>
            <td><code style="font-size: 13px; color: #0284c7;">${u.email}</code></td>
            <td>
                <span class="role-badge ${u.badge_color || 'gradient-red'}">
                    ${u.role_name}
                </span>
            </td>
            <td>
                ${u.status === 'ACTIVE' 
                    ? '<span class="badge badge-success">✔ Hoạt Động</span>' 
                    : '<span class="badge badge-dark">🔒 Đã Khóa</span>'}
            </td>
            <td style="font-size: 13px; color: #64748b;">${u.created_at || 'Mặc định'}</td>
            <td>
                <div class="flex gap-1">
                    <button class="btn-icon edit btn-edit-user" data-id="${u.id}" title="Sửa thông tin">✏️</button>
                    ${u.id !== 1 ? `
                        <button class="btn-icon btn-toggle-user" data-id="${u.id}" title="${u.status === 'ACTIVE' ? 'Khóa tài khoản' : 'Mở khóa'}">
                            ${u.status === 'ACTIVE' ? '🔒' : '🔓'}
                        </button>
                        <button class="btn-icon delete btn-delete-user" data-id="${u.id}" title="Xóa tài khoản">🗑️</button>
                    ` : '<span style="font-size: 11px; color: #94a3b8; padding: 4px;">Root</span>'}
                </div>
            </td>
        </tr>
    `).join('');

    // Bắt sự kiện
    document.querySelectorAll('.btn-edit-user').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = parseInt(btn.dataset.id, 10);
            const user = users.find(item => item.id === id);
            if (user) openUserModal(user);
        });
    });

    document.querySelectorAll('.btn-toggle-user').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = parseInt(btn.dataset.id, 10);
            try {
                const newStatus = await adminService.toggleUserStatus(id);
                showToast(`Đã chuyển trạng thái tài khoản sang ${newStatus}!`, 'success');
                await loadRbacUsers();
            } catch (err) {
                alert(err.message);
            }
        });
    });

    document.querySelectorAll('.btn-delete-user').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = parseInt(btn.dataset.id, 10);
            if (confirm('Bạn có chắc chắn muốn xóa tài khoản quản trị này?')) {
                try {
                    await adminService.deleteUser(id);
                    showToast('Đã xóa tài khoản thành công!', 'success');
                    await loadRbacUsers();
                } catch (err) {
                    alert(err.message);
                }
            }
        });
    });
}

async function loadRbacRoles() {
    const roles = await adminService.getAllRoles();
    const badge = document.getElementById('roles-count-badge');
    if (badge) badge.textContent = `${roles.length} vai trò`;

    const tbody = document.getElementById('roles-table-tbody');
    if (!tbody) return;

    const allPermCodes = [
        { code: 'dashboard_view', label: 'Dashboard' },
        { code: 'flights_view', label: 'Xem Bay' },
        { code: 'flights_manage', label: 'Quản Lý Bay' },
        { code: 'tours_view', label: 'Xem Tour' },
        { code: 'tours_manage', label: 'Quản Lý Tour' },
        { code: 'orders_view', label: 'Xem Đơn' },
        { code: 'orders_manage', label: 'Quản Lý Đơn' },
        { code: 'maps_view', label: 'Xem Map' },
        { code: 'maps_manage', label: 'Quản Lý Map' },
        { code: 'rbac_manage', label: 'Phân Quyền' },
        { code: 'backup_manage', label: 'Sao Lưu DB' }
    ];

    tbody.innerHTML = roles.map(r => {
        let perms = [];
        try {
            perms = typeof r.permissions === 'string' ? JSON.parse(r.permissions) : (r.permissions || []);
        } catch (e) {
            perms = [];
        }

        const permsHtml = allPermCodes.map(p => {
            const has = perms.includes(p.code);
            return `<span class="perm-pill ${has ? 'active' : ''}">${has ? '✔ ' : ''}${p.label}</span>`;
        }).join('');

        return `
            <tr>
                <td>
                    <span class="role-badge ${r.badge_color || 'gradient-red'}">
                        ${r.name}
                    </span>
                </td>
                <td><code>${r.code}</code></td>
                <td style="max-width: 200px; font-size: 13px; color: #64748b;">${r.description || 'Không có mô tả'}</td>
                <td style="max-width: 320px;">${permsHtml}</td>
                <td><strong class="badge badge-primary">${r.user_count} user</strong></td>
                <td>
                    <div class="flex gap-1">
                        <button class="btn-icon edit btn-edit-role" data-id="${r.id}" title="Sửa vai trò & phân quyền">✏️</button>
                        ${r.id !== 1 ? `<button class="btn-icon delete btn-delete-role" data-id="${r.id}" title="Xóa vai trò">🗑️</button>` : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    document.querySelectorAll('.btn-edit-role').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = parseInt(btn.dataset.id, 10);
            const role = roles.find(item => item.id === id);
            if (role) openRoleModal(role);
        });
    });

    document.querySelectorAll('.btn-delete-role').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = parseInt(btn.dataset.id, 10);
            if (confirm('Bạn có chắc chắn muốn xóa vai trò này?')) {
                try {
                    await adminService.deleteRole(id);
                    showToast('Đã xóa vai trò thành công!', 'success');
                    await loadRbacRoles();
                } catch (err) {
                    alert(err.message);
                }
            }
        });
    });
}

async function openUserModal(user = null) {
    const modal = document.getElementById('user-modal');
    const title = document.getElementById('user-modal-title');
    const form = document.getElementById('user-form');
    if (!modal || !form) return;

    form.reset();

    // Nạp roles vào select
    const roles = await adminService.getAllRoles();
    const roleSelect = document.getElementById('user-role-select');
    roleSelect.innerHTML = roles.map(r => `<option value="${r.id}">${r.name} (${r.code})</option>`).join('');

    const pwdReq = document.getElementById('user-pwd-required');

    if (user) {
        title.textContent = `Chỉnh Sửa Tài Khoản: ${user.full_name}`;
        document.getElementById('user-id').value = user.id;
        document.getElementById('user-fullname').value = user.full_name;
        document.getElementById('user-email').value = user.email;
        document.getElementById('user-avatar').value = user.avatar || '👨‍💼';
        document.getElementById('user-role-select').value = user.role_id;
        document.getElementById('user-status-select').value = user.status;
        document.getElementById('user-password').required = false;
        if (pwdReq) pwdReq.textContent = '';
    } else {
        title.textContent = 'Thêm Tài Khoản Quản Trị Viên Mới';
        document.getElementById('user-id').value = '';
        document.getElementById('user-status-select').value = 'ACTIVE';
        document.getElementById('user-password').required = true;
        if (pwdReq) pwdReq.textContent = '*';
    }

    modal.classList.add('show');
}

function openRoleModal(role = null) {
    const modal = document.getElementById('role-modal');
    const title = document.getElementById('role-modal-title');
    const form = document.getElementById('role-form');
    if (!modal || !form) return;

    form.reset();

    // Bỏ check tất cả
    document.querySelectorAll('input[name="role_perm"]').forEach(cb => cb.checked = false);

    if (role) {
        title.textContent = `Cấu Hình Vai Trò: ${role.name}`;
        document.getElementById('role-id').value = role.id;
        document.getElementById('role-name').value = role.name;
        document.getElementById('role-code').value = role.code;
        document.getElementById('role-desc').value = role.description || '';
        document.getElementById('role-badge-color').value = role.badge_color || 'gradient-red';

        let perms = [];
        try {
            perms = typeof role.permissions === 'string' ? JSON.parse(role.permissions) : (role.permissions || []);
        } catch (e) {
            perms = [];
        }

        perms.forEach(code => {
            const cb = document.querySelector(`input[name="role_perm"][value="${code}"]`);
            if (cb) cb.checked = true;
        });

        // Khóa mã code nếu là super_admin
        document.getElementById('role-code').readOnly = (role.id === 1);
    } else {
        title.textContent = 'Tạo Vai Trò & Phân Quyền Mới';
        document.getElementById('role-id').value = '';
        document.getElementById('role-code').readOnly = false;
    }

    modal.classList.add('show');
}

// ==========================================
// 9. XÁC THỰC, ĐĂNG NHẬP, HIỆN MẬT KHẨU & QUÊN MẬT KHẨU
// ==========================================
const EYE_OPEN_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
const EYE_SLASH_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;

let currentOtpState = null;

function initPasswordToggles() {
    document.querySelectorAll('.btn-toggle-password').forEach(btn => {
        btn.onclick = (e) => {
            e.preventDefault();
            const targetId = btn.dataset.target;
            const input = document.getElementById(targetId);
            if (!input) return;
            const isPwd = input.type === 'password';
            input.type = isPwd ? 'text' : 'password';
            const iconSpan = btn.querySelector('.eye-icon');
            if (iconSpan) {
                iconSpan.innerHTML = isPwd ? EYE_SLASH_SVG : EYE_OPEN_SVG;
            }
            btn.title = isPwd ? 'Ẩn mật khẩu' : 'Hiện mật khẩu';
        };
    });
}

function openAuthModal(isForce = false) {
    const modal = document.getElementById('user-switcher-modal');
    if (!modal) return;

    // Reset về màn hình Đăng Nhập
    const loginView = document.getElementById('auth-login-view');
    const forgotView = document.getElementById('auth-forgot-view');
    if (loginView) loginView.classList.remove('d-none');
    if (forgotView) forgotView.classList.add('d-none');

    // Đưa tất cả input password về trạng thái ẩn an toàn
    modal.querySelectorAll('input[type="text"]').forEach(inp => {
        if (inp.id && (inp.id.includes('password') || inp.id.includes('pwd'))) {
            inp.type = 'password';
        }
    });
    modal.querySelectorAll('.btn-toggle-password').forEach(btn => {
        const iconSpan = btn.querySelector('.eye-icon');
        if (iconSpan) iconSpan.innerHTML = EYE_OPEN_SVG;
        btn.title = 'Hiện mật khẩu';
    });

    const currentUser = adminService.getCurrentUser();
    const closeBtn = document.getElementById('btn-close-login-modal');
    if (closeBtn) {
        if (!currentUser) {
            closeBtn.title = 'Về trang chủ website';
            closeBtn.onclick = () => { window.location.href = 'index.html'; };
        } else {
            closeBtn.title = 'Đóng';
            closeBtn.onclick = () => { modal.classList.remove('show'); };
        }
    }

    modal.classList.add('show');
}

function initAuth() {
    initPasswordToggles();

    const modal = document.getElementById('user-switcher-modal');
    const switcherBtn = document.getElementById('btn-user-switcher');
    const btnTopbarLogin = document.getElementById('btn-topbar-login');
    const btnTopbarLogout = document.getElementById('btn-topbar-logout');
    const btnSidebarLogout = document.getElementById('btn-sidebar-logout');

    // Mở modal khi bấm vào profile badge hoặc nút Đăng nhập
    if (switcherBtn) {
        switcherBtn.addEventListener('click', () => {
            openAuthModal(false);
        });
    }

    if (btnTopbarLogin) {
        btnTopbarLogin.addEventListener('click', () => {
            openAuthModal(true);
        });
    }

    // Xử lý Đăng Xuất
    const handleLogout = () => {
        if (confirm('Bạn có chắc chắn muốn đăng xuất khỏi trang quản trị?')) {
            adminService.logout();
            showToast('Đã đăng xuất khỏi hệ thống thành công!', 'info');
            updateAuthUI();
            openAuthModal(true);
        }
    };

    if (btnTopbarLogout) btnTopbarLogout.addEventListener('click', handleLogout);
    if (btnSidebarLogout) btnSidebarLogout.addEventListener('click', handleLogout);

    // Form Đăng Nhập
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('login-email').value.trim();
            const password = document.getElementById('login-password').value;
            const remember = document.getElementById('login-remember')?.checked || false;

            try {
                const user = await adminService.authenticateUser(email, password, remember);
                if (!user) {
                    showToast('Sai email hoặc mật khẩu đăng nhập!', 'error');
                    return;
                }
                showToast(`Đăng nhập thành công với vai trò ${user.role_name}!`, 'success');
                if (modal) modal.classList.remove('show');
                updateAuthUI();
                await switchTab(currentTab || 'dashboard');
            } catch (err) {
                showToast(err.message || 'Lỗi khi đăng nhập!', 'error');
            }
        });
    }

    // Chuyển đổi giữa Đăng Nhập và Quên Mật Khẩu
    const linkForgot = document.getElementById('link-forgot-password');
    const linkBackLogin = document.getElementById('link-back-to-login');
    const btnBackStep1 = document.getElementById('btn-back-step-1');
    const loginView = document.getElementById('auth-login-view');
    const forgotView = document.getElementById('auth-forgot-view');
    const forgotStep1 = document.getElementById('forgot-step-1');
    const forgotStep2 = document.getElementById('forgot-step-2');

    if (linkForgot) {
        linkForgot.addEventListener('click', () => {
            if (loginView) loginView.classList.add('d-none');
            if (forgotView) forgotView.classList.remove('d-none');
            if (forgotStep1) forgotStep1.classList.remove('d-none');
            if (forgotStep2) forgotStep2.classList.add('d-none');

            const loginEmailVal = document.getElementById('login-email')?.value.trim();
            const forgotEmailInput = document.getElementById('forgot-email');
            if (loginEmailVal && forgotEmailInput) {
                forgotEmailInput.value = loginEmailVal;
            }
        });
    }

    if (linkBackLogin) {
        linkBackLogin.addEventListener('click', () => {
            if (forgotView) forgotView.classList.add('d-none');
            if (loginView) loginView.classList.remove('d-none');
        });
    }

    if (btnBackStep1) {
        btnBackStep1.addEventListener('click', () => {
            if (forgotStep2) forgotStep2.classList.add('d-none');
            if (forgotStep1) forgotStep1.classList.remove('d-none');
        });
    }

    // Bước 1: Gửi mã OTP xác minh qua Email
    const btnSendOtp = document.getElementById('btn-send-otp');
    if (btnSendOtp) {
        btnSendOtp.addEventListener('click', async () => {
            const email = document.getElementById('forgot-email')?.value.trim();
            if (!email) {
                showToast('Vui lòng nhập địa chỉ email quản trị!', 'warning');
                return;
            }

            try {
                const user = await adminService.getUserByEmail(email);
                if (!user) {
                    showToast('Không tìm thấy tài khoản quản trị nào với email này!', 'error');
                    return;
                }

                // Tạo mã OTP ngẫu nhiên 6 chữ số
                const otp = Math.floor(100000 + Math.random() * 900000).toString();
                currentOtpState = {
                    email: user.email,
                    code: otp,
                    expiresAt: Date.now() + 5 * 60 * 1000 // Hết hạn sau 5 phút
                };

                const targetEmailEl = document.getElementById('otp-target-email');
                const codeDisplayEl = document.getElementById('otp-code-display');
                if (targetEmailEl) targetEmailEl.textContent = user.email;
                if (codeDisplayEl) codeDisplayEl.textContent = otp;

                if (forgotStep1) forgotStep1.classList.add('d-none');
                if (forgotStep2) forgotStep2.classList.remove('d-none');

                showToast(`Mã xác thực OTP đã gửi đến ${user.email} (Mã: ${otp})`, 'info');
                const otpInput = document.getElementById('forgot-otp');
                if (otpInput) {
                    otpInput.value = '';
                    otpInput.focus();
                }
            } catch (err) {
                showToast(err.message || 'Lỗi kiểm tra email!', 'error');
            }
        });
    }

    // Bước 2: Xác thực OTP và đặt lại mật khẩu mới
    const btnConfirmReset = document.getElementById('btn-confirm-reset');
    if (btnConfirmReset) {
        btnConfirmReset.addEventListener('click', async () => {
            if (!currentOtpState) {
                showToast('Vui lòng gửi mã xác minh OTP trước!', 'warning');
                return;
            }

            const inputOtp = document.getElementById('forgot-otp')?.value.trim();
            const newPwd = document.getElementById('reset-new-password')?.value;
            const confirmPwd = document.getElementById('reset-confirm-password')?.value;

            if (!inputOtp || inputOtp !== currentOtpState.code) {
                showToast('Mã OTP không chính xác!', 'error');
                return;
            }

            if (Date.now() > currentOtpState.expiresAt) {
                showToast('Mã OTP đã hết hiệu lực (5 phút). Vui lòng nhấn "Nhập lại email khác" để gửi mã mới!', 'error');
                return;
            }

            if (!newPwd || newPwd.trim().length < 6) {
                showToast('Mật khẩu mới phải có tối thiểu 6 ký tự!', 'warning');
                return;
            }

            if (newPwd !== confirmPwd) {
                showToast('Xác nhận mật khẩu mới không trùng khớp!', 'error');
                return;
            }

            try {
                await adminService.resetPassword(currentOtpState.email, newPwd);
                showToast('Đặt lại mật khẩu thành công! Vui lòng đăng nhập với mật khẩu mới.', 'success');

                // Chuyển về màn hình đăng nhập và điền sẵn email
                if (forgotView) forgotView.classList.add('d-none');
                if (loginView) loginView.classList.remove('d-none');

                const loginEmailInput = document.getElementById('login-email');
                const loginPwdInput = document.getElementById('login-password');
                if (loginEmailInput) loginEmailInput.value = currentOtpState.email;
                if (loginPwdInput) {
                    loginPwdInput.value = '';
                    loginPwdInput.focus();
                }

                // Dọn dẹp form quên mật khẩu
                document.getElementById('forgot-otp').value = '';
                document.getElementById('reset-new-password').value = '';
                document.getElementById('reset-confirm-password').value = '';
                currentOtpState = null;
            } catch (err) {
                showToast(err.message || 'Lỗi khi cập nhật mật khẩu!', 'error');
            }
        });
    }
}

// ==========================================
// 10. KHỞI TẠO CÁC MODAL THÊM / SỬA (FLIGHT & TOUR)
// ==========================================
function initModals() {
    const btnAddFlight = document.getElementById('btn-add-flight');
    if (btnAddFlight) {
        btnAddFlight.addEventListener('click', () => openFlightModal(null));
    }

    const btnAddTour = document.getElementById('btn-add-tour');
    if (btnAddTour) {
        btnAddTour.addEventListener('click', () => openTourModal(null));
    }

    document.querySelectorAll('.btn-close-modal').forEach(btn => {
        btn.addEventListener('click', () => {
            const currentUser = adminService.getCurrentUser();
            if (btn.closest('#user-switcher-modal') && !currentUser) {
                window.location.href = 'index.html';
                return;
            }
            document.querySelectorAll('.admin-modal-backdrop').forEach(m => m.classList.remove('show'));
        });
    });

    // Ngăn chặn đóng modal xác thực khi chưa đăng nhập nếu click ra nền
    const authModal = document.getElementById('user-switcher-modal');
    if (authModal) {
        authModal.addEventListener('click', (e) => {
            if (e.target === authModal && !adminService.getCurrentUser()) {
                e.stopPropagation();
            }
        });
    }

    // Form flight submit
    const flightForm = document.getElementById('flight-form');
    if (flightForm) {
        flightForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const idVal = document.getElementById('fl-id').value;
            const flightData = {
                id: idVal ? parseInt(idVal, 10) : null,
                flight_number: document.getElementById('fl-number').value.trim(),
                airline_id: parseInt(document.getElementById('fl-airline').value, 10),
                departure_airport: document.getElementById('fl-from').value,
                arrival_airport: document.getElementById('fl-to').value,
                departure_time: document.getElementById('fl-dep-time').value,
                arrival_time: document.getElementById('fl-arr-time').value,
                duration: document.getElementById('fl-duration').value.trim(),
                aircraft_type: document.getElementById('fl-aircraft').value.trim(),
                price_economy: parseInt(document.getElementById('fl-price-eco').value, 10),
                price_business: parseInt(document.getElementById('fl-price-bus').value, 10),
                seats_available: parseInt(document.getElementById('fl-seats').value, 10),
                is_direct: document.getElementById('fl-direct').checked ? 1 : 0,
                baggage_info: document.getElementById('fl-baggage').value.trim(),
                meal_info: document.getElementById('fl-meal').value.trim()
            };

            await adminService.saveFlight(flightData);
            showToast('Lưu chuyến bay thành công!', 'success');
            document.getElementById('flight-modal').classList.remove('show');
            await loadFlights();
        });
    }

    // Form tour submit
    const tourForm = document.getElementById('tour-form');
    if (tourForm) {
        tourForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const idVal = document.getElementById('tour-id').value;
            const tourData = {
                id: idVal ? parseInt(idVal, 10) : null,
                title: document.getElementById('tour-title').value.trim(),
                destination: document.getElementById('tour-destination').value.trim(),
                thumbnail_url: document.getElementById('tour-thumb').value.trim(),
                airline_id: parseInt(document.getElementById('tour-airline').value, 10),
                duration_days: parseInt(document.getElementById('tour-days').value, 10),
                duration_nights: parseInt(document.getElementById('tour-nights').value, 10),
                price: parseInt(document.getElementById('tour-price').value, 10),
                departure_date: document.getElementById('tour-date').value,
                aircraft_type: document.getElementById('tour-aircraft').value.trim(),
                is_featured: document.getElementById('tour-featured').checked ? 1 : 0,
                overview: document.getElementById('tour-overview').value.trim(),
                map_url: document.getElementById('tour-map-url').value.trim()
            };

            await adminService.saveTour(tourData);
            showToast('Lưu tour du lịch thành công!', 'success');
            document.getElementById('tour-modal').classList.remove('show');
            await loadTours();
        });
    }
}

// ==========================================
// 11. SAO LƯU & KHÔI PHỤC CSDL SQLITE
// ==========================================
function initBackupTab() {
    const exportBtn = document.getElementById('btn-export-db');
    if (exportBtn) {
        exportBtn.addEventListener('click', () => {
            if (!adminService.hasPermission('backup_manage')) {
                showToast('Bạn không có quyền xuất CSDL!', 'warning');
                return;
            }
            dbInstance.exportDatabaseFile('vietjet.db');
            showToast('Đã xuất và tải file vietjet.db về máy!', 'success');
        });
    }

    const fileInput = document.getElementById('db-file-input');
    const importBtn = document.getElementById('btn-import-db');
    if (importBtn && fileInput) {
        importBtn.addEventListener('click', () => {
            if (!adminService.hasPermission('backup_manage')) {
                showToast('Bạn không có quyền nhập CSDL!', 'warning');
                return;
            }
            fileInput.click();
        });

        fileInput.addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;

            if (confirm(`Bạn có chắc chắn muốn nạp file CSDL "${file.name}"? Dữ liệu hiện tại trong trình duyệt sẽ được thay thế hoàn toàn.`)) {
                try {
                    await dbInstance.importDatabaseFile(file);
                    showToast('Nạp cơ sở dữ liệu SQLite thành công!', 'success');
                    await switchTab('dashboard');
                } catch (err) {
                    alert('Lỗi nạp database: ' + err.message);
                }
            }
        });
    }

    const resetBtn = document.getElementById('btn-reset-db');
    if (resetBtn) {
        resetBtn.addEventListener('click', async () => {
            if (!adminService.hasPermission('backup_manage')) {
                showToast('Bạn không có quyền đặt lại CSDL!', 'warning');
                return;
            }
            if (confirm('CẢNH BÁO: Thao tác này sẽ xóa toàn bộ các đơn hàng và thay đổi bạn vừa tạo, trở về dữ liệu gốc ban đầu. Bạn có muốn tiếp tục?')) {
                await dbInstance.resetDatabase();
                showToast('Đã khôi phục CSDL về trạng thái ban đầu!', 'success');
                await switchTab('dashboard');
            }
        });
    }
}

// ==========================================
// 8. QUẢN LÝ TIN TỨC & BÀI VIẾT (CMS)
// ==========================================
function initNewsTab() {
    const btnAddNews = document.getElementById('btn-add-news');
    if (btnAddNews) {
        btnAddNews.addEventListener('click', () => {
            if (!adminService.hasPermission('news_manage')) {
                showToast('Bạn không có quyền soạn bài viết mới!', 'warning');
                return;
            }
            openNewsModal(null);
        });
    }

    const searchInput = document.getElementById('news-search-input');
    if (searchInput) {
        searchInput.addEventListener('input', () => loadNews());
    }

    const catFilter = document.getElementById('news-filter-category');
    if (catFilter) {
        catFilter.addEventListener('change', () => loadNews());
    }

    const statusFilter = document.getElementById('news-filter-status');
    if (statusFilter) {
        statusFilter.addEventListener('change', () => loadNews());
    }

    const refreshBtn = document.getElementById('btn-refresh-news');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', () => loadNews());
    }

    // Xem trước ảnh thumbnail real-time
    const thumbInput = document.getElementById('news-thumbnail');
    const thumbPreview = document.getElementById('news-thumb-preview');
    if (thumbInput && thumbPreview) {
        thumbInput.addEventListener('input', () => {
            thumbPreview.src = thumbInput.value.trim() || 'images/tours/tour-phuquoc.jpg';
        });
    }

    // Submit form bài viết
    const newsForm = document.getElementById('news-form');
    if (newsForm) {
        newsForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!adminService.hasPermission('news_manage')) {
                showToast('Bạn không có quyền lưu bài viết!', 'warning');
                return;
            }

            const idVal = document.getElementById('news-id').value;
            const newsData = {
                id: idVal ? parseInt(idVal, 10) : null,
                title: document.getElementById('news-title').value.trim(),
                category: document.getElementById('news-category').value,
                author: document.getElementById('news-author').value.trim(),
                thumbnail_url: document.getElementById('news-thumbnail').value.trim(),
                summary: document.getElementById('news-summary').value.trim(),
                content: document.getElementById('news-content').value.trim(),
                published_at: document.getElementById('news-date').value || new Date().toISOString().split('T')[0],
                status: document.getElementById('news-status').value,
                is_featured: document.getElementById('news-featured').checked
            };

            try {
                await newsService.saveNews(newsData);
                showToast(newsData.id ? 'Đã cập nhật bài viết thành công!' : 'Đã đăng bài viết mới thành công!', 'success');
                document.getElementById('news-modal')?.classList.remove('show');
                await loadNews();
            } catch (err) {
                console.error('Lỗi lưu bài viết:', err);
                showToast(err.message || 'Lỗi khi lưu bài viết!', 'error');
            }
        });
    }
}

async function loadNews() {
    try {
        // Cập nhật thống kê CMS
        const stats = await newsService.getCmsStats();
        const statTotal = document.getElementById('stat-news-total');
        const statPub = document.getElementById('stat-news-published');
        const statDraft = document.getElementById('stat-news-draft');
        const statViews = document.getElementById('stat-news-views');

        if (statTotal) statTotal.textContent = stats.total;
        if (statPub) statPub.textContent = stats.published;
        if (statDraft) statDraft.textContent = stats.draft;
        if (statViews) statViews.textContent = (stats.views || 0).toLocaleString('vi-VN');

        const search = document.getElementById('news-search-input')?.value || '';
        const category = document.getElementById('news-filter-category')?.value || 'all';
        const status = document.getElementById('news-filter-status')?.value || 'all';

        const result = await newsService.getAllNews({
            search,
            category,
            status,
            limit: 100
        });

        const tbody = document.getElementById('news-table-tbody');
        if (!tbody) return;

        if (result.items.length === 0) {
            tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted" style="padding: 28px;">Không tìm thấy bài viết nào phù hợp tiêu chí.</td></tr>`;
            return;
        }

        const canManage = adminService.hasPermission('news_manage');

        tbody.innerHTML = result.items.map(n => `
            <tr>
                <td><strong>#${n.id}</strong></td>
                <td>
                    <img src="${n.thumbnail_url}" alt="${n.title}" style="width: 52px; height: 35px; object-fit: cover; border-radius: 4px; border: 1px solid #cbd5e1;" onerror="this.src='images/tours/tour-phuquoc.jpg';">
                </td>
                <td>
                    <div style="font-weight: 700; color: #1e293b; max-width: 280px; line-height: 1.35;">${n.title}</div>
                    <small style="color: #64748b; font-size: 11px;">/${n.slug}</small>
                </td>
                <td>
                    <span class="badge ${n.category === 'Khuyến mãi' ? 'badge-primary' : n.category === 'Tin Vietjet' ? 'badge-business' : 'badge-dark'}">
                        ${n.category}
                    </span>
                </td>
                <td style="font-size: 13px; color: #475569;">${n.author}</td>
                <td class="text-center">
                    <button type="button" class="btn-toggle-featured" data-id="${n.id}" title="${n.is_featured ? 'Bỏ nổi bật' : 'Đặt làm nổi bật'}" style="background: none; border: none; font-size: 18px; cursor: ${canManage ? 'pointer' : 'default'};">
                        ${n.is_featured ? '⭐' : '☆'}
                    </button>
                </td>
                <td class="text-center" style="font-weight: 700; color: #0284c7;">
                    ${(n.views_count || 0).toLocaleString('vi-VN')}
                </td>
                <td>
                    <span class="badge ${n.status === 'PUBLISHED' ? 'badge-success' : 'badge-warning'}">
                        ${n.status === 'PUBLISHED' ? '● Đã Xuất Bản' : '◌ Bản Nháp'}
                    </span>
                </td>
                <td style="font-size: 12px; color: #64748b;">${n.published_at || 'Mới đây'}</td>
                <td class="text-center">
                    <div class="flex gap-1 justify-center">
                        <a href="news-detail.html?id=${n.id}" target="_blank" class="btn-icon" title="Xem trên website" style="display: flex; align-items: center; justify-content: center; text-decoration: none;">👁️</a>
                        ${canManage ? `
                            <button class="btn-icon edit btn-edit-news" data-id="${n.id}" title="Sửa bài viết">✏️</button>
                            <button class="btn-icon delete btn-delete-news" data-id="${n.id}" title="Xóa bài viết">🗑️</button>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `).join('');

        // Gắn sự kiện sửa / xóa / nổi bật
        if (canManage) {
            document.querySelectorAll('.btn-edit-news').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = parseInt(btn.dataset.id, 10);
                    const news = await newsService.getNewsById(id);
                    if (news) openNewsModal(news);
                });
            });

            document.querySelectorAll('.btn-delete-news').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = parseInt(btn.dataset.id, 10);
                    if (confirm('Bạn có chắc chắn muốn xóa bài viết này? Hành động này không thể hoàn tác.')) {
                        await newsService.deleteNews(id);
                        showToast('Đã xóa bài viết thành công!', 'success');
                        await loadNews();
                    }
                });
            });

            document.querySelectorAll('.btn-toggle-featured').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const id = parseInt(btn.dataset.id, 10);
                    await newsService.toggleFeatured(id);
                    showToast('Đã cập nhật cờ nổi bật!', 'success');
                    await loadNews();
                });
            });
        }
    } catch (e) {
        console.error('Lỗi load news CMS:', e);
    }
}

function openNewsModal(news = null) {
    const modal = document.getElementById('news-modal');
    const form = document.getElementById('news-form');
    const titleEl = document.getElementById('news-modal-title');
    const thumbPreview = document.getElementById('news-thumb-preview');
    if (!modal || !form) return;

    form.reset();

    if (news) {
        if (titleEl) titleEl.textContent = `Chỉnh Sửa Bài Viết #${news.id}`;
        document.getElementById('news-id').value = news.id;
        document.getElementById('news-title').value = news.title;
        document.getElementById('news-category').value = news.category;
        document.getElementById('news-author').value = news.author;
        document.getElementById('news-thumbnail').value = news.thumbnail_url;
        document.getElementById('news-summary').value = news.summary;
        document.getElementById('news-content').value = news.content;
        document.getElementById('news-date').value = news.published_at;
        document.getElementById('news-status').value = news.status;
        document.getElementById('news-featured').checked = news.is_featured === 1;

        if (thumbPreview) thumbPreview.src = news.thumbnail_url;
    } else {
        if (titleEl) titleEl.textContent = 'Soạn Bài Viết Mới (CMS)';
        document.getElementById('news-id').value = '';
        document.getElementById('news-author').value = 'Ban Biên Tập Vietjet';
        document.getElementById('news-thumbnail').value = 'images/tours/tour-phuquoc.jpg';
        document.getElementById('news-date').value = new Date().toISOString().split('T')[0];
        document.getElementById('news-status').value = 'PUBLISHED';
        document.getElementById('news-featured').checked = true;

        if (thumbPreview) thumbPreview.src = 'images/tours/tour-phuquoc.jpg';
    }

    modal.classList.add('show');
}
