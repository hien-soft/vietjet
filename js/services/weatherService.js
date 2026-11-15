/**
 * weatherService.js - Tầng dịch vụ quản lý dữ liệu thời tiết (OpenWeatherMap & Open-Meteo)
 * 
 * Tính năng:
 * 1. get7DayForecast(cityName): Lấy dự báo 7 ngày tới qua Backend API OpenWeatherMap (đọc key từ .env)
 * 2. getWeather(cityName): Lấy thời tiết hiện tại
 * 3. Hỗ trợ Timeout và Cache bộ nhớ 10 phút
 * 4. Tự động chuyển đổi Fallback mượt mà nếu Backend chưa bật
 */

const BACKEND_BASE_URL = 'http://localhost:3000/api/weather';
const TIMEOUT_MS = 7000;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 phút

// Bộ nhớ đệm RAM
const weatherCache = new Map();

// Bảng giải mã thời tiết WMO cho Open-Meteo fallback
const WMO_MAP = {
    0: { description: 'Trời quang đãng, nắng đẹp', icon: '☀️' },
    1: { description: 'Phần lớn trời quang, nắng nhẹ', icon: '🌤️' },
    2: { description: 'Mây rải rác', icon: '⛅' },
    3: { description: 'Trời nhiều mây, u ám', icon: '☁️' },
    45: { description: 'Có sương mù', icon: '🌫️' },
    48: { description: 'Sương mù đóng băng', icon: '🌫️' },
    51: { description: 'Mưa phùn nhẹ', icon: '🌦️' },
    53: { description: 'Mưa phùn vừa', icon: '🌦️' },
    55: { description: 'Mưa phùn dày hạt', icon: '🌧️' },
    61: { description: 'Mưa nhỏ rải rác', icon: '🌧️' },
    63: { description: 'Mưa vừa', icon: '🌧️' },
    65: { description: 'Mưa to diện rộng', icon: '🌧️' },
    71: { description: 'Có tuyết rơi nhẹ', icon: '🌨️' },
    75: { description: 'Tuyết rơi dày đặc', icon: '❄️' },
    80: { description: 'Mưa rào nhẹ', icon: '🌦️' },
    81: { description: 'Mưa rào vừa', icon: '🌧️' },
    82: { description: 'Mưa rào rất to', icon: '⛈️' },
    95: { description: 'Dông bão kèm sấm sét', icon: '⛈️' }
};

function getVietnameseDayName(dateObj, isFirstDay = false) {
    if (isFirstDay) return 'Hôm nay';
    const dayNames = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    return dayNames[dateObj.getDay()];
}

function formatShortDate(dateObj) {
    const d = String(dateObj.getDate()).padStart(2, '0');
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    return `${d}/${m}`;
}

