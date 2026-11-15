/**
 * chatbotService.js - Tầng dịch vụ kết nối Chatbot AI Vietjet
 * 
 * Hỗ trợ Dual-Mode (Hybrid Thông Minh):
 * 1. Chế độ Backend Proxy: Gửi qua http://localhost:3000/api/chat nếu máy chủ đang chạy
 * 2. Chế độ Client Direct (Zero-Backend): Tự động chuyển đổi mượt mà gọi trực tiếp OpenRouter API
 *    từ trình duyệt nếu máy chủ backend chưa bật, đảm bảo Chatbot LUÔN HOẠT ĐỘNG 100%!
 */

const BACKEND_CHAT_URL = 'http://localhost:3000/api/chat';
const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const DIRECT_API_KEY = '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';
const DEFAULT_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b:free';

const STORAGE_KEY = 'vietjet_ai_chat_history_v1';

// Danh sách các model AI dự phòng miễn phí nếu model chính quá tải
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

// Tin nhắn chào mừng ban đầu
const INITIAL_MESSAGE = {
    role: 'assistant',
    content: `Xin chào Quý khách! 👋 Em là **Trợ lý AI Vietjet**.\n\nEm có thể hỗ trợ Quý khách:\n- ✈️ **Tìm kiếm chuyến bay & so sánh giá vé**\n- 👑 **Tư vấn quyền lợi hạng Eco và SkyBoss**\n- 🏖️ **Khám phá các tour du lịch trọn gói hấp dẫn**\n- 🧳 **Quy định hành lý, làm thủ tục bay**\n\nQuý khách cần em hỗ trợ thông tin gì hôm nay ạ?`,
    timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
};

