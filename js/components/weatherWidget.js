/**
 * weatherWidget.js - Giao diện Widget & Modal Tra Cứu Thời Tiết 7 Ngày Tới (OpenWeatherMap)
 * 
 * Hiển thị:
 * 1. Tổng quan thời tiết theo thành phố
 * 2. Danh sách 7 ngày tới kèm nhiệt độ và biểu tượng thời tiết (OpenWeatherMap)
 * 3. Hỗ trợ điểm đến nhanh và xử lý lỗi không tìm thấy / timeout
 */
import { weatherService } from '../services/weatherService.js';

const POPULAR_DESTINATIONS = [
    { name: 'Hà Nội', query: 'Hanoi' },
    { name: 'TP. Hồ Chí Minh', query: 'Ho Chi Minh' },
    { name: 'Đà Nẵng', query: 'Da Nang' },
    { name: 'Phú Quốc', query: 'Phu Quoc' },
    { name: 'Nha Trang', query: 'Nha Trang' },
    { name: 'Bangkok', query: 'Bangkok' },
    { name: 'Singapore', query: 'Singapore' },
    { name: 'Tokyo', query: 'Tokyo' },
    { name: 'Seoul', query: 'Seoul' }
];

let weatherModalCreated = false;

/**
 * Khởi tạo Modal tra cứu thời tiết vào DOM
 */
export function initWeatherModal() {
    if (weatherModalCreated || document.getElementById('weather-search-modal')) return;

    const modalOverlay = document.createElement('div');
    modalOverlay.id = 'weather-search-modal';
    modalOverlay.className = 'weather-modal-backdrop d-none';
    modalOverlay.innerHTML = `
        <div class="weather-modal-card">
            <!-- Modal Header -->
            <div class="weather-modal-header">
                <div class="weather-modal-title">
                    <span class="weather-title-icon">🌤️</span>
                    <div>
                        <h3>Dự Báo Thời Tiết 7 Ngày Tới</h3>
                        <p>Nguồn cấp dữ liệu: <strong>OpenWeatherMap API</strong></p>
                    </div>
                </div>
                <button type="button" class="weather-modal-close" id="btn-close-weather-modal" title="Đóng">✕</button>
            </div>

            <!-- Search Form -->
            <form id="weather-search-form" class="weather-search-box">
                <input 
                    type="text" 
                    id="weather-city-input" 
                    class="weather-search-input" 
                    placeholder="Nhập tên thành phố (vd: Hà Nội, Đà Nẵng, Tokyo...)" 
                    autocomplete="off"
                    required
                />
                <button type="submit" class="btn btn-primary weather-search-btn" id="btn-weather-submit">
                    <span>Tra cứu 7 ngày</span>
                </button>
            </form>

            <!-- Popular Destinations Tags -->
            <div class="weather-quick-tags">
                <span class="quick-tags-label">Điểm đến phổ biến:</span>
                <div class="quick-tags-list">
                    ${POPULAR_DESTINATIONS.map(d => `
                        <button type="button" class="weather-tag-btn" data-city="${d.query}">${d.name}</button>
                    `).join('')}
                </div>
            </div>

            <!-- Content Area: 7-Day Forecast & Details -->
            <div id="weather-content-area" class="weather-content-area">
                <!-- Dữ liệu render động -->
            </div>
        </div>
    `;

    document.body.appendChild(modalOverlay);
    weatherModalCreated = true;

    // Sự kiện đóng modal
    document.getElementById('btn-close-weather-modal').addEventListener('click', closeWeatherModal);
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) closeWeatherModal();
    });

    // Sự kiện submit tìm kiếm
    const form = document.getElementById('weather-search-form');
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const city = document.getElementById('weather-city-input').value.trim();
        if (city) {
            await fetchAndRenderWeather(city);
        }
    });

    // Sự kiện chọn nhanh điểm đến
    document.querySelectorAll('.weather-tag-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            const city = btn.dataset.city;
            document.getElementById('weather-city-input').value = btn.textContent;
            await fetchAndRenderWeather(city);
        });
    });

    // ESC để đóng
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !modalOverlay.classList.contains('d-none')) {
            closeWeatherModal();
        }
    });
}