export const weatherService = {
    /**
     * LẤY DỰ BÁO THỜI TIẾT 7 NGÀY TỚI (Ưu tiên OpenWeatherMap qua Backend API)
     * @param {string} cityName Tên thành phố (vd: "Hà Nội", "Đà Nẵng", "Tokyo")
     * @returns {Promise<Object>} Danh sách 7 ngày kèm nhiệt độ, icon, mô tả
     */
    async get7DayForecast(cityName) {
        if (!cityName || !cityName.trim()) {
            throw new Error('Vui lòng nhập tên thành phố cần tra cứu.');
        }

        const normalizedCity = cityName.trim();
        const cacheKey = `forecast_${normalizedCity.toLowerCase()}`;

        // 1. Kiểm tra Cache
        const cached = weatherCache.get(cacheKey);
        if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
            console.log(`⚡ [WeatherService] Lấy dự báo 7 ngày từ cache cho: "${normalizedCity}"`);
            return { ...cached.data, isCached: true };
        }

        let result = null;

        // 2. Gọi Backend API OpenWeatherMap (đọc OPENWEATHER_API_KEY từ file .env)
        try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 3500);

            const res = await fetch(`${BACKEND_BASE_URL}/forecast?city=${encodeURIComponent(normalizedCity)}&days=7`, {
                signal: controller.signal
            });
            clearTimeout(timer);

            if (res.ok) {
                const data = await res.json();
                if (data.success && Array.isArray(data.forecast) && data.forecast.length > 0) {
                    result = data;
                    console.log(`✅ [WeatherService] Nhận dự báo 7 ngày từ OpenWeatherMap Backend cho: "${normalizedCity}"`);
                }
            } else if (res.status === 404) {
                const errData = await res.json();
                throw new Error(errData.message || `Không tìm thấy thành phố "${normalizedCity}".`);
            } else if (res.status === 504) {
                const errData = await res.json();
                throw new Error(errData.message || 'Máy chủ phản hồi quá chậm (Timeout).');
            }
        } catch (backendErr) {
            if (backendErr.message.includes('Không tìm thấy') || backendErr.message.includes('quá chậm')) {
                throw backendErr;
            }
            // Backend chưa chạy, tiếp tục sang client fallback
        }

        // 3. Fallback Client-Side nếu Backend chưa được bật (Pure Frontend mode)
        if (!result) {
            result = await this.fetchDirect7DayForecast(normalizedCity);
        }

        // 4. Lưu Cache
        weatherCache.set(cacheKey, {
            data: result,
            timestamp: Date.now()
        });

        return result;
    },

    /**
     * Fallback dự báo 7 ngày trực tiếp từ Client (Open-Meteo Daily Forecast)
     */
    async fetchDirect7DayForecast(cityName) {
        // Geocoding
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=1&language=vi&format=json`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

        let geoRes;
        try {
            geoRes = await fetch(geoUrl, { signal: controller.signal });
        } catch (e) {
            throw new Error('Dịch vụ thời tiết phản hồi quá chậm (Timeout). Vui lòng thử lại!');
        } finally {
            clearTimeout(timer);
        }

        if (!geoRes.ok) throw new Error('Không thể kết nối đến máy chủ định vị địa lý.');
        const geoData = await geoRes.json();

        if (!geoData.results || geoData.results.length === 0) {
            throw new Error(`Không tìm thấy thành phố "${cityName}". Vui lòng kiểm tra lại chính tả hoặc thử tên không dấu.`);
        }

        const place = geoData.results[0];
        const { name, country, latitude, longitude } = place;

        // Daily Forecast 7 ngày
        const dailyUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=auto`;
        const fcRes = await fetch(dailyUrl);
        if (!fcRes.ok) throw new Error('Không thể lấy dự báo 7 ngày.');
        const fcData = await fcRes.json();

        const daily = fcData.daily;
        if (!daily || !daily.time) throw new Error('Dữ liệu dự báo không khả dụng.');

        const forecast = daily.time.slice(0, 7).map((dateStr, idx) => {
            const dateObj = new Date(dateStr);
            const code = daily.weather_code[idx];
            const info = WMO_MAP[code] || { description: 'Thời tiết ổn định', icon: '🌤️' };
            const minT = Math.round(daily.temperature_2m_min[idx] * 10) / 10;
            const maxT = Math.round(daily.temperature_2m_max[idx] * 10) / 10;
            const avgT = Math.round(((minT + maxT) / 2) * 10) / 10;

            return {
                dayIndex: idx + 1,
                date: dateStr,
                displayDate: formatShortDate(dateObj),
                dayName: getVietnameseDayName(dateObj, idx === 0),
                temp: avgT,
                tempMin: minT,
                tempMax: maxT,
                pop: daily.precipitation_probability_max ? daily.precipitation_probability_max[idx] : 0,
                description: info.description,
                iconCode: 'wmo_' + code,
                iconUrl: '',
                iconEmoji: info.icon
            };
        });

        return {
            success: true,
            city: name,
            country: country || 'Quốc tế',
            coordinates: { latitude, longitude },
            provider: 'Client Fallback (Open-Meteo 7-Day)',
            daysCount: forecast.length,
            forecast: forecast,
            updatedAt: new Date().toISOString()
        };
    },

    /**
     * Tra cứu thời tiết hiện tại
     */
    async getWeather(cityName) {
        if (!cityName || !cityName.trim()) {
            throw new Error('Vui lòng nhập tên thành phố cần tra cứu.');
        }

        const normalizedCity = cityName.trim();
        const cacheKey = `current_${normalizedCity.toLowerCase()}`;

        const cached = weatherCache.get(cacheKey);
        if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
            return { ...cached.data, isCached: true };
        }

        let resultData = null;

        try {
            const backendController = new AbortController();
            const backendTimer = setTimeout(() => backendController.abort(), 2000);

            const backendRes = await fetch(`${BACKEND_BASE_URL}?city=${encodeURIComponent(normalizedCity)}`, {
                signal: backendController.signal
            });
            clearTimeout(backendTimer);

            if (backendRes.ok) {
                const data = await backendRes.json();
                if (data.success) {
                    resultData = { ...data, provider: 'Backend API' };
                }
            } else if (backendRes.status === 404) {
                const errorData = await backendRes.json();
                throw new Error(errorData.message || `Không tìm thấy thành phố "${normalizedCity}".`);
            }
        } catch (backendErr) {
            if (backendErr.message.includes('Không tìm thấy') || backendErr.message.includes('quá chậm')) {
                throw backendErr;
            }
        }

        if (!resultData) {
            resultData = await this.fetchDirectCurrentWeather(normalizedCity);
        }

        weatherCache.set(cacheKey, {
            data: resultData,
            timestamp: Date.now()
        });

        return resultData;
    },

    /**
     * Lấy thời tiết hiện tại trực tiếp từ Open-Meteo
     */
    async fetchDirectCurrentWeather(cityName) {
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=1&language=vi&format=json`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

        let geoRes;
        try {
            geoRes = await fetch(geoUrl, { signal: controller.signal });
        } catch (err) {
            throw new Error('Dịch vụ thời tiết phản hồi quá chậm (Timeout). Vui lòng thử lại!');
        } finally {
            clearTimeout(timer);
        }

        if (!geoRes.ok) throw new Error(`Máy chủ địa chỉ trả về mã lỗi HTTP ${geoRes.status}`);
        const geoData = await geoRes.json();

        if (!geoData.results || geoData.results.length === 0) {
            throw new Error(`Không tìm thấy thành phố "${cityName}". Vui lòng thử kiểm tra lại chính tả hoặc thử tên không dấu.`);
        }

        const place = geoData.results[0];
        const { name, country, latitude, longitude, admin1 } = place;

        const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m&timezone=auto`;
        const forecastRes = await fetch(forecastUrl);
        if (!forecastRes.ok) throw new Error('Không thể nạp dữ liệu thời tiết.');
        const forecastData = await forecastRes.json();

        const current = forecastData.current;
        const info = WMO_MAP[current.weather_code] || { description: 'Thời tiết ổn định', icon: '🌤️' };

        return {
            success: true,
            city: name,
            province: admin1 || null,
            country: country || 'Quốc tế',
            coordinates: { latitude, longitude },
            temperature: Math.round(current.temperature_2m * 10) / 10,
            apparentTemperature: Math.round(current.apparent_temperature * 10) / 10,
            humidity: current.relative_humidity_2m,
            windSpeed: Math.round(current.wind_speed_10m * 10) / 10,
            weatherCode: current.weather_code,
            description: info.description,
            icon: info.icon,
            isDay: current.is_day === 1,
            provider: 'Client-Direct (Open-Meteo)',
            updatedAt: current.time
        };
    }
};
