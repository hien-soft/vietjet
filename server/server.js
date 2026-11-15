/**
 * server.js - Máy chủ Backend Đa Năng Cho Vietjet Travel Portal
 * 
 * Tích hợp toàn diện:
 * 1. POST /api/chat: Trợ lý AI Chatbot thông minh qua OpenRouter (nvidia/nemotron-3-ultra-550b-a55b:free)
 * 2. GET /api/weather/forecast: Dự báo thời tiết 7 ngày tới qua OpenWeatherMap (đọc từ .env)
 * 3. GET /api/weather: Thời tiết hiện tại miễn phí qua Open-Meteo
 * 
 * Khởi chạy: node server/server.js
 */

const http = require('http');
const url = require('url');
const { get7DayForecastOpenWeather, getCurrentWeatherOpenMeteo } = require('./weatherApi.js');
const { callOpenRouterChat, DEFAULT_MODEL } = require('./chatbotApi.js');

const PORT = process.env.PORT || 3000;

/**
 * Helper đọc dữ liệu JSON từ request body của phương thức POST
 */
function parseJsonBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', chunk => {
            body += chunk.toString();
            // Bảo vệ tránh payload quá lớn (> 2MB)
            if (body.length > 2 * 1024 * 1024) {
                req.destroy();
                reject(new Error('Payload quá lớn (Vượt quá 2MB)'));
            }
        });
        req.on('end', () => {
            if (!body.trim()) return resolve({});
            try {
                const parsed = JSON.parse(body);
                resolve(parsed);
            } catch (err) {
                reject(new Error('Dữ liệu JSON không hợp lệ'));
            }
        });
        req.on('error', err => reject(err));
    });
}

const server = http.createServer(async (req, res) => {
    // Cấu hình CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    const parsedUrl = url.parse(req.url, true);

    // ====================================================================
    // 1. ENDPOINT CHATBOT AI: POST /api/chat
    // ====================================================================
    if (parsedUrl.pathname === '/api/chat' && req.method === 'POST') {
        try {
            const body = await parseJsonBody(req);
            const messages = body.messages || [];
            const model = body.model || null;

            const result = await callOpenRouterChat(messages, model);
            res.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(result.body, null, 2));
        } catch (err) {
            console.error('[Server] Lỗi xử lý Chatbot API:', err);
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({
                success: false,
                error: 'BAD_REQUEST',
                message: err.message || 'Lỗi khi phân tích dữ liệu yêu cầu.'
            }));
        }
        return;
    }

    // ====================================================================
    // 2. ENDPOINT DỰ BÁO THỜI TIẾT 7 NGÀY (OPENWEATHERMAP): GET /api/weather/forecast
    // ====================================================================
    if ((parsedUrl.pathname === '/api/weather/forecast' || (parsedUrl.pathname === '/api/weather' && parsedUrl.query.days)) && req.method === 'GET') {
        const cityName = parsedUrl.query.city;
        try {
            const result = await get7DayForecastOpenWeather(cityName || '');
            res.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(result.body, null, 2));
        } catch (serverErr) {
            console.error('[Server] Lỗi OpenWeather 7-Day:', serverErr);
            res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: false, error: 'SERVER_ERROR', message: serverErr.message }));
        }
        return;
    }

    // ====================================================================
    // 3. ENDPOINT THỜI TIẾT HIỆN TẠI (OPEN-METEO): GET /api/weather
    // ====================================================================
    if (parsedUrl.pathname === '/api/weather' && req.method === 'GET') {
        const cityName = parsedUrl.query.city;
        try {
            const result = await getCurrentWeatherOpenMeteo(cityName || '');
            res.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(result.body, null, 2));
        } catch (serverErr) {
            console.error('[Server] Lỗi Weather:', serverErr);
            res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ success: false, error: 'SERVER_ERROR', message: serverErr.message }));
        }
        return;
    }

    // ====================================================================
    // 4. HEALTH CHECK / ROOT
    // ====================================================================
    if (parsedUrl.pathname === '/' || parsedUrl.pathname === '/health') {
        const hasOpenWeatherKey = !!process.env.OPENWEATHER_API_KEY;
        const hasOpenRouterKey = !!process.env.OPENROUTER_API_KEY;

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({
            status: 'online',
            service: 'Vietjet Travel Backend Portal',
            config: {
                openWeatherKey: hasOpenWeatherKey ? 'Configured' : 'Missing',
                openRouterKey: hasOpenRouterKey ? 'Configured' : 'Missing',
                defaultChatModel: DEFAULT_MODEL
            },
            endpoints: {
                chatbot: 'POST /api/chat',
                sevenDayForecast: 'GET /api/weather/forecast?city=Hanoi&days=7',
                currentWeather: 'GET /api/weather?city=Hanoi'
            }
        }, null, 2));
        return;
    }

    // 404 cho các route không tồn tại
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
        success: false,
        message: 'Endpoint không tồn tại. Vui lòng gọi /api/chat, /api/weather hoặc /api/weather/forecast'
    }));
});

if (require.main === module) {
    server.listen(PORT, () => {
        const hasOpenWeatherKey = !!process.env.OPENWEATHER_API_KEY;
        const hasOpenRouterKey = !!process.env.OPENROUTER_API_KEY;

        console.log('================================================================');
        console.log(`✈️   VIETJET TRAVEL BACKEND & AI SERVER ĐANG CHẠY!`);
        console.log(`📍  Cổng kết nối: http://localhost:${PORT}`);
        console.log(`🤖  Chatbot AI:   POST http://localhost:${PORT}/api/chat`);
        console.log(`    Model:        ${DEFAULT_MODEL}`);
        console.log(`    OpenRouter:   ${hasOpenRouterKey ? '✅ Đã cấu hình Key từ .env' : '❌ Chưa có key'}`);
        console.log(`🌤️   Dự báo 7 ngày: GET  http://localhost:${PORT}/api/weather/forecast?city=Hanoi`);
        console.log(`    OpenWeather:  ${hasOpenWeatherKey ? '✅ Đã cấu hình Key từ .env' : '❌ Chưa có key'}`);
        console.log('================================================================');
    });
}

module.exports = { server };
