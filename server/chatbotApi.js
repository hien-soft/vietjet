/**
 * chatbotApi.js - Backend Service tích hợp Chatbot AI qua OpenRouter API
 * 
 * Model mặc định: nvidia/nemotron-3-ultra-550b-a55b:free (kèm reasoning: enabled)
 * Đọc API Key tự động từ file .env (OPENROUTER_API_KEY)
 */

const path = require('path');
const fs = require('fs');

// 1. NẠP BIẾN MÔI TRƯỜNG TỪ .ENV
function loadEnv() {
    const envPath = path.resolve(__dirname, '../.env');
    try {
        if (typeof process.loadEnvFile === 'function') {
            if (fs.existsSync(envPath)) process.loadEnvFile(envPath);
        }
    } catch (e) {}

    if (!process.env.OPENROUTER_API_KEY) {
        try {
            if (fs.existsSync(envPath)) {
                const content = fs.readFileSync(envPath, 'utf8');
                content.split('\n').forEach(line => {
                    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
                    if (match) {
                        const key = match[1];
                        let val = (match[2] || '').trim();
                        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                            val = val.substring(1, val.length - 1);
                        }
                        if (!process.env[key]) process.env[key] = val;
                    }
                });
            }
        } catch (err) {
            console.warn('[ChatbotEnv] Lỗi đọc .env:', err.message);
        }
    }
}

loadEnv();

const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b:free';

// Danh sách các model AI dự phòng miễn phí nếu model chính bị quá tải
const FALLBACK_MODELS = [
    'nvidia/nemotron-3-ultra-550b-a55b:free',
    'google/gemini-2.0-flash-exp:free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'mistralai/mistral-7b-instruct:free'
];

// System Prompt chuyên biệt cho Trợ Lý Du Lịch Vietjet
const VIETJET_SYSTEM_PROMPT = `
Bạn là "Trợ lý AI Vietjet" (Vietjet Travel Assistant) - người bạn đồng hành thông minh, thân thiện và tận tâm trên Cổng thông tin Du lịch & Đặt vé máy bay Vietjet.

Kiến thức & Phong cách phục vụ:
1. Về Chuyến bay & Hạng vé:
   - Các chặng bay nổi bật: Hà Nội (HAN) ⇄ TP.HCM (SGN), Đà Nẵng (DAD), Nha Trang (CXR), Phú Quốc (PQC), Tokyo, Bangkok, Singapore, Seoul...
   - Hạng Phổ Thông (Eco): Giá tiết kiệm, bao gồm 7kg hành lý xách tay, ghế ngồi tiêu chuẩn êm ái.
   - Hạng Thương Gia (SkyBoss): Phòng chờ riêng sang trọng, ưu tiên làm thủ tục & ra máy bay, 10kg xách tay + 30kg ký gửi, suất ăn nóng tự chọn cao cấp, miễn phí đổi vé.
2. Về Tour du lịch:
   - Các tour nổi bật: Tour Đà Nẵng - Hội An (3N2Đ), Tour Phú Quốc (4N3Đ), Tour Hạ Long, Tour Nha Trang, Tour Bangkok, Tour Tokyo...
   - Đồng hành cùng các hãng hàng không hàng đầu, lịch trình linh hoạt, khách sạn tiêu chuẩn 4-5 sao.
3. Về Quy định & Thủ tục bay:
   - Check-in online mở trước 24h đến 60 phút trước giờ khởi hành.
   - Giấy tờ bay: CCCD/Hộ chiếu còn hạn, giấy khai sinh cho trẻ em.
4. Cách trả lời:
   - Luôn niềm nở, chuyên nghiệp, sử dụng tiếng Việt tự nhiên và xưng "Em" hoặc "Vietjet AI" và gọi khách hàng là "Quý khách" hoặc "Anh/Chị".
   - Sử dụng định dạng Markdown (in đậm, danh sách gạch đầu dòng, emoji sinh động) để câu trả lời rõ ràng, cuốn hút.
   - Nếu khách hàng hỏi những câu hỏi ngoài lề (toán học, đố vui, công nghệ...), vẫn trả lời nhiệt tình, thông minh và chính xác.
`.trim();

