# TeamMedici

TeamMedici lưu lịch thuốc gia đình trong PostgreSQL. Web dùng Next.js ở thư mục gốc. App Android và iOS dùng Expo ở `apps/mobile`.

## Chạy web

1. Sao chép `.env.example` thành `.env`. Điền `DATABASE_URL` của database dành cho môi trường đang chạy. Điền `DIRECT_URL` nếu migrations cần kết nối trực tiếp.
2. Đặt `TEAMMEDICI_REGISTRATION_KEY` thành mã dài ngẫu nhiên và chia sẻ riêng với người được tạo tài khoản. Bỏ giá trị này để đóng đăng ký mới.
3. Cài workspace và áp dụng migration từ thư mục gốc.

```powershell
pnpm.cmd install --frozen-lockfile
pnpm.cmd db:generate
pnpm.cmd exec prisma migrate deploy
pnpm.cmd dev
```

Mở [web local](http://localhost:3000). Tạo tài khoản, sau đó tạo nhóm hoặc dùng mã mời do quản trị viên cung cấp. Hồ sơ có tài khoản riêng xuất hiện khi tài khoản tham gia nhóm. Admin có thể tạo hồ sơ được quản lý cho trẻ em và người lớn tuổi, tạo lịch thuốc, ghép và thu hồi thiết bị.

## Chạy app mobile

Sao chép `apps/mobile/.env.example` thành `apps/mobile/.env.local`. Đặt `EXPO_PUBLIC_API_URL` thành địa chỉ API mà điện thoại truy cập được. Bản cài phát hành dùng HTTPS. Khi phát triển, điện thoại thật kết nối qua địa chỉ LAN hoặc API preview. Android Emulator có thể dùng `http://10.0.2.2:3000`.

```powershell
pnpm.cmd --filter mobile start
```

Trên web, chọn **Ghép thiết bị** ở hồ sơ người thân. Trong app, quét QR hoặc nhập sáu số. Cữ xác nhận trên điện thoại xuất hiện trên web khi làm mới hoặc ở lần tự tải tiếp theo. Lịch nhóm hiện dùng múi giờ `Asia/Ho_Chi_Minh`. Giờ uống thực tế có thể lệch giờ đã lên lịch và được lưu riêng. Chuỗi ngày tính theo từng đợt thuốc, chỉ tính ngày có cữ theo lịch.

## Xuất APK thử nội bộ

Tạo hoặc liên kết dự án EAS của TeamMedici, rồi cấu hình `EXPO_PUBLIC_API_URL` trong môi trường `preview` của dự án. Chạy từ `apps/mobile`.

```powershell
npx.cmd eas-cli@latest login
npx.cmd eas-cli@latest build --platform android --profile preview
```

Tải `.apk` từ bản build và đính vào **Assets** của GitHub Release tương ứng với commit đã build. Cài thử trên Android với API preview trước khi chia sẻ link.

## Phạm vi bản đầu

Lịch hiện hỗ trợ nhiều giờ cố định mỗi ngày, có ngày bắt đầu và ngày kết thúc tùy chọn. Chế độ chữ lớn hiện cữ ưu tiên tiếp theo. Push, lịch theo khoảng cách liều, khôi phục mật khẩu và xác minh email chưa có trong bản này.
