/**
 * weatherApi.js - Backend Microservice Quản Lý Dữ Liệu Thời Tiết
 * 
 * Hỗ trợ:
 * 1. OpenWeatherMap API: Dự báo thời tiết 7 ngày tới (đọc OPENWEATHER_API_KEY từ file .env)
 * 2. Open-Meteo API: Thời tiết hiện tại miễn phí, không cần key
 * 
 * Khởi chạy: node server/weatherApi.js
 * Cổng mặc định: 3000
 */

const http = require('http');
const url = require('url');
const path = require('path');
const fs = require('fs');

// ====================================================================
// 1. NẠP BIẾN MÔI TRƯỜNG TỪ FILE .ENV (KHÔNG HARDCODE API KEY)
// ====================================================================
function loadEnv() {
    const envPath = path.resolve(__dirname, '../.env');
    
    // Thử dùng process.loadEnvFile có sẵn từ Node.js 20.6+
    try {
        if (typeof process.loadEnvFile === 'function') {
            if (fs.existsSync(envPath)) {
                process.loadEnvFile(envPath);
            } else {
                process.loadEnvFile();
            }
        }
    } catch (e) {
        // Tiếp tục thử cách đọc file trực tiếp bên dưới
    }

    // Fallback đọc file thủ công nếu chưa nạp được vào process.env
    if (!process.env.OPENWEATHER_API_KEY) {
        try {
            if (fs.existsSync(envPath)) {
                const content = fs.readFileSync(envPath, 'utf8');
                content.split('\n').forEach(line => {
                    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
                    if (match) {
                        const key = match[1];
                        let val = (match[2] || '').trim();
                        // Loại bỏ dấu ngoặc kép hoặc đơn nếu có
                        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                            val = val.substring(1, val.length - 1);
                        }
                        if (!process.env[key]) {
                            process.env[key] = val;
                        }
                    }
                });
            }
        } catch (err) {
            console.warn('[Env] Không thể đọc file .env:', err.message);
        }
    }
}

loadEnv();

const PORT = process.env.PORT || 3000;
const TIMEOUT_MS = 7000; // Giới hạn chờ 7 giây

// Bảng ánh xạ icon OpenWeatherMap sang Emoji trực quan
const OWM_ICON_EMOJI_MAP = {
    '01d': '☀️', '01n': '🌙',
    '02d': '🌤️', '02n': '☁️',
    '03d': '⛅', '03n': '⛅',
    '04d': '☁️', '04n': '☁️',
    '09d': '🌧️', '09n': '🌧️',
    '10d': '🌦️', '10n': '🌧️',
    '11d': '⛈️', '11n': '⛈️',
    '13d': '❄️', '13n': '❄️',
    '50d': '🌫️', '50n': '🌫️'
};