/**
 * Gọi OpenRouter API gửi tin nhắn tới Chatbot
 * @param {Array} messages Danh sách lịch sử tin nhắn [{ role: 'user'|'assistant'|'system', content: '...' }]
 * @param {string} customModel Tùy chọn model nếu người dùng chỉ định
 * @returns {Promise<Object>}
 */
async function callOpenRouterChat(messages = [], customModel = null) {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
        return {
            status: 500,
            body: {
                success: false,
                error: 'MISSING_API_KEY',
                message: 'Không tìm thấy OPENROUTER_API_KEY trong file .env hoặc biến môi trường.'
            }
        };
    }

    if (!Array.isArray(messages) || messages.length === 0) {
        return {
            status: 400,
            body: {
                success: false,
                error: 'BAD_REQUEST',
                message: 'Vui lòng cung cấp danh sách tin nhắn (messages).'
            }
        };
    }

    // Đảm bảo có system prompt ở đầu
    let fullMessages = [...messages];
    if (fullMessages[0]?.role !== 'system') {
        fullMessages.unshift({
            role: 'system',
            content: VIETJET_SYSTEM_PROMPT
        });
    }

    // Danh sách model thử nghiệm (ưu tiên model người dùng chọn hoặc DEFAULT_MODEL)
    const targetModel = customModel || DEFAULT_MODEL;
    const modelsToTry = [targetModel, ...FALLBACK_MODELS.filter(m => m !== targetModel)];

    let lastError = null;

    for (const modelName of modelsToTry) {
        try {
            console.log(`🤖 [Chatbot API] Đang gửi yêu cầu tới OpenRouter model: "${modelName}"...`);
            
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 25000); // 25s timeout cho LLM reasoning

            const response = await fetch(OPENROUTER_ENDPOINT, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`,
                    'HTTP-Referer': 'http://localhost:3000',
                    'X-Title': 'Vietjet Travel Portal AI Assistant'
                },
                body: JSON.stringify({
                    model: modelName,
                    messages: fullMessages,
                    reasoning: {
                        enabled: true
                    }
                }),
                signal: controller.signal
            });

            clearTimeout(timer);

            if (response.ok) {
                const data = await response.json();
                const choice = data.choices && data.choices[0];
                if (choice && choice.message) {
                    const replyContent = choice.message.content || '';
                    const reasoning = choice.message.reasoning || null;

                    console.log(`✅ [Chatbot API] Nhận câu trả lời thành công từ model: "${modelName}" (${replyContent.length} ký tự)`);

                    return {
                        status: 200,
                        body: {
                            success: true,
                            message: {
                                role: 'assistant',
                                content: replyContent
                            },
                            reasoning: reasoning,
                            model: modelName,
                            usage: data.usage || null
                        }
                    };
                }
            } else {
                const errJson = await response.json().catch(() => ({}));
                console.warn(`⚠️ [Chatbot API] Model ${modelName} trả về mã ${response.status}:`, errJson);
                lastError = errJson.error?.message || `HTTP ${response.status}`;
            }
        } catch (err) {
            console.warn(`⚠️ [Chatbot API] Lỗi khi gọi model ${modelName}:`, err.message);
            lastError = err.message;
        }
    }

    return {
        status: 502,
        body: {
            success: false,
            error: 'AI_SERVICE_UNAVAILABLE',
            message: `Không thể kết nối tới dịch vụ OpenRouter AI: ${lastError || 'Tất cả các model tạm thời bận. Vui lòng thử lại sau giây lát!'}`
        }
    };
}

module.exports = {
    callOpenRouterChat,
    DEFAULT_MODEL,
    VIETJET_SYSTEM_PROMPT
};