/**
 * Mở modal tra cứu thời tiết
 */
export async function openWeatherModal(defaultCity = 'Hà Nội') {
    initWeatherModal();
    const modal = document.getElementById('weather-search-modal');
    if (!modal) return;

    modal.classList.remove('d-none');
    document.body.style.overflow = 'hidden';

    const input = document.getElementById('weather-city-input');
    if (input) {
        input.value = defaultCity;
        input.focus();
    }

    await fetchAndRenderWeather(defaultCity);
}

/**
 * Đóng modal thời tiết
 */
export function closeWeatherModal() {
    const modal = document.getElementById('weather-search-modal');
    if (modal) {
        modal.classList.add('d-none');
        document.body.style.overflow = '';
    }
}

/**
 * Gọi API và hiển thị dự báo thời tiết 7 ngày tới
 */
export async function fetchAndRenderWeather(cityName) {
    const contentArea = document.getElementById('weather-content-area');
    if (!contentArea) return;

    // Trạng thái Loading
    contentArea.innerHTML = `
        <div class="weather-loading-box">
            <div class="weather-spinner"></div>
            <p>Đang tải dự báo thời tiết 7 ngày của <strong>${cityName}</strong> từ OpenWeatherMap...</p>
        </div>
    `;

    try {
        const data = await weatherService.get7DayForecast(cityName);
        const forecastDays = data.forecast || [];

        // Ngày đầu tiên (Hôm nay)
        const today = forecastDays[0] || {};

        // Render toàn bộ giao diện 7 ngày
        contentArea.innerHTML = `
            <div class="weather-result-wrapper animate-fadeIn">
                <!-- Khối tóm tắt thành phố & ngày hiện tại -->
                <div class="weather-summary-banner">
                    <div class="weather-summary-left">
                        <div class="weather-city-name">${data.city}</div>
                        <div class="weather-country-badge">
                            📍 ${data.country || 'Việt Nam'} • ${today.dayName || 'Hôm nay'}, ${today.displayDate || ''}
                        </div>
                    </div>
                    <div class="weather-summary-right">
                        <span class="weather-provider-pill" title="Nguồn cấp dữ liệu">
                            ⚡ ${data.provider || 'OpenWeatherMap'}
                        </span>
                    </div>
                </div>

                <!-- Tiêu đề danh sách 7 ngày -->
                <div class="weather-7day-header">
                    <h4>📅 Dự báo chi tiết 7 ngày tới</h4>
                    <span class="weather-7day-hint">Nhiệt độ ngày / đêm & biểu tượng thời tiết</span>
                </div>

                <!-- Lưới danh sách 7 ngày kèm nhiệt độ & biểu tượng thời tiết -->
                <div class="weather-7day-grid">
                    ${forecastDays.map((day, idx) => `
                        <div class="weather-day-card ${idx === 0 ? 'today-highlight' : ''}">
                            <div class="day-card-header">
                                <span class="day-name">${day.dayName}</span>
                                <span class="day-date">${day.displayDate}</span>
                            </div>

                            <div class="day-card-icon-box">
                                ${day.iconUrl ? `
                                    <img src="${day.iconUrl}" alt="${day.description}" class="day-weather-img" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline';" />
                                    <span class="day-weather-emoji" style="display:none;">${day.iconEmoji}</span>
                                ` : `
                                    <span class="day-weather-emoji">${day.iconEmoji}</span>
                                `}
                            </div>

                            <div class="day-card-temp">
                                <span class="temp-high" title="Nhiệt độ cao nhất">${Math.round(day.tempMax)}°</span>
                                <span class="temp-sep">/</span>
                                <span class="temp-low" title="Nhiệt độ thấp nhất">${Math.round(day.tempMin)}°C</span>
                            </div>

                            <div class="day-card-desc" title="${day.description}">
                                ${day.description}
                            </div>

                            ${day.pop !== undefined && day.pop > 0 ? `
                                <div class="day-card-pop" title="Xác suất có mưa">
                                    💧 ${day.pop}%
                                </div>
                            ` : `
                                <div class="day-card-pop" style="opacity: 0.4;">
                                    💧 0%
                                </div>
                            `}
                        </div>
                    `).join('')}
                </div>

                <!-- Chú thích chân trang -->
                <div class="weather-footer-note">
                    <small>Dữ liệu đồng bộ qua OpenWeatherMap • Nhiệt độ đơn vị độ C (°C)</small>
                </div>
            </div>
        `;
    } catch (err) {
        // Xử lý lỗi không tìm thấy / timeout
        const isTimeout = err.message.includes('quá chậm') || err.message.includes('Timeout');
        const isNotFound = err.message.includes('Không tìm thấy');

        contentArea.innerHTML = `
            <div class="weather-error-card animate-fadeIn">
                <div class="weather-error-icon">${isTimeout ? '⏳' : isNotFound ? '🔍' : '⚠️'}</div>
                <div class="weather-error-title">${isTimeout ? 'Quá Thời Gian Chờ (Timeout)' : isNotFound ? 'Không Tìm Thấy Thành Phố' : 'Lỗi Nạp Dữ Liệu Thời Tiết'}</div>
                <div class="weather-error-msg">${err.message}</div>
                <button type="button" class="btn btn-outline btn-sm weather-retry-btn" id="btn-weather-retry">
                    🔄 Thử lại
                </button>
            </div>
        `;

        document.getElementById('btn-weather-retry')?.addEventListener('click', () => {
            fetchAndRenderWeather(cityName);
        });
    }
}