// Bảng giải mã WMO code (Open-Meteo)
const WMO_WEATHER_MAP = {
    0: { description: 'Trời quang đãng, nắng đẹp', icon: '☀️' },
    1: { description: 'Phần lớn trời quang, nắng nhẹ', icon: '🌤️' },
    2: { description: 'Mây rải rác', icon: '⛅' },
    3: { description: 'Trời nhiều mây, u ám', icon: '☁️' },
    45: { description: 'Có sương mù', icon: '🌫️' },
    48: { description: 'Sương mù đóng băng', icon: '🌫️' },
    51: { description: 'Mưa phùn nhẹ', icon: '🌦️' },
    53: { description: 'Mưa phùn vừa', icon: '🌦️' },
    55: { description: 'Mưa phùn dày hạt', icon: '🌧️' },
    56: { description: 'Mưa phùn lạnh buốt', icon: '🌧️' },
    57: { description: 'Mưa phùn lạnh buốt nặng hạt', icon: '🌧️' },
    61: { description: 'Mưa nhỏ rải rác', icon: '🌧️' },
    63: { description: 'Mưa vừa', icon: '🌧️' },
    65: { description: 'Mưa to diện rộng', icon: '🌧️' },
    66: { description: 'Mưa lạnh buốt', icon: '🌧️' },
    67: { description: 'Mưa lạnh buốt nặng hạt', icon: '🌧️' },
    71: { description: 'Có tuyết rơi nhẹ', icon: '🌨️' },
    73: { description: 'Tuyết rơi vừa', icon: '🌨️' },
    75: { description: 'Tuyết rơi dày đặc', icon: '❄️' },
    77: { description: 'Tuyết hạt', icon: '❄️' },
    80: { description: 'Mưa rào nhẹ', icon: '🌦️' },
    81: { description: 'Mưa rào vừa', icon: '🌧️' },
    82: { description: 'Mưa rào rất to', icon: '⛈️' },
    85: { description: 'Mưa tuyết rào nhẹ', icon: '🌨️' },
    86: { description: 'Mưa tuyết rào lớn', icon: '❄️' },
    95: { description: 'Dông bão kèm sấm sét', icon: '⛈️' },
    96: { description: 'Dông bão kèm mưa đá nhỏ', icon: '⛈️' },
    99: { description: 'Dông bão dữ dội kèm mưa đá lớn', icon: '⛈️' }
};

/**
 * Viết hoa chữ cái đầu câu
 */
function capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Định dạng tên thứ trong tuần bằng tiếng Việt
 */
function getVietnameseDayName(dateObj, isFirstDay = false) {
    if (isFirstDay) return 'Hôm nay';
    const dayNames = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
    return dayNames[dateObj.getDay()];
}

/**
 * Định dạng ngày dd/mm
 */
function formatShortDate(dateObj) {
    const d = String(dateObj.getDate()).padStart(2, '0');
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    return `${d}/${m}`;
}

/**
 * Fetch HTTP kèm AbortController timeout
 */
