# Bài 6: Nhật Thực, Nguyệt Thực, Thủy Triều

Website thuyết trình tương tác 3D cho **Chuyên đề Vật lí 10 – Nhóm 3**, bao gồm 10 slide trực quan về hệ Mặt Trời – Trái Đất – Mặt Trăng và hiện tượng nhật thực.

## Tính năng nổi bật
- **10 slide thuyết trình đầy đủ:** Từ trang bìa, câu hỏi khởi động, Trái Đất & Mặt Trăng, chuyển động tự quay/quanh Mặt Trời, mặt phẳng Hoàng đạo – Bạch đạo (5° & điểm nút), cơ chế bóng tối/bóng nửa tối, 3 dạng nhật thực, 4 giai đoạn diễn biến, vành nhật hoa (corona) + Nhẫn Kim Cương, đến slide Lời cảm ơn.
- **Mô hình 3D chuyển động (Three.js + GLSL):** Sử dụng ảnh bề mặt vệ tinh NASA cho Trái Đất và Mặt Trăng (kèm cơ chế dự phòng ngoại tuyến), có thể kéo chuột xoay 3D trực tiếp.
- **Nhạc nền không gian (Web Audio API):** Có nút bật/tắt nhạc, chỉnh âm lượng và 2 sắc thái (*Không gian sâu* / *Nhật thực*).
- **Khung hiển thị 16:9 cố định (`1920×1080`):** Tự động co giãn đồng đều cho mọi độ phân giải (`1024×576`, `1280×720`, `1920×1080`, toàn màn hình) không bị vỡ bố cục hay chồng lấn.

## Cách mở trình chiếu
Mở trực tiếp tệp `index.html` bằng trình duyệt Chrome hoặc Edge (không cần cài đặt hay máy chủ).

## Phím tắt
- `←` / `→` hoặc `Space`: Chuyển slide trước / tiếp
- `1`–`9`, `0`: Nhảy nhanh tới slide 1–10
- `M`: Bật / Tắt nhạc nền
- `F`: Toàn màn hình
- `R`: Đặt lại góc nhìn 3D
- `G`: Mở bảng mục lục 10 slide
