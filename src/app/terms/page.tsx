import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";
import { TeamMediciLogo } from "@/components/TeamMediciLogo";

export const metadata: Metadata = {
  title: "Điều khoản sử dụng — Team Medici",
  description: "Các điều khoản và lưu ý quan trọng khi sử dụng ứng dụng nhắc uống thuốc gia đình Team Medici.",
};

export default function TermsOfServicePage() {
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
          <FileText size={16} aria-hidden="true" />
          <span>Cập nhật lần cuối: 17/12/2026</span>
        </div>
        <h1>Điều khoản sử dụng</h1>
        <p className="legal-lead">
          Khi tạo tài khoản hoặc sử dụng Team Medici, bạn đồng ý tuân thủ các điều khoản cơ bản dưới đây nhằm đảm bảo an toàn cho bạn và gia đình.
        </p>

        <section>
          <h2>1. Miễn trừ trách nhiệm y tế (Quan trọng)</h2>
          <p>
            Team Medici là <strong>công cụ hỗ trợ nhắc giờ và ghi nhận lịch uống thuốc</strong> trong gia đình. Ứng dụng <strong>không cung cấp chẩn đoán, kê đơn hay tư vấn y tế</strong> và không thay thế chỉ định của bác sĩ hoặc dược sĩ. Bạn chịu trách nhiệm kiểm tra đúng tên thuốc, liều lượng và hướng dẫn điều trị trước khi sử dụng.
          </p>
        </section>

        <section>
          <h2>2. Tài khoản & Quyền quản trị gia đình</h2>
          <ul>
            <li>Người tạo tài khoản độc lập cần đủ 13 tuổi trở lên và tự chịu trách nhiệm bảo mật email, mật khẩu cũng như mã mời nhóm gia đình.</li>
            <li>Phụ huynh hoặc người giám hộ hợp pháp có thể tạo và quản lý hồ sơ cho trẻ nhỏ hoặc người lớn tuổi trong nhóm gia đình.</li>
            <li>Nếu nghi ngờ mã mời bị lộ, quản trị viên nên sử dụng tính năng <strong>Đổi mã mới</strong> hoặc <strong>Ngắt kết nối thiết bị</strong> ngay lập tức.</li>
          </ul>
        </section>

        <section>
          <h2>3. Hành vi bị nghiêm cấm</h2>
          <p>Bạn không được sử dụng ứng dụng để giả mạo danh tính, xâm nhập trái phép vào nhóm gia đình của người khác, phát tán mã độc hoặc gửi yêu cầu tự động gây quá tải hệ thống.</p>
        </section>

        <section>
          <h2>4. Thay đổi và duy trì dịch vụ</h2>
          <p>Chúng tôi có thể cập nhật tính năng, bảo trì hệ thống hoặc điều chỉnh Điều khoản này để cải thiện độ ổn định và bảo mật. Việc tiếp tục sử dụng ứng dụng đồng nghĩa bạn chấp nhận phiên bản mới nhất.</p>
        </section>

        <footer className="legal-footer">
          <Link href="/privacy" className="text-button">Xem Chính sách bảo mật</Link>
          <Link href="/" className="text-button">Trang chủ Team Medici</Link>
        </footer>
      </article>
    </main>
  );
}