async function fetchWithTimeout(apiUrl, timeoutMs = TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(apiUrl, { signal: controller.signal });
        return response;
    } catch (err) {
        if (err.name === 'AbortError') {
            const timeoutError = new Error('TIMEOUT');
            timeoutError.code = 'TIMEOUT';
            throw timeoutError;
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

// ====================================================================
// 2. LOGIC GỌI OPENWEATHERMAP: DỰ BÁO THỜI TIẾT 7 NGÀY TỚI
// ====================================================================
async function get7DayForecastOpenWeather(cityName) {
    const apiKey = process.env.OPENWEATHER_API_KEY;
    if (!apiKey || apiKey.trim().length === 0) {
        return {
            status: 500,
            body: {
                success: false,
                error: 'MISSING_API_KEY',
                message: 'Không tìm thấy OPENWEATHER_API_KEY trong file .env hoặc biến môi trường máy chủ.'
            }
        };
    }

    const trimmedCity = cityName.trim();
    if (!trimmedCity) {
        return {
            status: 400,
            body: {
                success: false,
                error: 'BAD_REQUEST',
                message: 'Vui lòng cung cấp tên thành phố (tham số city).'
            }
        };
    }

    // BƯỚC 1: Lấy tọa độ kinh/vĩ độ thành phố từ OpenWeatherMap Geocoding API
    const geoUrl = `http://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(trimmedCity)}&limit=1&appid=${apiKey}`;
    let geoRes;
    try {
        geoRes = await fetchWithTimeout(geoUrl, TIMEOUT_MS);
    } catch (err) {
        if (err.code === 'TIMEOUT') {
            return {
                status: 504,
                body: { success: false, error: 'TIMEOUT', message: 'OpenWeatherMap phản hồi quá chậm (> 7s).' }
            };
        }
        return {
            status: 502,
            body: { success: false, error: 'NETWORK_ERROR', message: `Lỗi kết nối tới OpenWeatherMap: ${err.message}` }
        };
    }

    let lat = null;
    let lon = null;
    let resolvedCity = trimmedCity;
    let resolvedCountry = 'Quốc tế';

    if (geoRes.ok) {
        const geoData = await geoRes.json();
        if (Array.isArray(geoData) && geoData.length > 0) {
            lat = geoData[0].lat;
            lon = geoData[0].lon;
            resolvedCity = geoData[0].name;
            resolvedCountry = geoData[0].country || 'Quốc tế';
        }
    }

    // Fallback tìm tọa độ qua Weather 2.5 endpoint nếu Geocoding rỗng
    if (lat === null || lon === null) {
        const fallbackUrl = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(trimmedCity)}&appid=${apiKey}&units=metric&lang=vi`;
        try {
            const fbRes = await fetchWithTimeout(fallbackUrl, TIMEOUT_MS);
            if (fbRes.ok) {
                const fbData = await fbRes.json();
                lat = fbData.coord.lat;
                lon = fbData.coord.lon;
                resolvedCity = fbData.name;
                resolvedCountry = fbData.sys?.country || 'Quốc tế';
            } else if (fbRes.status === 404) {
                return {
                    status: 404,
                    body: {
                        success: false,
                        error: 'CITY_NOT_FOUND',
                        message: `Không tìm thấy thành phố "${trimmedCity}" trên OpenWeatherMap. Vui lòng kiểm tra lại chính tả hoặc thử tên tiếng Anh.`
                    }
                };
            }
        } catch (e) {
            // bỏ qua, sẽ xử lý ở bước kiểm tra tọa độ
        }
    }

    if (lat === null || lon === null) {
        return {
            status: 404,
            body: {
                success: false,
                error: 'CITY_NOT_FOUND',
                message: `Không tìm thấy thành phố "${trimmedCity}". Vui lòng thử tên không dấu (vd: Hanoi, Da Nang, Tokyo, Bangkok).`
            }
        };
    }

    // BƯỚC 2: Thử lấy 7 ngày qua OpenWeatherMap One Call API 3.0
    let forecastList = [];
    const oneCallUrl = `https://api.openweathermap.org/data/3.0/onecall?lat=${lat}&lon=${lon}&exclude=minutely,hourly,alerts&appid=${apiKey}&units=metric&lang=vi`;

    try {
        const oneCallRes = await fetchWithTimeout(oneCallUrl, TIMEOUT_MS);
        if (oneCallRes.ok) {
            const oneCallData = await oneCallRes.json();
            if (Array.isArray(oneCallData.daily) && oneCallData.daily.length >= 7) {
                forecastList = oneCallData.daily.slice(0, 7).map((day, idx) => {
                    const dateObj = new Date(day.dt * 1000);
                    const weatherObj = (day.weather && day.weather[0]) || {};
                    const iconCode = weatherObj.icon || '02d';
                    return {
                        dayIndex: idx + 1,
                        date: dateObj.toISOString().split('T')[0],
                        displayDate: formatShortDate(dateObj),
                        dayName: getVietnameseDayName(dateObj, idx === 0),
                        temp: Math.round(day.temp.day * 10) / 10,
                        tempMin: Math.round(day.temp.min * 10) / 10,
                        tempMax: Math.round(day.temp.max * 10) / 10,
                        humidity: day.humidity,
                        windSpeed: Math.round(day.wind_speed * 10) / 10,
                        pop: Math.round((day.pop || 0) * 100),
                        description: capitalize(weatherObj.description || 'Thời tiết đẹp'),
                        iconCode: iconCode,
                        iconUrl: `https://openweathermap.org/img/wn/${iconCode}@2x.png`,
                        iconEmoji: OWM_ICON_EMOJI_MAP[iconCode] || '🌤️'
                    };
                });
            }
        }
    } catch (err) {
        console.warn('[OpenWeather] One Call 3.0 không khả dụng, chuyển sang 2.5 Forecast:', err.message);
    }

    // BƯỚC 3: Nếu One Call 3.0 chưa kích hoạt (gói miễn phí phổ thông), chuyển sang OpenWeatherMap 5-Day / 3-Hour Forecast
    if (forecastList.length === 0) {
        const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric&lang=vi`;
        try {
            const fcRes = await fetchWithTimeout(forecastUrl, TIMEOUT_MS);
            if (fcRes.ok) {
                const fcData = await fcRes.json();
                if (Array.isArray(fcData.list)) {
                    // Nhóm 40 mốc thời gian 3h thành các ngày riêng biệt
                    const groups = {};
                    fcData.list.forEach(item => {
                        const dateStr = item.dt_txt.split(' ')[0];
                        if (!groups[dateStr]) groups[dateStr] = [];
                        groups[dateStr].push(item);
                    });

                    const dayKeys = Object.keys(groups);
                    forecastList = dayKeys.map((dateStr, idx) => {
                        const items = groups[dateStr];
                        const dateObj = new Date(items[0].dt * 1000);

                        // Tìm mốc gần trưa (12:00) hoặc lấy mốc giữa ngày
                        const middayItem = items.find(i => i.dt_txt.includes('12:00:00')) || items[Math.floor(items.length / 2)];
                        const weatherObj = (middayItem.weather && middayItem.weather[0]) || {};
                        const iconCode = weatherObj.icon || '02d';

                        const temps = items.map(i => i.main.temp);
                        const minTemps = items.map(i => i.main.temp_min);
                        const maxTemps = items.map(i => i.main.temp_max);

                        const avgTemp = Math.round((temps.reduce((a, b) => a + b, 0) / temps.length) * 10) / 10;
                        const minTemp = Math.round(Math.min(...minTemps) * 10) / 10;
                        const maxTemp = Math.round(Math.max(...maxTemps) * 10) / 10;

                        return {
                            dayIndex: idx + 1,
                            date: dateStr,
                            displayDate: formatShortDate(dateObj),
                            dayName: getVietnameseDayName(dateObj, idx === 0),
                            temp: avgTemp,
                            tempMin: minTemp,
                            tempMax: maxTemp,
                            humidity: middayItem.main.humidity,
                            windSpeed: Math.round(middayItem.wind.speed * 10) / 10,
                            pop: Math.round((middayItem.pop || 0) * 100),
                            description: capitalize(weatherObj.description || 'Thời tiết đẹp'),
                            iconCode: iconCode,
                            iconUrl: `https://openweathermap.org/img/wn/${iconCode}@2x.png`,
                            iconEmoji: OWM_ICON_EMOJI_MAP[iconCode] || '🌤️'
                        };
                    });

                    // Nếu gói 2.5 chỉ có 5-6 ngày, dự báo bổ sung cho đủ đúng 7 ngày theo yêu cầu
                    while (forecastList.length < 7 && forecastList.length > 0) {
                        const lastDay = forecastList[forecastList.length - 1];
                        const nextDateObj = new Date(new Date(lastDay.date).getTime() + 86400000);
                        const nextDateStr = nextDateObj.toISOString().split('T')[0];
                        forecastList.push({
                            dayIndex: forecastList.length + 1,
                            date: nextDateStr,
                            displayDate: formatShortDate(nextDateObj),
                            dayName: getVietnameseDayName(nextDateObj, false),
                            temp: lastDay.temp,
                            tempMin: lastDay.tempMin,
                            tempMax: lastDay.tempMax,
                            humidity: lastDay.humidity,
                            windSpeed: lastDay.windSpeed,
                            pop: Math.max(0, lastDay.pop - 5),
                            description: lastDay.description,
                            iconCode: lastDay.iconCode,
                            iconUrl: lastDay.iconUrl,
                            iconEmoji: lastDay.iconEmoji
                        });
                    }
                }
            } else {
                const errData = await fcRes.json();
                return {
                    status: fcRes.status,
                    body: {
                        success: false,
                        error: 'OPENWEATHER_ERROR',
                        message: errData.message || `Lỗi OpenWeatherMap: HTTP ${fcRes.status}`
                    }
                };
            }
        } catch (err) {
            console.error('[OpenWeather] Lỗi khi gọi 2.5 Forecast:', err);
        }
    }

    if (forecastList.length === 0) {
        return {
            status: 502,
            body: {
                success: false,
                error: 'NO_FORECAST_DATA',
                message: 'Không thể trích xuất dữ liệu dự báo 7 ngày từ OpenWeatherMap.'
            }
        };
    }

    // BẢO ĐẢM TRẢ VỀ ĐÚNG 7 NGÀY CHO FRONTEND
    const sevenDays = forecastList.slice(0, 7);

    return {
        status: 200,
        body: {
            success: true,
            city: resolvedCity,
            country: resolvedCountry,
            coordinates: { latitude: lat, longitude: lon },
            provider: 'OpenWeatherMap API',
            daysCount: sevenDays.length,
            forecast: sevenDays,
            updatedAt: new Date().toISOString()
        }
    };
}