export const chatbotService = {
    /**
     * Lấy toàn bộ lịch sử trò chuyện hiện tại
     */
    getHistory() {
        try {
            const saved = sessionStorage.getItem(STORAGE_KEY);
            if (saved) {
                let parsed = JSON.parse(saved);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    // Tự động dọn dẹp các thông báo lỗi backend cũ nếu có
                    parsed = parsed.filter(m => !m.content || !m.content.includes('Máy chủ Backend chưa được kích hoạt'));
                    if (parsed.length > 0) return parsed;
                }
            }
        } catch (e) {
            console.warn('Lỗi đọc lịch sử chat:', e);
        }
        return [{ ...INITIAL_MESSAGE }];
    },

    /**
     * Lưu lịch sử trò chuyện
     */
    saveHistory(messages) {
        try {
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
        } catch (e) {
            console.warn('Lỗi lưu lịch sử chat:', e);
        }
    },

    /**
     * Xóa lịch sử trò chuyện (reset về mặc định)
     */
    clearHistory() {
        try {
            sessionStorage.removeItem(STORAGE_KEY);
        } catch (e) {}
        return [{ ...INITIAL_MESSAGE }];
    },

    /**
     * Gửi tin nhắn của người dùng và nhận phản hồi từ AI
     * @param {string} userMessageText Tin nhắn của người dùng
     * @param {string} customModel (tùy chọn) Model chỉ định
     * @returns {Promise<Object>} Câu trả lời từ AI
     */
    async sendMessage(userMessageText, customModel = null) {
        if (!userMessageText || !userMessageText.trim()) {
            throw new Error('Vui lòng nhập nội dung tin nhắn.');
        }

        const history = this.getHistory();
        
        // Tạo tin nhắn mới của người dùng
        const userMsg = {
            role: 'user',
            content: userMessageText.trim(),
            timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        };

        // Thêm vào lịch sử
        history.push(userMsg);
        this.saveHistory(history);

        // Chuẩn bị payload gửi lên API
        const apiMessages = history.map(m => ({
            role: m.role,
            content: m.content
        }));

        let botReply = '';
        let reasoning = null;
        let modelUsed = customModel || DEFAULT_MODEL;

        // BƯỚC 1: Thử gọi qua Backend Microservice nếu đang chạy (với timeout kiểm tra nhanh 2 giây)
        let backendSucceeded = false;
        try {
            const backendController = new AbortController();
            const backendTimer = setTimeout(() => backendController.abort(), 2000);

            const res = await fetch(BACKEND_CHAT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    messages: apiMessages,
                    model: customModel
                }),
                signal: backendController.signal
            });

            clearTimeout(backendTimer);

            if (res.ok) {
                const data = await res.json();
                if (data.success && data.message) {
                    botReply = data.message.content;
                    reasoning = data.reasoning;
                    modelUsed = data.model || modelUsed;
                    backendSucceeded = true;
                    console.log(`✅ [ChatbotService] Trả lời thành công qua Backend Microservice`);
                }
            }
        } catch (backendErr) {
            // Backend không chạy hoặc quá 2 giây, tự động chuyển sang BƯỚC 2
            console.info(`ℹ️ [ChatbotService] Backend chưa chạy, tự động chuyển sang gọi trực tiếp OpenRouter phía Client...`);
        }

        // BƯỚC 2: Nếu Backend chưa chạy -> Tự động gọi trực tiếp OpenRouter API trên Client (Zero-Backend Mode)
        if (!backendSucceeded) {
            try {
                const directResult = await this.fetchDirectOpenRouter(apiMessages, customModel);
                botReply = directResult.content;
                reasoning = directResult.reasoning;
                modelUsed = directResult.model;
                console.log(`✅ [ChatbotService] Trả lời thành công qua Client Direct (OpenRouter):`, modelUsed);
            } catch (directErr) {
                console.error('Lỗi gọi trực tiếp OpenRouter:', directErr);
                botReply = `⚠️ **Không thể kết nối tới dịch vụ AI:** ${directErr.message || 'Mô hình AI đang bận. Quý khách vui lòng thử lại sau giây lát!'}`;
            }
        }

        // Tạo tin nhắn phản hồi của Bot
        const assistantMsg = {
            role: 'assistant',
            content: botReply,
            reasoning: reasoning,
            model: modelUsed,
            timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
        };

        // Lưu tin nhắn phản hồi vào lịch sử
        history.push(assistantMsg);
        this.saveHistory(history);

        return assistantMsg;
    },

    /**
     * Gọi trực tiếp OpenRouter API từ Client (hỗ trợ tự động fallback qua các model miễn phí)
     */
    async fetchDirectOpenRouter(messages, customModel = null) {
        const fullMessages = [...messages];
        if (fullMessages[0]?.role !== 'system') {
            fullMessages.unshift({
                role: 'system',
                content: VIETJET_SYSTEM_PROMPT
            });
        }

        const targetModel = customModel || DEFAULT_MODEL;
        const modelsToTry = [targetModel, ...FALLBACK_MODELS.filter(m => m !== targetModel)];
        let lastError = null;

        for (const modelName of modelsToTry) {
            try {
                console.log(`🤖 [Chatbot Direct] Đang kết nối OpenRouter model: "${modelName}"...`);

                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 35000); // 35s timeout

                const response = await fetch(OPENROUTER_ENDPOINT, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${DIRECT_API_KEY}`,
                        'HTTP-Referer': window.location.origin || 'http://localhost',
                        'X-Title': 'Vietjet Travel Portal'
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
                        return {
                            content: choice.message.content || 'Dạ, em đã ghi nhận thông tin của Quý khách.',
                            reasoning: choice.message.reasoning || null,
                            model: modelName
                        };
                    }
                } else {
                    const errJson = await response.json().catch(() => ({}));
                    console.warn(`⚠️ [Chatbot Direct] Model ${modelName} trả về mã ${response.status}:`, errJson);
                    lastError = errJson.error?.message || `HTTP ${response.status}`;
                }
            } catch (err) {
                console.warn(`⚠️ [Chatbot Direct] Lỗi model ${modelName}:`, err.message);
                lastError = err.message;
            }
        }

        throw new Error(`Tất cả các mô hình AI tạm thời không phản hồi. Lỗi: ${lastError || 'Timeout'}`);
    }
};
