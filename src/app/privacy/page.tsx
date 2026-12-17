import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { TeamMediciLogo } from "@/components/TeamMediciLogo";

export const metadata: Metadata = {
  title: "Chính sách bảo mật — Team Medici",
  description: "Cách Team Medici thu thập, sử dụng và bảo vệ dữ liệu tài khoản và lịch thuốc của gia đình bạn.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="legal-shell">
      <header className="legal-header">
        <Link href="/" className="brand">
          <TeamMediciLogo size={36} className="brand-logo" />
          <span>Team Medici</span>
        </Link>
        <Link href="/" className="secondary">
          <ArrowLeft size={16} aria-hidden="true" />
          Quay lại ứng dụng
        </Link>
      </header>

      <article className="legal-card">
        <div className="legal-badge">
          <ShieldCheck size={16} aria-hidden="true" />
          <span>Cập nhật lần cuối: 17/12/2026</span>
        </div>
        <h1>Chính sách bảo mật</h1>
        <p className="legal-lead">
          Team Medici tôn trọng quyền riêng tư và dữ liệu sức khỏe của gia đình bạn. Tài liệu này giải thích rõ những thông tin chúng tôi lưu trữ và cách bảo vệ chúng.
        </p>

        <section>
          <h2>1. Thông tin chúng tôi thu thập</h2>
          <ul>
            <li><strong>Thông tin tài khoản:</strong> Họ tên, địa chỉ email, ảnh đại diện (nếu đăng nhập bằng Google) và mật khẩu đã được băm một chiều bằng thuật toán <code>scrypt</code>.</li>
            <li><strong>Dữ liệu nhóm gia đình:</strong> Tên nhóm, danh sách hồ sơ thành viên (độ tuổi, chế độ hiển thị), tên thuốc, liều dùng, giờ uống và nhật ký xác nhận đã uống do bạn hoặc thành viên trong nhóm nhập.</li>
            <li><strong>Thông tin phiên & thiết bị ghép nối:</strong> Tên thiết bị và mã phiên đã băm SHA-256 để duy trì đăng nhập an toàn.</li>
          </ul>
        </section>

        <section>
          <h2>2. Cách chúng tôi sử dụng dữ liệu</h2>
          <p>Dữ liệu chỉ được sử dụng duy nhất để vận hành các tính năng cốt lõi của Team Medici: hiển thị lịch uống thuốc, nhắc nhở giữa các thành viên trong cùng nhóm gia đình, theo dõi chuỗi ngày uống đều và kiểm soát khoảng cách an toàn giữa các liều.</p>
          <p>Chúng tôi <strong>không bán, không cho thuê và không chia sẻ</strong> dữ liệu cá nhân hay dữ liệu sức khỏe của bạn cho bên thứ ba vì mục đích quảng cáo.</p>
        </section>

        <section>
          <h2>3. Quyền riêng tư trong nhóm & Đăng nhập Google</h2>
          <ul>
            <li>Bạn có thể chọn mức hiển thị riêng cho từng đơn thuốc: <em>Chia sẻ với gia đình</em>, <em>Chỉ chia sẻ trạng thái</em> (ẩn tên thuốc), hoặc <em>Riêng tư</em>.</li>
            <li>Khi sử dụng <strong>Đăng nhập bằng Google</strong>, Team Medici chỉ yêu cầu thông tin nhận dạng cơ bản (tên, email đã xác minh, ảnh đại diện) và không truy cập Gmail, Drive hay danh bạ của bạn.</li>
          </ul>
        </section>

        <section>
          <h2>4. Bảo mật & Lưu trữ</h2>
          <p>Mật khẩu được mã hóa bằng <code>scrypt</code> kèm muối ngẫu nhiên. Phiên đăng nhập sử dụng cookie <code>HttpOnly</code>, kết nối mã hóa HTTPS và cơ chế giới hạn tần suất (rate limiting) để chống dò mật khẩu và truy cập trái phép.</p>
        </section>

        <section>
          <h2>5. Quyền kiểm soát và xóa dữ liệu</h2>
          <p>Quản trị viên gia đình có thể chỉnh sửa, tạm ngưng hoặc xóa vĩnh viễn bất kỳ đơn thuốc, hồ sơ quản lý hay ngắt kết nối thiết bị nào ngay trong ứng dụng. Dữ liệu đã xóa sẽ bị gỡ bỏ khỏi cơ sở dữ liệu.</p>
        </section>

        <footer className="legal-footer">
          <Link href="/terms" className="text-button">Xem Điều khoản sử dụng</Link>
          <Link href="/" className="text-button">Trang chủ Team Medici</Link>
        </footer>
      </article>
    </main>
  );
}