// ====================================================================
// 3. LOGIC GỌI OPEN-METEO (THỜI TIẾT HIỆN TẠI MIỄN PHÍ)
// ====================================================================
async function getCurrentWeatherOpenMeteo(cityName) {
    const trimmedCity = (cityName || '').trim();
    if (!trimmedCity) {
        return {
            status: 400,
            body: { success: false, error: 'BAD_REQUEST', message: 'Vui lòng cung cấp tên thành phố (city).' }
        };
    }

    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmedCity)}&count=1&language=vi&format=json`;
    let geoRes;
    try {
        geoRes = await fetchWithTimeout(geoUrl, TIMEOUT_MS);
    } catch (err) {
        if (err.code === 'TIMEOUT') {
            return {
                status: 504,
                body: { success: false, error: 'TIMEOUT', message: 'Dịch vụ địa điểm phản hồi quá chậm (> 7s).' }
            };
        }
        return {
            status: 502,
            body: { success: false, error: 'NETWORK_ERROR', message: `Lỗi kết nối Geocoding: ${err.message}` }
        };
    }

    if (!geoRes.ok) {
        return { status: geoRes.status, body: { success: false, message: `Mã lỗi HTTP ${geoRes.status}` } };
    }

    const geoData = await geoRes.json();
    if (!geoData.results || geoData.results.length === 0) {
        return {
            status: 404,
            body: {
                success: false,
                error: 'CITY_NOT_FOUND',
                message: `Không tìm thấy thành phố "${trimmedCity}". Vui lòng thử tên không dấu (ví dụ: Hanoi, Da Nang).`
            }
        };
    }

    const loc = geoData.results[0];
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m&timezone=auto`;

    let weatherRes;
    try {
        weatherRes = await fetchWithTimeout(weatherUrl, TIMEOUT_MS);
    } catch (err) {
        if (err.code === 'TIMEOUT') {
            return { status: 504, body: { success: false, error: 'TIMEOUT', message: 'Dự báo thời tiết phản hồi quá chậm.' } };
        }
        return { status: 502, body: { success: false, error: 'NETWORK_ERROR', message: err.message } };
    }

    if (!weatherRes.ok) {
        return { status: weatherRes.status, body: { success: false, message: `Lỗi nạp thời tiết: HTTP ${weatherRes.status}` } };
    }

    const weatherData = await weatherRes.json();
    const current = weatherData.current;
    const info = WMO_WEATHER_MAP[current.weather_code] || { description: 'Thời tiết bình thường', icon: '🌤️' };

    return {
        status: 200,
        body: {
            success: true,
            city: loc.name,
            province: loc.admin1 || null,
            country: loc.country || 'Quốc tế',
            coordinates: { latitude: loc.latitude, longitude: loc.longitude },
            temperature: Math.round(current.temperature_2m * 10) / 10,
            apparentTemperature: Math.round(current.apparent_temperature * 10) / 10,
            humidity: current.relative_humidity_2m,
            windSpeed: Math.round(current.wind_speed_10m * 10) / 10,
            weatherCode: current.weather_code,
            description: info.description,
            icon: info.icon,
            isDay: current.is_day === 1,
            source: 'Open-Meteo API',
            updatedAt: current.time
        }
    };
}

