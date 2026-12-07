const fs = require('fs');
const path = require('path');

// Tự động nạp biến môi trường từ .env nếu chạy độc lập dưới PM2
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const envLines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of envLines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
} catch (err) {
  console.warn('Không thể đọc file .env cho zalo_worker:', err.message);
}

const WORKER_SECRET = process.env.WORKER_SECRET || '';
const API_URL = process.env.ZALO_QUEUE_API_URL || 'http://localhost:3000/api/zalo/process-queue';

console.log('=============================================');
console.log('🚀 Zalo ZNS Worker started!');
console.log('⏳ Polling Zalo message queue every 1 minute...');
console.log('=============================================');

// Hàm chạy kiểm tra và gửi tin nhắn hẹn giờ (GĐ2 Ô tô, Trúng tuyển, Nhắc lịch thi)
async function processZaloQueue() {
  try {
    const res = await fetch(API_URL, {
      method: 'GET',
      headers: {
        'x-worker-secret': WORKER_SECRET
      }
    });

    const data = await res.json();

    if (data.processed > 0) {
      console.log(
        `[${new Date().toLocaleString('vi-VN')}] ✅ Zalo Worker: Đã xử lý ${data.processed} tin nhắn (Thành công: ${data.sent || 0}, Thất bại: ${data.failed || 0}).`
      );

      if (data.errors && data.errors.length > 0) {
        console.error('Chi tiết lỗi:', data.errors);
      }
    }
  } catch (error) {
    console.error(
      `[${new Date().toLocaleString('vi-VN')}] ❌ Zalo Worker Error: Không thể kết nối tới Next.js API (${API_URL}). Chi tiết: ${error.message}`
    );
  }
}

// Chạy ngay lần đầu tiên
processZaloQueue();

// Sau đó lặp lại mỗi 60 giây (60000ms)
setInterval(processZaloQueue, 60000);