/**
 * Helper: Render thời tiết nhỏ gọn tại một điểm đến
 */
export async function renderCompactDestinationWeather(containerId, destinationCity) {
    const el = typeof containerId === 'string' ? document.getElementById(containerId) : containerId;
    if (!el || !destinationCity) return;

    el.innerHTML = `
        <div class="weather-compact-loading">
            <span class="spinner-small"></span> Đang nạp thời tiết tại ${destinationCity}...
        </div>
    `;

    try {
        const data = await weatherService.get7DayForecast(destinationCity);
        const today = (data.forecast && data.forecast[0]) || {};

        el.innerHTML = `
            <div class="weather-compact-box" title="Dự báo 7 ngày tại ${data.city}. Nhấp để xem chi tiết.">
                ${today.iconUrl ? `
                    <img src="${today.iconUrl}" alt="${today.description}" style="width: 36px; height: 36px;" />
                ` : `
                    <span class="compact-icon">${today.iconEmoji || '🌤️'}</span>
                `}
                <div class="compact-info">
                    <div class="compact-title">Dự báo tại <strong>${data.city}</strong>:</div>
                    <div class="compact-summary">
                        <span class="compact-temp">${today.tempMax}° / ${today.tempMin}°C</span>
                        <span class="compact-sep">•</span>
                        <span class="compact-desc">${today.description}</span>
                    </div>
                </div>
                <button type="button" class="compact-view-btn" id="btn-view-weather-${destinationCity.replace(/\s+/g, '')}">
                    Xem 7 ngày ↗
                </button>
            </div>
        `;

        document.getElementById(`btn-view-weather-${destinationCity.replace(/\s+/g, '')}`)?.addEventListener('click', () => {
            openWeatherModal(destinationCity);
        });
    } catch (err) {
        el.innerHTML = `
            <div class="weather-compact-fallback">
                <span>🌤️ Thời tiết 7 ngày tại ${destinationCity}:</span>
                <button type="button" class="compact-view-btn" id="btn-fallback-weather-${destinationCity.replace(/\s+/g, '')}">
                    Xem dự báo ↗
                </button>
            </div>
        `;
        document.getElementById(`btn-fallback-weather-${destinationCity.replace(/\s+/g, '')}`)?.addEventListener('click', () => {
            openWeatherModal(destinationCity);
        });
    }
}