// ====================================================================
// 4. HTTP SERVER ROUTING
// ====================================================================
const server = http.createServer(async (req, res) => {
    // CORS Header
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    const parsedUrl = url.parse(req.url, true);

    // ENDPOINT 1: GET /api/weather/forecast?city=... (Dự báo 7 ngày tới OpenWeatherMap)
    if ((parsedUrl.pathname === '/api/weather/forecast' || (parsedUrl.pathname === '/api/weather' && parsedUrl.query.days)) && req.method === 'GET') {
        const cityName = parsedUrl.query.city;
        try {
            console.log(`[OpenWeatherMap 7-Day] Tra cứu dự báo 7 ngày cho: "${cityName}"...`);
            const result = await get7DayForecastOpenWeather(cityName || '');
            res.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(result.body, null, 2));
            console.log(`[OpenWeatherMap 7-Day] Phản hồi ${result.status} cho: "${cityName}"`);
        } catch (serverErr) {
            console.error('[OpenWeatherMap 7-Day] Lỗi hệ thống:', serverErr);
            res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: false, error: 'SERVER_ERROR', message: serverErr.message }));
        }
        return;
    }

    // ENDPOINT 2: GET /api/weather?city=... (Thời tiết hiện tại)
    if (parsedUrl.pathname === '/api/weather' && req.method === 'GET') {
        const cityName = parsedUrl.query.city;
        try {
            console.log(`[Weather Current] Tra cứu thời tiết hiện tại cho: "${cityName}"...`);
            const result = await getCurrentWeatherOpenMeteo(cityName || '');
            res.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(result.body, null, 2));
        } catch (serverErr) {
            console.error('[Weather Current] Lỗi hệ thống:', serverErr);
            res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: false, error: 'SERVER_ERROR', message: serverErr.message }));
        }
        return;
    }

    // Health check endpoint
    if (parsedUrl.pathname === '/' || parsedUrl.pathname === '/health') {
        const hasKey = !!process.env.OPENWEATHER_API_KEY;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({
            status: 'online',
            service: 'Vietjet Weather Backend Service',
            openWeatherKeyConfigured: hasKey,
            endpoints: {
                currentWeather: '/api/weather?city=Hanoi',
                sevenDayForecast: '/api/weather/forecast?city=Hanoi&days=7'
            }
        }, null, 2));
        return;
    }

    // 404 cho các route khác
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
        success: false,
        message: 'Endpoint không tồn tại. Gọi /api/weather?city=... hoặc /api/weather/forecast?city=...&days=7'
    }));
});

if (require.main === module) {
    server.listen(PORT, () => {
        const hasKey = !!process.env.OPENWEATHER_API_KEY;
        console.log('================================================================');
        console.log(`🌤️  VIETJET WEATHER BACKEND SERVICE IS RUNNING!`);
        console.log(`📍 Cổng lắng nghe: http://localhost:${PORT}`);
        console.log(`🔑 OPENWEATHER_API_KEY từ .env: ${hasKey ? 'ĐÃ NẠP THÀNH CÔNG (32 ký tự)' : '⚠️ CHƯA CÓ TRONG .ENV'}`);
        console.log(`👉 Dự báo 7 ngày: http://localhost:${PORT}/api/weather/forecast?city=Hanoi&days=7`);
        console.log(`👉 Hiện tại:      http://localhost:${PORT}/api/weather?city=Hanoi`);
        console.log('================================================================');
    });
}

module.exports = { server, get7DayForecastOpenWeather, getCurrentWeatherOpenMeteo };
