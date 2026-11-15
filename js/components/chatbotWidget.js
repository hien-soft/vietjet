/**
 * chatbotWidget.js - Giao diện Widget Trợ Lý Ảo AI Vietjet (Floating Chatbot)
 * Tự động gắn vào góc dưới bên phải mọi trang web
 */
import { chatbotService } from '../services/chatbotService.js';

let isChatOpen = false;
let isSending = false;

const QUICK_QUESTIONS = [
    '✈️ Vé máy bay đi Đà Nẵng giá bao nhiêu?',
    '👑 So sánh hạng vé Eco và SkyBoss?',
    '🏖️ Giới thiệu tour Phú Quốc trọn gói?',
    '🧳 Quy định hành lý xách tay Vietjet?'
];

/**
 * Trình phân tích cú pháp Markdown cơ bản sang HTML an toàn
 */
function parseMarkdownToHtml(markdownText) {
    if (!markdownText) return '';
    let text = markdownText;

    // Thoát HTML cơ bản
    text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    // Khối code: ```code```
    text = text.replace(/```([\s\S]*?)```/g, '<pre class="chat-code-block"><code>$1</code></pre>');

    // Inline code: `code`
    text = text.replace(/`([^`]+)`/g, '<code class="chat-inline-code">$1</code>');

    // In đậm: **text**
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    // In nghiêng: *text*
    text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>');

    // Danh sách gạch đầu dòng: - item hoặc * item
    text = text.replace(/(?:^|\n)[-*]\s+([^\n]+)/g, '<li class="chat-list-item">$1</li>');
    text = text.replace(/(<li[\s\S]*?<\/li>)/g, '<ul class="chat-list">$1</ul>');

    // Ngắt dòng: \n -> <br> (nếu không nằm trong list)
    text = text.replace(/\n\n/g, '<br><br>').replace(/\n/g, '<br>');

    return text;
}

/**
 * Khởi tạo Chatbot Widget vào DOM
 */
export function initChatbotWidget() {
    if (document.getElementById('vietjet-ai-chatbot-root')) return;

    const root = document.createElement('div');
    root.id = 'vietjet-ai-chatbot-root';
    root.innerHTML = `
        <!-- Nút Tròn Mở Chat Nổi (Floating Action Button) -->
        <button type="button" id="btn-chatbot-toggle" class="chatbot-fab" title="Trò chuyện với Trợ lý AI Vietjet">
            <span class="chatbot-fab-icon">🤖</span>
            <span class="chatbot-fab-pulse"></span>
            <span class="chatbot-fab-tooltip">Chat cùng Trợ lý AI Vietjet</span>
        </button>

        <!-- Cửa Sổ Trò Chuyện (Chat Window) -->
        <div id="chatbot-window" class="chatbot-window d-none">
            <!-- Header -->
            <div class="chatbot-header">
                <div class="chatbot-header-info">
                    <div class="chatbot-avatar-circle">
                        <span>✈️</span>
                        <span class="chatbot-status-dot" title="Đang trực tuyến"></span>
                    </div>
                    <div>
                        <div class="chatbot-title">
                            <strong>Trợ Lý AI Vietjet</strong>
                            <span class="chatbot-model-badge">Nemotron AI</span>
                        </div>
                        <div class="chatbot-subtitle">Tư vấn chuyến bay & tour du lịch 24/7</div>
                    </div>
                </div>

                <div class="chatbot-header-actions">
                    <button type="button" id="btn-chatbot-clear" class="chatbot-icon-btn" title="Xóa lịch sử trò chuyện">
                        🗑️
                    </button>
                    <button type="button" id="btn-chatbot-close" class="chatbot-icon-btn" title="Đóng cửa sổ">
                        ✕
                    </button>
                </div>
            </div>

            <!-- Khung Tin Nhắn (Messages Area) -->
            <div id="chatbot-messages" class="chatbot-messages">
                <!-- Tin nhắn render động -->
            </div>

            <!-- Gợi ý câu hỏi nhanh (Quick Chips) -->
            <div id="chatbot-quick-chips" class="chatbot-quick-chips">
                ${QUICK_QUESTIONS.map(q => `
                    <button type="button" class="quick-chip-btn" data-query="${q}">${q}</button>
                `).join('')}
            </div>

            <!-- Khung Nhập Liệu (Input Box) -->
            <form id="chatbot-input-form" class="chatbot-input-form">
                <input 
                    type="text" 
                    id="chatbot-text-input" 
                    class="chatbot-text-input" 
                    placeholder="Hỏi giá vé, tour du lịch, hành lý..." 
                    autocomplete="off"
                    required
                />
                <button type="submit" id="btn-chatbot-send" class="chatbot-send-btn" title="Gửi tin nhắn">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="22" y1="2" x2="11" y2="13"></line>
                        <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
                    </svg>
                </button>
            </form>
        </div>
    `;

    document.body.appendChild(root);

    // Gắn các sự kiện điều khiển
    attachChatbotEvents();
    renderChatMessages();
}

/**
 * Gắn sự kiện cho các thành phần Chatbot
 */
function attachChatbotEvents() {
    const fab = document.getElementById('btn-chatbot-toggle');
    const closeBtn = document.getElementById('btn-chatbot-close');
    const clearBtn = document.getElementById('btn-chatbot-clear');
    const form = document.getElementById('chatbot-input-form');
    const input = document.getElementById('chatbot-text-input');

    // Bật/tắt mở chat
    fab?.addEventListener('click', toggleChatbotWindow);
    closeBtn?.addEventListener('click', closeChatbotWindow);

    // Xóa lịch sử
    clearBtn?.addEventListener('click', () => {
        if (confirm('Quý khách có muốn xóa toàn bộ lịch sử trò chuyện và bắt đầu lại?')) {
            chatbotService.clearHistory();
            renderChatMessages();
        }
    });

    // Gửi form tin nhắn
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (text && !isSending) {
            input.value = '';
            await handleUserSend(text);
        }
    });

    // Bắt sự kiện nhấp vào câu hỏi gợi ý nhanh
    document.querySelectorAll('.quick-chip-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            const query = btn.dataset.query;
            if (query && !isSending) {
                await handleUserSend(query);
            }
        });
    });
}

/**
 * Bật/tắt hiển thị cửa sổ chat
 */
export function toggleChatbotWindow() {
    isChatOpen = !isChatOpen;
    const win = document.getElementById('chatbot-window');
    const fab = document.getElementById('btn-chatbot-toggle');

    if (!win) return;

    if (isChatOpen) {
        win.classList.remove('d-none');
        fab?.classList.add('fab-active');
        scrollMessagesToBottom();
        document.getElementById('chatbot-text-input')?.focus();
    } else {
        win.classList.add('d-none');
        fab?.classList.remove('fab-active');
    }
}

export function openChatbotWindow(prefilledMessage = null) {
    isChatOpen = true;
    const win = document.getElementById('chatbot-window');
    const fab = document.getElementById('btn-chatbot-toggle');
    if (win) {
        win.classList.remove('d-none');
        fab?.classList.add('fab-active');
        scrollMessagesToBottom();
        const input = document.getElementById('chatbot-text-input');
        if (input) {
            if (prefilledMessage) input.value = prefilledMessage;
            input.focus();
        }
    }
}

export function closeChatbotWindow() {
    isChatOpen = false;
    const win = document.getElementById('chatbot-window');
    const fab = document.getElementById('btn-chatbot-toggle');
    if (win) {
        win.classList.add('d-none');
        fab?.classList.remove('fab-active');
    }
}

/**
 * Xử lý khi người dùng gửi tin nhắn
 */
async function handleUserSend(text) {
    if (isSending) return;
    isSending = true;

    // 1. Thêm tin nhắn của User và cập nhật giao diện
    renderChatMessages();

    // 2. Hiển thị trạng thái đang gõ (Typing indicator)
    showTypingIndicator();

    // Ẩn quick chips sau khi đã chat
    const chips = document.getElementById('chatbot-quick-chips');
    if (chips) chips.style.display = 'none';

    try {
        await chatbotService.sendMessage(text);
    } catch (err) {
        console.error('Lỗi khi gửi tin nhắn:', err);
    } finally {
        isSending = false;
        removeTypingIndicator();
        renderChatMessages();
    }
}

/**
 * Render toàn bộ danh sách tin nhắn từ lịch sử
 */
function renderChatMessages() {
    const container = document.getElementById('chatbot-messages');
    if (!container) return;

    const history = chatbotService.getHistory();

    container.innerHTML = history.map(msg => {
        const isUser = msg.role === 'user';
        const formattedContent = parseMarkdownToHtml(msg.content);

        return `
            <div class="chat-message-row ${isUser ? 'msg-user' : 'msg-assistant'} animate-fadeIn">
                ${!isUser ? `
                    <div class="chat-msg-avatar">✈️</div>
                ` : ''}

                <div class="chat-bubble ${isUser ? 'bubble-user' : 'bubble-assistant'}">
                    <div class="chat-bubble-text">${formattedContent}</div>

                    ${msg.reasoning ? `
                        <details class="chat-reasoning-box">
                            <summary>🧠 Quá trình suy luận (Reasoning)</summary>
                            <div class="reasoning-content">${parseMarkdownToHtml(msg.reasoning)}</div>
                        </details>
                    ` : ''}

                    <div class="chat-bubble-time">${msg.timestamp || ''}</div>
                </div>
            </div>
        `;
    }).join('');

    scrollMessagesToBottom();
}

/**
 * Hiển thị hiệu ứng 3 chấm đang suy nghĩ
 */
function showTypingIndicator() {
    const container = document.getElementById('chatbot-messages');
    if (!container || document.getElementById('chat-typing-indicator')) return;

    const typingEl = document.createElement('div');
    typingEl.id = 'chat-typing-indicator';
    typingEl.className = 'chat-message-row msg-assistant animate-fadeIn';
    typingEl.innerHTML = `
        <div class="chat-msg-avatar">✈️</div>
        <div class="chat-bubble bubble-assistant chat-typing-bubble">
            <span class="typing-dot"></span>
            <span class="typing-dot"></span>
            <span class="typing-dot"></span>
            <span class="typing-text">Vietjet AI đang phân tích...</span>
        </div>
    `;

    container.appendChild(typingEl);
    scrollMessagesToBottom();
}

function removeTypingIndicator() {
    const typingEl = document.getElementById('chat-typing-indicator');
    if (typingEl) typingEl.remove();
}

function scrollMessagesToBottom() {
    const container = document.getElementById('chatbot-messages');
    if (container) {
        container.scrollTop = container.scrollHeight;
    }
}
