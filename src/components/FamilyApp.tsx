"use client";

import { startTransition, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { ArrowDown, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock3, Copy, Eye, EyeOff, Flame, GripVertical, KeyRound, LayoutGrid, List, Lock, LogOut, Mail, Moon, Pause, Pencil, Play, Plus, QrCode, RefreshCw, Settings2, ShieldCheck, Smartphone, Sun, Timer, Trash2, TriangleAlert, UserPlus, Users, X, type LucideIcon } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import Link from "next/link";
import type { readBoard } from "@/lib/schedule";
import { CourseStreaks } from "@/components/CourseStreaks";
import { DatePopoverPicker } from "@/components/DatePickers";
import { TeamMediciLogo } from "@/components/TeamMediciLogo";
import { isTurnstileEnabled, TurnstileWidget } from "@/components/TurnstileWidget";

type Board = Awaited<ReturnType<typeof readBoard>>;
type Dose = Board["doses"][number];
type Profile = Board["profiles"][number];
type MedicationRecord = Board["medications"][number];
type FamilyData = {
  user: { id: string; name: string };
  families: { role: string; family: { id: string; name: string; timezone: string } }[];
  board: Board | null;
  familyId?: string;
  inviteCode?: string | null;
  devices?: { id: string; deviceName: string; profileId: string }[];
};
type Pairing = { shortCode: string; qrPayload: string; expiresAt: string };
type Command = Record<string, unknown>;
type WorkspaceSection = "schedule" | "members" | "streaks";

const workspaceNav = [
  { id: "schedule", label: "Lịch thuốc", icon: CalendarDays },
  { id: "members", label: "Thành viên", icon: Users },
  { id: "streaks", label: "Chuỗi ngày", icon: Flame },
] as const;

const statusText: Record<Dose["status"], string> = {
  OVERDUE: "Quá giờ", DUE: "Đến giờ", UPCOMING: "Sắp tới", TAKEN: "Đã uống",
};
const ages: Record<string, string> = { CHILD: "Trẻ em", ADULT: "Người lớn", SENIOR: "Người lớn tuổi" };
const timingText = { EARLY: "Sớm hơn lịch", LATE: "Muộn hơn lịch", ON_TIME: "Đúng giờ" } as const;

function formatDelay(minutes: number) {
  if (minutes < 1) return "Dưới 1 phút";
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  return [days && `${days} ngày`, hours % 24 && `${hours % 24} giờ`, minutes % 60 && `${minutes % 60} phút`].filter(Boolean).slice(0, 2).join(" ");
}

function adjacentDate(date: string, offset: number) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.getUTCFullYear() >= 1 && day.getUTCFullYear() <= 9999 ? day.toISOString().slice(0, 10) : date;
}

class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function api<T>(path: string, command?: Command): Promise<T> {
  const response = await fetch(path, command ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
  } : { cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new ApiError(response.status, body.error || "Không thể kết nối máy chủ.");
  return body;
}

function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : "Kết nối bị gián đoạn. Bạn thử lại nhé.";
}

function formValues(transform: (fields: FormData) => Command, send: (data: Command) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    send(transform(new FormData(event.currentTarget)));
  };
}

function subscribeTheme(onChange: () => void) {
  window.addEventListener("teammedici-theme-change", onChange);
  return () => window.removeEventListener("teammedici-theme-change", onChange);
}

function getThemeSnapshot(): "light" | "dark" {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function getServerThemeSnapshot(): "light" | "dark" {
  return "light";
}

function ThemeToggle({ className = "exit-control", showLabel = false }: { className?: string; showLabel?: boolean }) {
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);
  const dark = theme === "dark";

  function toggle() {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("teammedici-theme", next); } catch { /* ignore */ }
    window.dispatchEvent(new Event("teammedici-theme-change"));
  }

  return <button
    type="button"
    className={className}
    aria-label={dark ? "Chuyển sang chế độ sáng" : "Chuyển sang chế độ tối"}
    title={dark ? "Chế độ sáng" : "Chế độ tối"}
    onClick={toggle}
  >
    {dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
    {showLabel && <span className="account-action-label">{dark ? "Sáng" : "Tối"}</span>}
  </button>;
}

function PersonFilterPopover({
  profiles,
  selectedId,
  onSelect,
}: {
  profiles: Profile[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const current = profiles.find(profile => profile.id === selectedId);
  const initial = current?.displayName.trim().at(0)?.toUpperCase();

  return (
    <div className="scope-filter" ref={ref}>
      <span className="scope-filter-label">Đang xem</span>
      <div className="scope-picker-anchor">
        <button
          type="button"
          className="scope-trigger"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => setOpen(prev => !prev)}
        >
          {current ? (
            <span className="scope-avatar" aria-hidden="true">{initial}</span>
          ) : (
            <span className="scope-avatar scope-avatar-all" aria-hidden="true"><Users size={13} /></span>
          )}
          <span className="scope-trigger-text">{current ? current.displayName : "Cả nhà"}</span>
          <ChevronDown
            size={15}
            aria-hidden="true"
            className={`scope-chevron${open ? " picker-chevron-open" : ""}`}
          />
        </button>

        {open && (
          <ul id={menuId} role="listbox" aria-label="Lọc theo thành viên" className="scope-menu">
            <li role="option" aria-selected={!current}>
              <button
                type="button"
                className={`scope-option${!current ? " is-selected" : ""}`}
                onClick={() => { onSelect(""); setOpen(false); }}
              >
                <span className="scope-avatar scope-avatar-all" aria-hidden="true"><Users size={14} /></span>
                <span className="scope-option-copy">
                  <strong>Cả nhà</strong>
                  <small>{profiles.length} thành viên</small>
                </span>
                <span className="course-picker-check" aria-hidden="true">
                  {!current && <Check size={15} />}
                </span>
              </button>
            </li>
            {profiles.map(profile => {
              const active = profile.id === selectedId;
              const letter = profile.displayName.trim().at(0)?.toUpperCase() ?? "?";
              return (
                <li key={profile.id} role="option" aria-selected={active}>
                  <button
                    type="button"
                    className={`scope-option${active ? " is-selected" : ""}`}
                    onClick={() => { onSelect(profile.id); setOpen(false); }}
                  >
                    <span className="scope-avatar" aria-hidden="true">{letter}</span>
                    <span className="scope-option-copy">
                      <strong>{profile.displayName}</strong>
                      <small>{ages[profile.ageGroup]}</small>
                    </span>
                    <span className="course-picker-check" aria-hidden="true">
                      {active && <Check size={15} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function SidebarNav({
  section,
  onSelect,
  onOpenGroups,
}: {
  section: WorkspaceSection;
  onSelect: (next: WorkspaceSection) => void;
  onOpenGroups: () => void;
}) {
  const navRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useLayoutEffect(() => {
    function syncIndicator() {
      const active = itemRefs.current[section];
      const indicator = indicatorRef.current;
      if (!active || !indicator) return;
      indicator.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
      indicator.style.width = `${active.offsetWidth}px`;
      indicator.style.height = `${active.offsetHeight}px`;
      indicator.style.opacity = "1";
    }

    syncIndicator();
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncIndicator);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [section]);

  return (
    <nav className="sidebar-nav" aria-label="Không gian gia đình" ref={navRef}>
      <span className="nav-indicator" ref={indicatorRef} aria-hidden="true" />
      {workspaceNav.map(item => (
        <button
          key={item.id}
          type="button"
          ref={el => { itemRefs.current[item.id] = el; }}
          className="nav-control"
          aria-current={section === item.id ? "page" : undefined}
          onClick={() => onSelect(item.id)}
        >
          <item.icon size={18} aria-hidden="true" />
          <span>{item.label}</span>
        </button>
      ))}
      <button type="button" className="nav-control group-settings" onClick={onOpenGroups}>
        <Settings2 size={18} aria-hidden="true" />
        <span>Nhóm gia đình</span>
      </button>
    </nav>
  );
}

function Brand({ onHome }: { onHome?: () => void }) {
  return <Link href="/" className="brand" onClick={onHome}><TeamMediciLogo size={38} className="brand-logo" /><span>Team Medici</span></Link>;
}

const googleAuthErrors: Record<string, string> = {
  google_unconfigured: "Chưa cấu hình GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET trong file .env.",
  google_cancelled: "Bạn đã hủy đăng nhập bằng Google.",
  google_invalid_state: "Phiên xác thực Google đã hết hạn. Vui lòng thử lại.",
  google_unverified: "Tài khoản Google này chưa xác minh email.",
  google_failed: "Không thể đăng nhập bằng Google lúc này. Vui lòng thử lại.",
};

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

function AuthScreen({ onAuthenticated, error }: { onAuthenticated: () => void; error: string }) {
  const [register, setRegister] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState(() => {
    if (typeof window === "undefined") return "";
    const code = new URLSearchParams(window.location.search).get("auth_error");
    return code ? googleAuthErrors[code] ?? "" : "";
  });
  const [passwordValue, setPasswordValue] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [verifying, setVerifying] = useState<{ email: string; delivery: "email" | "console" } | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpNotice, setOtpNotice] = useState("");
  const turnstileRequired = isTurnstileEnabled();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.has("auth_error")) {
      url.searchParams.delete("auth_error");
      window.history.replaceState({}, "", url.pathname + url.search);
    }
  }, []);

  const checks = {
    length: passwordValue.length >= 12,
    upper: /[A-Z]/.test(passwordValue),
    lower: /[a-z]/.test(passwordValue),
    number: /\d/.test(passwordValue),
  };
  const passedCount = Object.values(checks).filter(Boolean).length;
  const passwordValid = passedCount === 4;
  const confirmMismatch = register && confirmPassword.length > 0 && confirmPassword !== passwordValue;

  function switchMode(nextRegister: boolean) {
    setRegister(nextRegister);
    setVerifying(null);
    setOtpCode("");
    setOtpNotice("");
    setMessage("");
    setPasswordValue("");
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirm(false);
    setTurnstileToken("");
    setTurnstileReset(n => n + 1);
  }

  async function submit(command: Command) {
    if (register) {
      if (!passwordValid) {
        setMessage("Mật khẩu cần tối thiểu 12 ký tự, gồm chữ hoa, chữ thường và chữ số.");
        return;
      }
      if (confirmPassword !== passwordValue) {
        setMessage("Mật khẩu nhập lại chưa khớp.");
        return;
      }
    }
    if (turnstileRequired && !turnstileToken) {
      setMessage("Vui lòng hoàn tất xác minh chống bot.");
      return;
    }
    setPending(true);
    setMessage("");
    try {
      const result = await api<{ ok?: boolean; requiresVerification?: boolean; email?: string; delivery?: "email" | "console" }>("/api/auth/account", {
        action: register ? "register" : "login",
        email: command.email,
        password: passwordValue,
        ...(register ? { name: command.name } : {}),
        ...(turnstileToken ? { turnstileToken } : {}),
      });
      if (result.requiresVerification && result.email) {
        setVerifying({ email: result.email, delivery: result.delivery ?? "email" });
        setOtpCode("");
        setOtpNotice("");
      } else {
        onAuthenticated();
      }
    } catch (error) {
      setMessage(errorText(error));
      if (turnstileRequired) {
        setTurnstileToken("");
        setTurnstileReset(n => n + 1);
      }
    }
    finally { setPending(false); }
  }

  async function submitVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verifying) return;
    setPending(true);
    setMessage("");
    setOtpNotice("");
    try {
      await api("/api/auth/account", { action: "verify-email", email: verifying.email, code: otpCode });
      onAuthenticated();
    } catch (error) { setMessage(errorText(error)); }
    finally { setPending(false); }
  }

  async function resendCode() {
    if (!verifying) return;
    setPending(true);
    setMessage("");
    setOtpNotice("");
    try {
      const res = await api<{ delivery?: "email" | "console" }>("/api/auth/account", { action: "resend-code", email: verifying.email });
      setVerifying(prev => prev ? { ...prev, delivery: res.delivery ?? prev.delivery } : prev);
      setOtpNotice(res.delivery === "console" ? "Đã tạo mã mới — xem trong terminal pnpm run dev." : "Đã gửi lại mã 6 số mới vào email của bạn.");
    } catch (error) { setMessage(errorText(error)); }
    finally { setPending(false); }
  }

  const strengthLabel = passedCount <= 1 ? "Yếu" : passedCount <= 3 ? "Trung bình" : "Mạnh";
  const strengthTone = passedCount <= 1 ? "weak" : passedCount <= 3 ? "medium" : "strong";

  return <main className="auth-layout">
    <div className="auth-brand">
      <div className="auth-brand-top">
        <Brand />
        <ThemeToggle />
      </div>
      <div className="auth-intro">
        <p className="auth-title">Một lịch thuốc <br />cho cả gia đình.</p>
        <p>Quản lý liều uống hằng ngày, khoảng cách giờ an toàn cho trẻ nhỏ và nhắc nhở người lớn tuổi chỉ với một chạm.</p>
        <ul className="auth-highlights">
          <li><Timer size={16} aria-hidden="true" /><span>Lịch giờ cố định & khoảng cách giờ chống uống trùng liều</span></li>
          <li><QrCode size={16} aria-hidden="true" /><span>Ghép điện thoại bằng mã QR hoặc 6 số — ông bà không cần email</span></li>
          <li><ShieldCheck size={16} aria-hidden="true" /><span>Mật khẩu mã hóa scrypt & phiên đăng nhập cookie HttpOnly</span></li>
        </ul>
      </div>
    </div>

    <section className="auth-form-wrap">
      <div className="auth-card">
        <div className="auth-tabs" role="tablist" aria-label="Chọn chế độ tài khoản">
          <button
            type="button"
            role="tab"
            aria-selected={!register}
            className={!register ? "is-active" : undefined}
            onClick={() => switchMode(false)}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={register}
            className={register ? "is-active" : undefined}
            onClick={() => switchMode(true)}
          >
            Tạo tài khoản
          </button>
        </div>

        {verifying ? (
          <div key="verify" className="auth-card-body">
            <header className="auth-card-head">
              <h1>Xác minh email của bạn</h1>
              <p>
                {verifying.delivery === "console"
                  ? <>Đang chạy local chưa gắn Resend — hãy lấy mã 6 số vừa in trong terminal <code>pnpm run dev</code> cho <strong>{verifying.email}</strong>.</>
                  : <>Nhập mã 6 chữ số chúng tôi vừa gửi tới <strong>{verifying.email}</strong> (kiểm tra cả mục Spam nếu chưa thấy).</>}
              </p>
            </header>

            <form className="fields" onSubmit={submitVerify}>
              <label>
                Mã xác minh 6 số
                <input
                  name="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  placeholder="123456"
                  value={otpCode}
                  onChange={event => setOtpCode(event.currentTarget.value.replace(/\D/g, "").slice(0, 6))}
                  className="otp-input"
                />
              </label>
              {otpNotice && <p className="notice" role="status">{otpNotice}</p>}
              {message && <p className="error" role="alert">{message}</p>}
              <button className="primary auth-submit-btn" disabled={pending || otpCode.length !== 6}>
                {pending ? "Đang xác minh…" : "Xác nhận & Đăng nhập"}
              </button>
            </form>

            <div className="otp-actions">
              <button type="button" className="text-button" disabled={pending} onClick={() => void resendCode()}>
                Gửi lại mã mới
              </button>
              <button type="button" className="text-button" disabled={pending} onClick={() => switchMode(register)}>
                Đổi email khác
              </button>
            </div>
          </div>
        ) : (
        <div key={register ? "register" : "login"} className="auth-card-body">
          <header className="auth-card-head">
            <h1>{register ? "Tạo tài khoản gia đình" : "Chào mừng trở lại"}</h1>
            <p>{register ? "Đăng ký bằng Google hoặc email để lập nhóm quản lý lịch thuốc." : "Đăng nhập để xem lịch thuốc và tiến độ cả nhà hôm nay."}</p>
          </header>

          <a href="/api/auth/google" className="google-auth-btn">
            <GoogleIcon />
            <span>{register ? "Đăng ký nhanh với Google" : "Tiếp tục với Google"}</span>
          </a>

          <div className="auth-divider" role="separator">
            <span>hoặc dùng email</span>
          </div>

          <form className="fields" onSubmit={formValues(fields => Object.fromEntries(fields), submit)}>
            {register && (
              <label>
                Họ và tên
                <input name="name" required maxLength={80} placeholder="VD: Nguyễn Văn A" autoComplete="name" />
              </label>
            )}

            <label>
              Email
              <span className="input-with-icon">
                <Mail size={16} aria-hidden="true" className="input-lead-icon" />
                <input name="email" type="email" required placeholder="ban@example.com" autoComplete="email" />
              </span>
            </label>

            <label>
              Mật khẩu
              <span className="input-with-icon">
                <Lock size={16} aria-hidden="true" className="input-lead-icon" />
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={register ? 12 : 1}
                  maxLength={128}
                  value={passwordValue}
                  onChange={event => setPasswordValue(event.currentTarget.value)}
                  placeholder={register ? "Tối thiểu 12 ký tự" : "Nhập mật khẩu của bạn"}
                  autoComplete={register ? "new-password" : "current-password"}
                />
                <button
                  type="button"
                  className="input-eye-btn"
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  onClick={() => setShowPassword(v => !v)}
                >
                  {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </span>
            </label>

            {register && (
              <>
                <div className="pw-meter" aria-live="polite">
                  <div className="pw-meter-head">
                    <span>Độ mạnh mật khẩu</span>
                    {passwordValue.length > 0 && <strong className={`pw-tone-${strengthTone}`}>{strengthLabel}</strong>}
                  </div>
                  <div className="pw-bars" aria-hidden="true">
                    {[1, 2, 3, 4].map(step => (
                      <span key={step} className={passedCount >= step ? `pw-bar-on pw-tone-${strengthTone}` : undefined} />
                    ))}
                  </div>
                  <ul className="pw-checklist">
                    <li className={checks.length ? "is-met" : undefined}><Check size={13} aria-hidden="true" />Ít nhất 12 ký tự</li>
                    <li className={checks.upper ? "is-met" : undefined}><Check size={13} aria-hidden="true" />Có chữ hoa (A-Z)</li>
                    <li className={checks.lower ? "is-met" : undefined}><Check size={13} aria-hidden="true" />Có chữ thường (a-z)</li>
                    <li className={checks.number ? "is-met" : undefined}><Check size={13} aria-hidden="true" />Có chữ số (0-9)</li>
                  </ul>
                </div>

                <label>
                  Nhập lại mật khẩu
                  <span className="input-with-icon">
                    <Lock size={16} aria-hidden="true" className="input-lead-icon" />
                    <input
                      name="confirmPassword"
                      type={showConfirm ? "text" : "password"}
                      required
                      minLength={12}
                      maxLength={128}
                      value={confirmPassword}
                      onChange={event => setConfirmPassword(event.currentTarget.value)}
                      placeholder="Nhập lại mật khẩu ở trên"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="input-eye-btn"
                      aria-label={showConfirm ? "Ẩn mật khẩu nhập lại" : "Hiện mật khẩu nhập lại"}
                      onClick={() => setShowConfirm(v => !v)}
                    >
                      {showConfirm ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                    </button>
                  </span>
                  {confirmMismatch && <small className="field-error">Mật khẩu nhập lại chưa khớp.</small>}
                </label>
              </>
            )}

            <TurnstileWidget resetKey={turnstileReset} onToken={setTurnstileToken} />

            {(message || error) && <p className="error" role="alert">{message || error}</p>}
            <button
              className="primary auth-submit-btn"
              disabled={pending || (register && (!passwordValid || confirmPassword !== passwordValue)) || (turnstileRequired && !turnstileToken)}
            >
              {pending ? "Đang xử lý…" : register ? "Tạo tài khoản bằng Email" : "Đăng nhập bằng Email"}
            </button>
          </form>

          <p className="auth-security-note">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>Dữ liệu sức khỏe được bảo vệ bằng mã hóa mật khẩu scrypt, xác minh email và phiên HttpOnly.</span>
          </p>
          <p className="auth-legal-links">
            <Link href="/privacy">Chính sách bảo mật</Link>
            <span aria-hidden="true">·</span>
            <Link href="/terms">Điều khoản sử dụng</Link>
          </p>
        </div>
        )}
      </div>
    </section>
  </main>;
}

function DoseCard({
  dose,
  timezone,
  variant = "timeline",
  onConfirm,
  onEdit,
  onDragStart,
  onDragEnd,
}: {
  dose: Dose;
  timezone: string;
  variant?: "kanban" | "timeline";
  onConfirm: () => void;
  onEdit?: () => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}) {
  const actualDate = dose.actualAt && new Date(dose.actualAt);
  const sameDay = actualDate && new Intl.DateTimeFormat("sv-SE", { timeZone: timezone, dateStyle: "short" }).format(actualDate) === dose.date;
  const actual = actualDate && new Intl.DateTimeFormat("vi-VN", { timeZone: timezone, timeStyle: "short", ...(sameDay ? {} : { dateStyle: "short" }) }).format(actualDate);

  if (variant === "kanban") {
    const initial = dose.profileName.trim().at(0)?.toUpperCase() ?? "?";
    return <article
      id={`dose-${dose.id}`}
      tabIndex={-1}
      draggable={dose.canConfirm}
      onDragStart={event => {
        if (!dose.canConfirm) return;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", dose.id);
        onDragStart?.();
      }}
      onDragEnd={onDragEnd}
      className={`dose-card trello-card ${dose.status.toLowerCase()}${dose.canConfirm ? " is-draggable" : ""}`}
    >
      <div className="trello-card-top">
        <span className="trello-time-pill">
          {dose.scheduleType === "INTERVAL" ? <Timer size={13} aria-hidden="true" /> : <Clock3 size={13} aria-hidden="true" />}
          <time dateTime={dose.scheduledAt}>{dose.time}</time>
          <span className="trello-pill-sep" aria-hidden="true">·</span>
          <span>{statusText[dose.status]}</span>
        </span>
        {dose.scheduleType === "INTERVAL" && dose.intervalHours && (
          <span className="trello-interval-pill">Cách {dose.intervalHours}h</span>
        )}
        {dose.minutesOverdue !== null && (
          <span className="trello-overdue-pill">Trễ {formatDelay(dose.minutesOverdue).toLowerCase()}</span>
        )}
        <span className="trello-top-actions">
          {dose.canEdit && onEdit && (
            <button type="button" className="trello-icon-btn" aria-label={`Sửa lịch ${dose.name}`} title="Sửa lịch thuốc" onClick={onEdit}>
              <Pencil size={14} aria-hidden="true" />
            </button>
          )}
          {dose.canConfirm && (
            <span className="trello-grip" aria-hidden="true" title="Kéo sang cột Đã uống để ghi nhận">
              <GripVertical size={15} />
            </span>
          )}
        </span>
      </div>

      <div className="trello-card-body">
        <h3>{dose.name}</h3>
        {dose.dosage && <p className="trello-dosage">{dose.dosage}</p>}
        {dose.instruction && <p className="trello-instruction">{dose.instruction}</p>}
        {dose.nextEligibleAt && (
          <p className="trello-cooldown">
            <Timer size={13} aria-hidden="true" />
            <span>
              Đợi đủ {dose.intervalHours}h · Được uống lại từ <strong>{dose.time}</strong>
              {dose.recordedByName ? ` (liều trước: ${dose.recordedByName})` : ""}
            </span>
          </p>
        )}
      </div>

      {actual && dose.timing && (
        <p className="trello-actual">
          <CircleCheck size={14} aria-hidden="true" />
          <span>Uống lúc <time dateTime={dose.actualAt ?? undefined}>{actual}</time></span>
          {dose.scheduleType === "FIXED_TIME" && (
            <span className={dose.timing !== "ON_TIME" ? "taken-off-schedule" : "taken-on-schedule"}>{timingText[dose.timing]}</span>
          )}
          {dose.recordedByName && <span className="trello-recorder">· {dose.recordedByName}</span>}
        </p>
      )}

      <footer className="trello-card-footer">
        <span className="trello-assignee">
          <span className="trello-avatar" aria-hidden="true">{initial}</span>
          <span className="trello-assignee-name">{dose.profileName}</span>
        </span>
        {dose.canConfirm && (
          <button type="button" className="quiet trello-confirm" onClick={onConfirm}>
            <Check size={15} aria-hidden="true" />
            Ghi nhận
            <span className="sr-only"> đã uống {dose.name}</span>
          </button>
        )}
      </footer>
    </article>;
  }

  return <article id={`dose-${dose.id}`} tabIndex={-1} className={`dose-card ${dose.status.toLowerCase()}`}>
    <div className="scheduled"><time dateTime={dose.scheduledAt}>{dose.time}</time><span>{dose.scheduleType === "INTERVAL" ? `Cách ${dose.intervalHours}h` : "Theo lịch"}</span></div>
    <div className="dose-details">
      <h3>{dose.name}</h3>
      <p className="dose-meta">{dose.profileName}{dose.dosage && <> · {dose.dosage}</>}</p>
      {dose.instruction && <p className="instructions">{dose.instruction}</p>}
      {dose.nextEligibleAt && <p className="trello-cooldown"><Timer size={13} aria-hidden="true" /><span>Đợi đủ {dose.intervalHours}h · Uống lại từ <strong>{dose.time}</strong></span></p>}
    </div>
    <div className="dose-result">
      <p className="dose-state"><span className="dose-status">{statusText[dose.status]}</span>{dose.minutesOverdue !== null && <span className="overdue-duration">Trễ {formatDelay(dose.minutesOverdue).toLowerCase()}</span>}</p>
      {actual && dose.timing && <p className="actual-time">Uống lúc <time dateTime={dose.actualAt ?? undefined}>{actual}</time>{dose.scheduleType === "FIXED_TIME" && <span className={dose.timing !== "ON_TIME" ? "taken-off-schedule" : ""}>{timingText[dose.timing]}</span>}{dose.recordedByName && <span>· {dose.recordedByName}</span>}</p>}
      <div className="actions">
        {dose.canConfirm && <button className="quiet dose-confirm" onClick={onConfirm}><Check size={16} aria-hidden="true" />Ghi nhận<span className="sr-only"> đã uống {dose.name}</span></button>}
        {dose.canEdit && onEdit && <button type="button" className="quiet" onClick={onEdit}><Pencil size={15} aria-hidden="true" />Sửa</button>}
      </div>
    </div>
  </article>;
}

function InviteCodeBanner({
  code,
  familyName,
  pending,
  onRotate,
}: {
  code: string;
  familyName?: string;
  pending: boolean;
  onRotate: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const formatted = code.match(/.{1,4}/g)?.join(" · ") ?? code;

  function copyCode() {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(code).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      });
    }
  }

  return <section className="invite-banner" aria-label="Mã mời vào nhóm">
    <div className="invite-banner-head">
      <span className="invite-banner-icon" aria-hidden="true"><UserPlus size={18} /></span>
      <div>
        <h3>Mã mời vào nhóm{familyName ? ` ${familyName}` : ""}</h3>
        <p>Gửi mã này cho người thân đã có tài khoản Team Medici. Đổi mã mới bất cứ lúc nào để hủy mã cũ.</p>
      </div>
    </div>
    <div className="invite-banner-row">
      <strong className="invite-banner-code" aria-label={`Mã mời ${code}`}>{formatted}</strong>
      <div className="invite-banner-actions">
        <button type="button" className="invite-rotate-btn" disabled={pending} onClick={onRotate} title="Hủy mã cũ và tạo mã mời mới">
          <RefreshCw size={15} aria-hidden="true" />
          Đổi mã mới
        </button>
        <button type="button" className="invite-copy-btn" onClick={copyCode}>
          {copied ? <><Check size={16} aria-hidden="true" />Đã sao chép</> : <><Copy size={16} aria-hidden="true" />Sao chép mã</>}
        </button>
      </div>
    </div>
  </section>;
}

function GroupForms({ send, pending }: { send: (command: Command) => void; pending: boolean }) {
  const [inviteCode, setInviteCode] = useState("");

  return <div className="group-forms">
    <form className="fields group-card" onSubmit={formValues(fields => ({ action: "create-family", name: fields.get("name") }), send)}>
      <div className="group-card-head">
        <h2><Plus size={17} aria-hidden="true" />Tạo nhóm mới</h2>
        <p>Bạn sẽ là quản trị viên, có thể tạo hồ sơ cho người lớn tuổi và trẻ nhỏ.</p>
      </div>
      <label>Tên gia đình<input name="name" required maxLength={80} placeholder="VD: Gia đình nhà A" /></label>
      <button className="primary group-card-submit" disabled={pending}>{pending ? "Đang tạo…" : "Tạo nhóm"}</button>
    </form>
    <form className="fields group-card" onSubmit={event => {
      event.preventDefault();
      if (inviteCode.length === 12) send({ action: "join-family", inviteCode });
    }}>
      <div className="group-card-head">
        <h2><KeyRound size={17} aria-hidden="true" />Tham gia nhóm</h2>
        <p>Nhập hoặc dán mã mời 12 ký tự do quản trị viên gia đình gửi.</p>
      </div>
      <label>Mã mời tài khoản
        <input
          name="inviteCode"
          value={inviteCode}
          onChange={event => setInviteCode(event.currentTarget.value.replace(/[^0-9a-fA-F]/g, "").toUpperCase().slice(0, 12))}
          required
          minLength={12}
          maxLength={20}
          placeholder="VD: A1B2C3D4E5F6"
          autoComplete="off"
          className="invite-input"
        />
      </label>
      <button className="secondary group-card-submit" disabled={pending || inviteCode.length !== 12}>{pending ? "Đang tham gia…" : "Tham gia"}</button>
    </form>
  </div>;
}

function ViewModeSwitch({
  view,
  onChange,
}: {
  view: "board" | "timeline";
  onChange: (next: "board" | "timeline") => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const btnRefs = useRef<Record<"board" | "timeline", HTMLButtonElement | null>>({
    board: null,
    timeline: null,
  });

  useLayoutEffect(() => {
    function sync() {
      const active = btnRefs.current[view];
      const indicator = indicatorRef.current;
      if (!active || !indicator) return;
      indicator.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
      indicator.style.width = `${active.offsetWidth}px`;
      indicator.style.height = `${active.offsetHeight}px`;
      indicator.style.opacity = "1";
    }
    sync();
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, [view]);

  return (
    <div className="segmented" aria-label="Cách xem lịch" ref={containerRef}>
      <span className="segmented-indicator" ref={indicatorRef} aria-hidden="true" />
      <button
        type="button"
        ref={el => { btnRefs.current.board = el; }}
        aria-pressed={view === "board"}
        onClick={() => onChange("board")}
      >
        <LayoutGrid size={17} aria-hidden="true" />
        Kanban
      </button>
      <button
        type="button"
        ref={el => { btnRefs.current.timeline = el; }}
        aria-pressed={view === "timeline"}
        onClick={() => onChange("timeline")}
      >
        <List size={17} aria-hidden="true" />
        Theo giờ
      </button>
    </div>
  );
}

function ProfileSelectPopover({
  profiles,
  value,
  onChange,
}: {
  profiles: Profile[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const current = profiles.find(profile => profile.id === value) ?? profiles[0];
  const initial = current?.displayName.trim().at(0)?.toUpperCase() ?? "?";

  return (
    <div className="profile-select-anchor" ref={ref}>
      <input type="hidden" name="profileId" value={current?.id ?? ""} />
      <button
        type="button"
        className="profile-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(prev => !prev)}
      >
        <span className="scope-avatar" aria-hidden="true">{initial}</span>
        <span className="profile-select-text">
          <strong>{current?.displayName}</strong>
          {current && <small>{ages[current.ageGroup]}</small>}
        </span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={`scope-chevron${open ? " picker-chevron-open" : ""}`}
        />
      </button>

      {open && (
        <ul id={menuId} role="listbox" aria-label="Chọn hồ sơ" className="scope-menu profile-select-menu">
          {profiles.map(profile => {
            const active = profile.id === current?.id;
            const letter = profile.displayName.trim().at(0)?.toUpperCase() ?? "?";
            return (
              <li key={profile.id} role="option" aria-selected={active}>
                <button
                  type="button"
                  className={`scope-option${active ? " is-selected" : ""}`}
                  onClick={() => { onChange(profile.id); setOpen(false); }}
                >
                  <span className="scope-avatar" aria-hidden="true">{letter}</span>
                  <span className="scope-option-copy">
                    <strong>{profile.displayName}</strong>
                    <small>{ages[profile.ageGroup]}</small>
                  </span>
                  <span className="course-picker-check" aria-hidden="true">
                    {active && <Check size={15} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type SelectOption = { value: string; label: string; hint?: string };

function OptionSelectPopover({
  name,
  label,
  value,
  options,
  onChange,
}: {
  name: string;
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const current = options.find(opt => opt.value === value) ?? options[0];

  return (
    <div className="profile-select-anchor" ref={ref}>
      <input type="hidden" name={name} value={current?.value ?? ""} />
      <button
        type="button"
        className="profile-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(prev => !prev)}
      >
        <span className="profile-select-text">
          <strong>{current?.label}</strong>
          {current?.hint && <small>{current.hint}</small>}
        </span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={`scope-chevron${open ? " picker-chevron-open" : ""}`}
        />
      </button>

      {open && (
        <ul id={menuId} role="listbox" aria-label={label} className="scope-menu profile-select-menu">
          {options.map(opt => {
            const active = opt.value === current?.value;
            return (
              <li key={opt.value} role="option" aria-selected={active}>
                <button
                  type="button"
                  className={`scope-option${active ? " is-selected" : ""}`}
                  onClick={() => { onChange(opt.value); setOpen(false); }}
                >
                  <span className="scope-option-copy">
                    <strong>{opt.label}</strong>
                    {opt.hint && <small>{opt.hint}</small>}
                  </span>
                  <span className="course-picker-check" aria-hidden="true">
                    {active && <Check size={15} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function MedicationForm({
  profiles,
  defaultProfileId,
  medication,
  today,
  pending,
  onCancel,
  send,
}: {
  profiles: Profile[];
  defaultProfileId?: string;
  medication?: MedicationRecord;
  today: string;
  pending: boolean;
  onCancel: () => void;
  send: (command: Command) => void;
}) {
  const [profileId, setProfileId] = useState(medication?.profileId ?? defaultProfileId ?? profiles[0]?.id ?? "");
  const [scheduleType, setScheduleType] = useState<"FIXED_TIME" | "INTERVAL">(medication?.scheduleType ?? "FIXED_TIME");
  const [intervalHours, setIntervalHours] = useState(String(medication?.intervalHours ?? 4));
  const [startDate, setStartDate] = useState(medication?.startDate ?? today);
  const [endDate, setEndDate] = useState(medication?.endDate ?? "");
  const [privacy, setPrivacy] = useState<string>(medication?.privacy ?? "PUBLIC");
  const [confirmDelete, setConfirmDelete] = useState(false);

  function handleStartChange(nextStart: string) {
    setStartDate(nextStart);
    if (endDate && endDate < nextStart) setEndDate(nextStart);
  }

  return <form className="fields" onSubmit={formValues(fields => ({
    action: medication ? "edit-medication" : "medication",
    medicationId: medication?.id,
    profileId,
    name: fields.get("name"),
    dosage: fields.get("dosage"),
    instruction: fields.get("instruction") ?? "",
    privacy: fields.get("privacy"),
    scheduleType,
    times: scheduleType === "FIXED_TIME"
      ? String(fields.get("times") ?? "").split(",").map(value => value.trim()).filter(Boolean)
      : [],
    intervalHours: scheduleType === "INTERVAL" ? Number(intervalHours) : undefined,
    startDate,
    endDate: endDate || undefined,
  }), send)}>
    {!medication && (
      <div className="field-group">
        <span className="field-label">Hồ sơ</span>
        <ProfileSelectPopover profiles={profiles} value={profileId} onChange={setProfileId} />
      </div>
    )}
    <div className="form-row">
      <label>Tên thuốc<input name="name" defaultValue={medication?.name} required maxLength={120} placeholder="VD: Siro hạ sốt Hapacol" /></label>
      <label>Liều dùng<input name="dosage" defaultValue={medication?.dosage} required maxLength={80} placeholder="VD: 1 viên hoặc 5 ml" /></label>
    </div>

    <div className="field-group">
      <span className="field-label">Kiểu lịch uống</span>
      <div className="schedule-type-switch" role="group" aria-label="Kiểu lịch uống">
        <button type="button" className={scheduleType === "FIXED_TIME" ? "is-active" : undefined} onClick={() => setScheduleType("FIXED_TIME")}>
          <Clock3 size={15} aria-hidden="true" />Giờ cố định hằng ngày
        </button>
        <button type="button" className={scheduleType === "INTERVAL" ? "is-active" : undefined} onClick={() => setScheduleType("INTERVAL")}>
          <Timer size={15} aria-hidden="true" />Cách nhau theo số giờ
        </button>
      </div>
    </div>

    {scheduleType === "FIXED_TIME" ? (
      <label>
        Giờ uống hằng ngày
        <input name="times" defaultValue={medication?.timesOfDay.join(", ") ?? ""} required placeholder="08:00, 20:00" aria-describedby="times-help" />
        <small id="times-help">Nhập theo giờ của nhóm, cách nhau bằng dấu phẩy.</small>
      </label>
    ) : (
      <div className="field-group">
        <label>
          Khoảng cách tối thiểu giữa 2 liều (giờ)
          <input
            name="intervalHours"
            type="number"
            min="0.5"
            max="48"
            step="0.5"
            required
            value={intervalHours}
            onChange={event => setIntervalHours(event.currentTarget.value)}
            aria-describedby="interval-help"
          />
          <small id="interval-help">Tự tính giờ được uống lại từ thời điểm uống thực tế — tránh uống trùng liều.</small>
        </label>
        <div className="interval-presets" aria-label="Chọn nhanh khoảng cách giờ">
          {[4, 6, 8, 12].map(h => (
            <button
              key={h}
              type="button"
              className={`interval-preset-btn${Number(intervalHours) === h ? " is-active" : ""}`}
              onClick={() => setIntervalHours(String(h))}
            >
              {h} giờ
            </button>
          ))}
        </div>
      </div>
    )}

    <div className="form-row">
      <div className="field-group">
        <span className="field-label">Bắt đầu</span>
        <DatePopoverPicker variant="field" name="startDate" value={startDate} today={today} onChange={handleStartChange} />
      </div>
      <div className="field-group">
        <span className="field-label">Kết thúc</span>
        <DatePopoverPicker variant="field" name="endDate" value={endDate} today={today} min={startDate} allowClear align="end" placeholder="Không giới hạn" onChange={setEndDate} />
      </div>
    </div>
    <label>Hướng dẫn<textarea name="instruction" defaultValue={medication?.instruction ?? ""} maxLength={500} rows={2} /></label>
    <div className="field-group">
      <span className="field-label">Quyền xem</span>
      <OptionSelectPopover
        name="privacy"
        label="Quyền xem"
        value={privacy}
        onChange={setPrivacy}
        options={[
          { value: "PUBLIC", label: "Chia sẻ với gia đình", hint: "Mọi thành viên thấy tên thuốc và trạng thái" },
          { value: "STATUS_ONLY", label: "Chỉ chia sẻ trạng thái", hint: "Ẩn tên thuốc, chỉ hiện đã uống hay chưa" },
          { value: "PRIVATE", label: "Riêng tư", hint: "Chỉ chủ hồ sơ nhìn thấy lịch thuốc này" },
        ]}
      />
    </div>

    {medication && (
      <div className="med-manage-bar">
        <button
          type="button"
          className="secondary"
          disabled={pending}
          onClick={() => send({ action: "toggle-medication", medicationId: medication.id, isActive: !medication.isActive })}
        >
          {medication.isActive ? <><Pause size={15} aria-hidden="true" />Tạm ngưng</> : <><Play size={15} aria-hidden="true" />Bật lại lịch</>}
        </button>
        {confirmDelete ? (
          <div className="actions">
            <button type="button" className="secondary" disabled={pending} onClick={() => setConfirmDelete(false)}>Thôi</button>
            <button type="button" className="danger" disabled={pending} onClick={() => send({ action: "delete-medication", medicationId: medication.id })}>
              <Trash2 size={15} aria-hidden="true" />Chắc chắn xóa
            </button>
          </div>
        ) : (
          <button type="button" className="danger-link" disabled={pending} onClick={() => setConfirmDelete(true)}>
            <Trash2 size={15} aria-hidden="true" />Xóa đơn thuốc
          </button>
        )}
      </div>
    )}

    <div className="dialog-actions">
      <button className="secondary" type="button" disabled={pending} onClick={onCancel}>Hủy</button>
      <button className="primary" disabled={pending}>{pending ? "Đang lưu…" : medication ? "Lưu thay đổi" : "Lưu lịch thuốc"}</button>
    </div>
  </form>;
}

function ProfileForm({ profile, pending, send }: { profile?: Profile; pending: boolean; send: (command: Command) => void }) {
  const [age, setAge] = useState<string>(profile?.ageGroup ?? "SENIOR");
  const [mode, setMode] = useState<string>(profile?.uiMode ?? "SIMPLE");

  return <form className="fields" onSubmit={formValues(fields => ({
    action: profile ? "edit-profile" : "profile",
    profileId: profile?.id,
    ...Object.fromEntries(fields),
  }), send)}>
    <label>Tên hiển thị<input name="displayName" defaultValue={profile?.displayName} required maxLength={80} /></label>
    <div className="field-group">
      <span className="field-label">Độ tuổi</span>
      <OptionSelectPopover
        name="ageGroup"
        label="Chọn độ tuổi"
        value={age}
        onChange={value => {
          setAge(value);
          if (!profile) setMode(value === "SENIOR" ? "SIMPLE" : "STANDARD");
        }}
        options={[
          { value: "CHILD", label: ages.CHILD, hint: "Trẻ 0–6 tuổi, phụ huynh quản lý hoàn toàn" },
          { value: "ADULT", label: ages.ADULT, hint: "Từ 13 tuổi trở lên hoặc tự theo dõi" },
          { value: "SENIOR", label: ages.SENIOR, hint: "Ghép QR / mã 6 số, ưu tiên chữ lớn dễ bấm" },
        ]}
      />
    </div>
    <div className="field-group">
      <span className="field-label">Giao diện</span>
      <OptionSelectPopover
        name="uiMode"
        label="Chọn giao diện"
        value={mode}
        onChange={setMode}
        options={[
          { value: "SIMPLE", label: "Chữ lớn", hint: "Tập trung 1 cữ tiếp theo, nút bấm to rõ" },
          { value: "STANDARD", label: "Tiêu chuẩn", hint: "Hiển thị đầy đủ danh sách cữ và chuỗi ngày" },
        ]}
      />
    </div>
    <button className="primary" disabled={pending}>{pending ? "Đang lưu…" : "Lưu hồ sơ"}</button>
  </form>;
}

function ProfileSettings({ profile, canDelete, pending, error, send, onClose, clearError }: {
  profile: Profile;
  canDelete: boolean;
  pending: boolean;
  error: string;
  send: (command: Command) => void;
  onClose: () => void;
  clearError: () => void;
}) {
  const [step, setStep] = useState<"edit" | "review" | "confirm">("edit");
  const [name, setName] = useState("");
  const focus = useCallback((element: HTMLElement | null) => { element?.focus(); }, []);

  function goTo(next: typeof step) {
    clearError();
    setName("");
    setStep(next);
  }

  if (step === "edit") return <Sheet title="Chỉnh sửa hồ sơ" description={profile.displayName} icon={Pencil} onClose={onClose} locked={pending}>
    {error && <p className="error" role="alert">{error}</p>}
    <ProfileForm profile={profile} pending={pending} send={send} />
    {canDelete && <div className="profile-removal"><button className="danger-link" disabled={pending} onClick={() => goTo("review")}>Xóa hồ sơ</button></div>}
  </Sheet>;

  return <Sheet title={step === "review" ? "Xem lại trước khi xóa" : "Xác nhận xóa hồ sơ"} icon={TriangleAlert} tone="danger" onClose={onClose} locked={pending}>
    <p className="removal-summary">Xóa <strong>{profile.displayName}</strong> sẽ xóa lịch thuốc, lịch sử uống và ngắt kết nối các thiết bị của hồ sơ này. Bạn không thể khôi phục dữ liệu đã xóa.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {step === "review" ? <div className="actions removal-actions">
      <button className="secondary" ref={focus} onClick={() => goTo("edit")}>Quay lại</button>
      <button className="danger-link" onClick={() => goTo("confirm")}>Tiếp tục xóa</button>
    </div> : <form className="fields" onSubmit={event => {
      event.preventDefault();
      if (!pending && name === profile.displayName) send({ action: "delete-profile", profileId: profile.id, confirmName: name });
    }}>
      <label>Nhập đúng tên hồ sơ để xác nhận<input ref={focus} value={name} onChange={event => setName(event.target.value)} required maxLength={80} autoComplete="off" /></label>
      <div className="actions">
        <button type="button" className="secondary" disabled={pending} onClick={() => goTo("review")}>Quay lại</button>
        <button className="danger" disabled={pending || name !== profile.displayName}>{pending ? "Đang xóa…" : "Xóa vĩnh viễn"}</button>
      </div>
    </form>}
  </Sheet>;
}

export function FamilyApp() {
  const [data, setData] = useState<FamilyData>();
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [family, setFamily] = useState("");
  const [date, setDate] = useState("");
  const [streakMonth, setStreakMonth] = useState("");
  const [person, setPerson] = useState("");
  const [section, setSection] = useState<WorkspaceSection>("schedule");
  const [view, setView] = useState<"board" | "timeline">("board");
  const [panel, setPanel] = useState<"profile" | "medication" | "groups" | "devices" | null>(null);
  const [confirming, setConfirming] = useState<Dose | null>(null);
  const [pairing, setPairing] = useState<Pairing & { name: string }>();
  const [editingProfile, setEditingProfile] = useState<Profile>();
  const [editingMedication, setEditingMedication] = useState<MedicationRecord>();
  const [actualMode, setActualMode] = useState<"now" | "manual">("now");
  const [actualDate, setActualDate] = useState("");
  const [actualClock, setActualClock] = useState("");
  const [draggingDose, setDraggingDose] = useState<Dose | null>(null);
  const [dropActive, setDropActive] = useState(false);

  function switchSection(next: WorkspaceSection) {
    if (next === section) return;
    setSection(next);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const query = new URLSearchParams();
      if (family) query.set("family", family);
      if (date) query.set("date", date);
      if (streakMonth) query.set("month", streakMonth);
      const response = await fetch(`/api/family?${query}`, { signal, cache: "no-store" });
      const value = await response.json();
      if (signal?.aborted) return;
      if (response.status === 401) startTransition(() => setData(undefined));
      else if (!response.ok) throw new ApiError(response.status, value.error);
      else startTransition(() => setData(value));
    } catch (error) { if (!signal?.aborted) setError(errorText(error)); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [family, date, streakMonth]);

  useEffect(() => {
    const request = new AbortController();
    const initial = window.setTimeout(() => void refresh(request.signal), 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh(request.signal);
    }, 15_000);
    return () => { request.abort(); window.clearTimeout(initial); window.clearInterval(timer); };
  }, [refresh]);

  async function send(command: Command) {
    setError("");

    // Optimistic instant path for confirming a fixed-time dose
    if (command.action === "confirm" && confirming && confirming.scheduleType === "FIXED_TIME" && data?.board) {
      const previousData = data;
      const targetDose = confirming;
      const optimisticActual = typeof command.actualAt === "string" ? command.actualAt : new Date().toISOString();
      const scheduledMs = Date.parse(targetDose.scheduledAt);
      const actualMs = Date.parse(optimisticActual);
      const diffMins = Math.floor(actualMs / 60_000) - Math.floor(scheduledMs / 60_000);
      const optimisticTiming: "EARLY" | "LATE" | "ON_TIME" = diffMins < 0 ? "EARLY" : diffMins > 0 ? "LATE" : "ON_TIME";

      setConfirming(null);
      startTransition(() => {
        setData(current => {
          if (!current?.board) return current;
          return {
            ...current,
            board: {
              ...current.board,
              doses: current.board.doses.map(d =>
                d.id === targetDose.id
                  ? { ...d, status: "TAKEN", minutesOverdue: null, actualAt: optimisticActual, timing: optimisticTiming, canConfirm: false, recordedByName: current.user.name }
                  : d
              ),
            },
          };
        });
      });
      setNotice("Đã ghi nhận giờ uống.");

      try {
        await api<{ actualAt?: string }>("/api/family", { familyId: data.familyId, ...command });
        void refresh();
      } catch (error) {
        setData(previousData);
        setError(errorText(error));
      }
      return;
    }

    setPending(true);
    try {
      const result = await api<{ familyId?: string; actualAt?: string; inviteCode?: string }>("/api/family", { familyId: data?.familyId, ...command });

      if (command.action === "rotate-invite" && result.inviteCode) {
        startTransition(() => {
          setData(current => current ? { ...current, inviteCode: result.inviteCode } : current);
        });
        setNotice("Đã tạo mã mời mới và hủy mã cũ.");
        return;
      }

      // Close dialogs immediately on POST success, then sync fresh state in background
      setPanel(null);
      setConfirming(null);
      setEditingProfile(undefined);
      setEditingMedication(undefined);

      if (result.familyId && result.familyId !== family) {
        setFamily(result.familyId);
        setDate("");
        setStreakMonth("");
        setPerson("");
      } else {
        void refresh();
      }

      if (result.actualAt) setNotice("Đã ghi nhận giờ uống.");
      if (command.action === "medication") setNotice("Đã thêm lịch thuốc mới.");
      if (command.action === "profile") setNotice("Đã thêm hồ sơ thành viên.");
      if (command.action === "edit-profile") setNotice("Đã cập nhật hồ sơ.");
      if (command.action === "edit-medication") setNotice("Đã cập nhật lịch thuốc.");
      if (command.action === "toggle-medication") setNotice(command.isActive ? "Đã bật lại lịch thuốc." : "Đã tạm ngưng lịch thuốc.");
      if (command.action === "delete-medication") setNotice("Đã xóa đơn thuốc.");
      if (command.action === "delete-profile") {
        setPerson(current => current === command.profileId ? "" : current);
        setNotice("Đã xóa hồ sơ.");
      }
    } catch (error) { setError(errorText(error)); }
    finally { setPending(false); }
  }

  async function pair(profile: Board["profiles"][number]) {
    setPending(true);
    setError("");
    try {
      setPairing({ ...await api<Pairing>("/api/family", { action: "pair", familyId: data?.familyId, profileId: profile.id }), name: profile.displayName });
    } catch (error) { setError(errorText(error)); }
    finally { setPending(false); }
  }

  async function logout() {
    setError("");
    try {
      await api("/api/auth/account", { action: "logout" });
      setData(undefined); setFamily(""); setDate(""); setStreakMonth(""); setPerson(""); setPanel(null); setPairing(undefined); setEditingProfile(undefined); setEditingMedication(undefined);
      setSection("schedule"); setView("board");
    } catch (error) { setError(errorText(error)); }
  }

  if (loading) return <main className="auth-shell"><Brand /><p role="status">Đang tải Team Medici…</p></main>;
  if (!data) return <AuthScreen onAuthenticated={() => { setError(""); void refresh(); }} error={error} />;

  const board = data.board;
  const selected = data.families.find(item => item.family.id === data.familyId);
  const admin = selected?.role === "ADMIN";
  const selectedPerson = board?.profiles.find(profile => profile.id === person);
  const visible = board?.doses.filter(dose => !selectedPerson || selectedPerson.id === dose.profileId) ?? [];
  const medicationProfiles = board?.profiles.filter(profile => profile.own || (admin && !profile.linked)) ?? [];
  const canAddMedication = medicationProfiles.length > 0;
  const isToday = board?.date === board?.today;
  const visibleDate = board && new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${board.date}T00:00:00Z`));
  const lanes = [
    { name: "Cần nhắc", icon: TriangleAlert, style: "attention", items: visible.filter(dose => dose.status === "OVERDUE"), empty: "Không có cữ quá giờ." },
    { name: "Chờ uống", icon: Clock3, style: "waiting", items: visible.filter(dose => dose.status === "UPCOMING" || dose.status === "DUE"), empty: "Không có cữ đang chờ." },
    { name: "Đã uống", icon: CircleCheck, style: "done", items: visible.filter(dose => dose.status === "TAKEN"), empty: "Chưa ghi nhận cữ nào." },
  ];
  const [attentionLane, waitingLane, takenLane] = lanes;
  const firstOverdue = attentionLane.items[0];
  const cards = (doses: Dose[], variant: "kanban" | "timeline") => doses.map(dose => {
    const medRecord = board?.medications.find(m => m.id === dose.medicationId);
    return <DoseCard
      key={dose.id}
      dose={dose}
      timezone={board!.timezone}
      variant={variant}
      onConfirm={() => { setActualMode("now"); setActualDate(dose.date); setActualClock(dose.time); setConfirming(dose); setError(""); }}
      onEdit={medRecord && medRecord.canEdit ? () => { setError(""); setEditingMedication(medRecord); } : undefined}
      onDragStart={() => setDraggingDose(dose)}
      onDragEnd={() => { setDraggingDose(null); setDropActive(false); }}
    />;
  });
  const panelTitles = { profile: "Thêm hồ sơ", medication: "Thêm lịch thuốc", groups: "Nhóm gia đình", devices: "Thiết bị đã ghép" };
  const panelIcons = { profile: Users, medication: CalendarDays, groups: Users, devices: Smartphone };
  let panelContents: ReactNode;
  if (panel === "profile") panelContents = <ProfileForm pending={pending} send={command => void send(command)} />;
  if (panel === "medication" && board) panelContents = <MedicationForm
    profiles={medicationProfiles}
    defaultProfileId={medicationProfiles.find(profile => profile.id === selectedPerson?.id)?.id}
    today={board.today}
    pending={pending}
    onCancel={() => setPanel(null)}
    send={command => void send(command)}
  />;
  if (panel === "groups") panelContents = <>
    {data.inviteCode && (
      <InviteCodeBanner
        code={data.inviteCode}
        familyName={selected?.family.name}
        pending={pending}
        onRotate={() => void send({ action: "rotate-invite" })}
      />
    )}
    <GroupForms pending={pending} send={command => void send(command)} />
  </>;
  if (panel === "devices") panelContents = data.devices?.length ? <ul className="devices">{data.devices.map(device => <li key={device.id}>
    <span>{device.deviceName} · {board?.profiles.find(profile => profile.id === device.profileId)?.displayName}</span>
    <button className="quiet" disabled={pending} onClick={() => void send({ action: "revoke", sessionId: device.id })}>Ngắt kết nối</button>
  </li>)}</ul> : <p>Chưa có thiết bị nào được ghép. Bấm <strong>Mã QR ghép app</strong> ở từng thành viên để kết nối điện thoại nhận thông báo mỗi ngày.</p>;

  return <>
    <div className="admin-shell">
      <aside className="workspace-sidebar">
        <Brand onHome={() => switchSection("schedule")} />
        {board && <div className="sidebar-group">
          <span className="sidebar-group-icon"><Users size={17} aria-hidden="true" /></span>
          {data.families.length > 1 ? <select aria-label="Chọn nhóm gia đình" value={data.familyId} onChange={event => {
            setFamily(event.currentTarget.value); setPerson(""); setDate(""); setStreakMonth(""); setPairing(undefined);
          }}>{data.families.map(item => <option key={item.family.id} value={item.family.id}>{item.family.name}</option>)}</select>
            : <div><strong>{selected?.family.name}</strong><span>{board.profiles.length} thành viên</span></div>}
        </div>}
        {board && <SidebarNav section={section} onSelect={switchSection} onOpenGroups={() => setPanel("groups")} />}
        <div className="sidebar-account">
          <div className="account-identity">
            <span className="account-avatar" aria-hidden="true">{data.user.name.trim().at(0)?.toUpperCase()}</span>
            <div className="account-details"><strong>{data.user.name}</strong>{board && <span>{admin ? "Quản trị viên" : "Thành viên"}</span>}</div>
          </div>
          <div className="account-actions">
            <ThemeToggle className="account-action-btn" showLabel />
            <button type="button" className="account-action-btn" aria-label="Đăng xuất" title="Đăng xuất" onClick={() => void logout()}>
              <LogOut size={16} aria-hidden="true" />
              <span className="account-action-label">Thoát</span>
            </button>
          </div>
        </div>
      </aside>
      <main className="workspace" id="workspace">
        <div className="workspace-title">
          <div>
            <h1 id="workspace-title">{board ? workspaceNav.find(item => item.id === section)?.label : "Gia đình của bạn"}</h1>
            {!board ? <p>Tạo nhóm mới hoặc nhập mã mời của người thân.</p>
              : section === "schedule" ? <p className="workspace-context"><CalendarDays size={16} aria-hidden="true" /><time dateTime={board.date}>{visibleDate}</time></p>
              : section === "members" ? <p>{board.profiles.length} hồ sơ trong {selected?.family.name}</p>
              : <p>Theo từng đợt dùng thuốc trong gia đình.</p>}
          </div>
          {board && section === "schedule" && canAddMedication && <button className="primary" onClick={() => setPanel("medication")}><Plus size={18} aria-hidden="true" />Thêm lịch thuốc</button>}
          {board && section === "members" && <div className="actions">
            <button className="secondary" onClick={() => setPanel("devices")}><Smartphone size={17} aria-hidden="true" />Quản lý thiết bị</button>
            {admin && <button className="primary" onClick={() => setPanel("profile")}><Plus size={18} aria-hidden="true" />Thêm hồ sơ</button>}
          </div>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {!board && <GroupForms pending={pending} send={command => void send(command)} />}

        {board && <div key={section} className="section-stage">
        {section === "schedule" && <section className="daily" aria-labelledby="workspace-title">
          <div className="board-controls">
            <div className="date-controls" aria-label="Chọn ngày">
              <button type="button" className="date-step" onClick={() => setDate(adjacentDate(board.date, -1))} aria-label="Ngày trước"><ChevronLeft size={18} aria-hidden="true" /></button>
              <DatePopoverPicker value={board.date} today={board.today} onChange={setDate} />
              <button type="button" className="date-step" onClick={() => setDate(adjacentDate(board.date, 1))} aria-label="Ngày sau"><ChevronRight size={18} aria-hidden="true" /></button>
            </div>
            {!isToday && <button className="secondary today-control" onClick={() => setDate("")}>Hôm nay</button>}
            <PersonFilterPopover profiles={board.profiles} selectedId={selectedPerson?.id ?? ""} onSelect={setPerson} />
            <div className="view-controls">
              <button className="secondary refresh-control" onClick={() => void refresh()} aria-label="Làm mới lịch" title="Làm mới lịch"><RefreshCw size={16} aria-hidden="true" /></button>
              <ViewModeSwitch view={view} onChange={setView} />
            </div>
          </div>

          {visible.length > 0 && <div className="day-summary" aria-label="Tiến độ lịch thuốc">
            <div className={`summary-item ${firstOverdue ? "summary-alert" : ""}`}>
              <div className="summary-label"><TriangleAlert size={17} aria-hidden="true" /><strong>{attentionLane.items.length} cữ cần nhắc</strong></div>
              {firstOverdue ? <a className="summary-link" href={`#dose-${firstOverdue.id}`}><span>{firstOverdue.profileName} · {firstOverdue.time}</span><ArrowDown size={15} aria-hidden="true" /></a> : <p>Không có cữ quá giờ</p>}
            </div>
            <div className="summary-item">
              <div className="summary-label"><Clock3 size={17} aria-hidden="true" /><strong>{waitingLane.items.length} cữ chờ uống</strong></div>
              <p>{waitingLane.items[0] ? `Cữ tiếp theo lúc ${waitingLane.items[0].time}` : "Đã xử lý các cữ chờ"}</p>
            </div>
            <div className="summary-item summary-complete">
              <div className="summary-label"><CircleCheck size={17} aria-hidden="true" /><strong>{takenLane.items.length}/{visible.length} cữ đã uống</strong></div>
              <progress aria-label="Số cữ đã uống" value={takenLane.items.length} max={visible.length} />
            </div>
          </div>}

          {!visible.length ? <div className="empty"><Clock3 size={28} aria-hidden="true" /><h2>Chưa có cữ thuốc trong ngày này</h2><p>{canAddMedication ? "Thêm lịch thuốc hoặc chọn một ngày khác để xem." : "Chọn một ngày khác để xem lịch thuốc."}</p></div>
            : <div key={view} className="view-stage">{view === "board" ? <div className="kanban">{lanes.map(lane => {
              const isDoneLane = lane.style === "done";
              return <section
                className={`lane ${lane.style}${isDoneLane && draggingDose ? " lane-droppable" : ""}${isDoneLane && dropActive ? " is-drop-target" : ""}`}
                key={lane.name}
                onDragOver={isDoneLane && draggingDose ? event => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; if (!dropActive) setDropActive(true); } : undefined}
                onDragLeave={isDoneLane ? event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropActive(false); } : undefined}
                onDrop={isDoneLane ? event => {
                  event.preventDefault();
                  setDropActive(false);
                  if (draggingDose) {
                    setActualMode("now");
                    setActualDate(draggingDose.date);
                    setActualClock(draggingDose.time);
                    setConfirming(draggingDose);
                    setError("");
                    setDraggingDose(null);
                  }
                } : undefined}
              >
                <header className="lane-header">
                  <h2><span className="lane-dot" aria-hidden="true" /><lane.icon size={16} aria-hidden="true" />{lane.name}</h2>
                  <span className="lane-count" aria-label={`${lane.items.length} cữ`}>{lane.items.length}</span>
                </header>
                <div className="lane-content">
                  {isDoneLane && draggingDose && <p className="lane-drop-hint">Thả thẻ vào đây để ghi nhận đã uống</p>}
                  {lane.items.length ? cards(lane.items, "kanban") : <p className="lane-empty">{lane.empty}</p>}
                </div>
                {lane.style === "waiting" && canAddMedication && (
                  <button type="button" className="lane-add-card" onClick={() => setPanel("medication")}>
                    <Plus size={16} aria-hidden="true" />
                    Thêm lịch thuốc
                  </button>
                )}
              </section>;
            })}</div> : <div className="timeline">{cards(visible, "timeline")}</div>}</div>}
        </section>}

        {section === "members" && <section className="workspace-panel" aria-label="Hồ sơ thành viên">
          <ul className="roster-list">{board.profiles.map(profile => {
            const doses = board.doses.filter(dose => dose.profileId === profile.id);
            const taken = doses.filter(dose => dose.status === "TAKEN").length;
            const late = doses.filter(dose => dose.status === "OVERDUE").length;
            const profileMeds = board.medications.filter(med => med.profileId === profile.id);
            const canPair = admin || profile.own;
            const pairedCount = (data.devices ?? []).filter(device => device.profileId === profile.id).length;
            return <li className="roster-row" key={profile.id}>
              <div className="roster-person">
                <span className="initial" aria-hidden="true">{profile.displayName.trim().at(0)?.toUpperCase()}</span>
                <div>
                  <h2>{profile.displayName}</h2>
                  <p>{ages[profile.ageGroup]} · {profile.linked ? "Tài khoản riêng" : "Hồ sơ quản lý"}{profile.uiMode === "SIMPLE" ? " · Chữ lớn" : ""}</p>
                  {canPair && (
                    <span className={`device-badge${pairedCount > 0 ? " is-paired" : ""}`}>
                      <Smartphone size={13} aria-hidden="true" />
                      {pairedCount > 0 ? `Đã ghép ${pairedCount} app nhận thông báo` : "Chưa quét QR app"}
                    </span>
                  )}
                </div>
              </div>
              <p className="person-progress"><strong>{taken}/{doses.length} cữ đã uống</strong>{late > 0 && <span className="person-overdue">{late} quá giờ</span>}</p>
              <div className="person-actions">
                {(profile.own || (admin && !profile.linked)) && <button className="quiet" aria-label={`Sửa hồ sơ ${profile.displayName}`} onClick={() => { setError(""); setEditingProfile(profile); }}><Pencil size={16} aria-hidden="true" />Sửa hồ sơ</button>}
                {canPair && <button className={pairedCount > 0 ? "quiet" : "secondary"} disabled={pending} aria-label={`Mã QR ghép app cho ${profile.displayName}`} onClick={() => void pair(profile)}><QrCode size={16} aria-hidden="true" />{pairedCount > 0 ? "Ghép thêm máy" : "Mã QR ghép app"}</button>}
              </div>
              {profileMeds.length > 0 && (
                <div className="roster-meds" aria-label={`Đơn thuốc của ${profile.displayName}`}>
                  {profileMeds.map(med => (
                    <button
                      key={med.id}
                      type="button"
                      disabled={!med.canEdit}
                      className={`roster-med-chip${!med.isActive ? " is-paused" : ""}`}
                      onClick={() => { if (med.canEdit) { setError(""); setEditingMedication(med); } }}
                    >
                      <span>{med.name}</span>
                      <small>{med.scheduleType === "INTERVAL" ? `Cách ${med.intervalHours}h` : med.timesOfDay.join(", ")}</small>
                      {!med.isActive && <em className="med-paused-tag">Tạm ngưng</em>}
                      {med.canEdit && <Pencil size={12} aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              )}
            </li>;
          })}</ul>
        </section>}

        {section === "streaks" && <CourseStreaks board={board} month={streakMonth || board.today.slice(0, 7)} onMonthChange={setStreakMonth} />}
        </div>}
      </main>
    </div>
    {panel && <Sheet title={panelTitles[panel]} icon={panelIcons[panel]} size={panel === "groups" ? "wide" : "default"} onClose={() => setPanel(null)} locked={pending}>{error && <p className="error" role="alert">{error}</p>}{panelContents}</Sheet>}
    {editingProfile && <ProfileSettings key={editingProfile.id} profile={editingProfile} canDelete={Boolean(admin && !editingProfile.linked)} pending={pending} error={error}
      send={command => void send(command)} onClose={() => { setEditingProfile(undefined); setError(""); }} clearError={() => setError("")} />}
    {editingMedication && board && <Sheet title="Chỉnh sửa lịch thuốc" description={editingMedication.profileName} icon={Pencil} onClose={() => { setEditingMedication(undefined); setError(""); }} locked={pending}>
      {error && <p className="error" role="alert">{error}</p>}
      <MedicationForm
        key={editingMedication.id}
        profiles={medicationProfiles}
        medication={editingMedication}
        today={board.today}
        pending={pending}
        onCancel={() => { setEditingMedication(undefined); setError(""); }}
        send={command => void send(command)}
      />
    </Sheet>}
    {pairing && <Sheet title={`Mã QR ghép app — ${pairing.name}`} icon={QrCode} description="Mở ứng dụng Team Medici trên điện thoại, quét mã QR hoặc nhập 6 chữ số để nhận chuông nhắc uống thuốc mỗi ngày cho hồ sơ này." onClose={() => setPairing(undefined)}>
      <div className="pairing">
        <div className="pairing-qr"><QRCodeSVG value={pairing.qrPayload} size={152} marginSize={4} title="Mã QR ghép thiết bị" /></div>
        <div className="pairing-code"><p>Mã ghép thiết bị</p><strong>{pairing.shortCode.slice(0, 3)} {pairing.shortCode.slice(3)}</strong><p>Dùng một lần · Hết hạn lúc {new Date(pairing.expiresAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</p></div>
      </div>
      <div className="dialog-actions"><button className="secondary" onClick={() => setPairing(undefined)}>Xong</button></div>
    </Sheet>}
    {confirming && <Sheet title="Ghi nhận cữ thuốc" icon={CircleCheck} onClose={() => setConfirming(null)} locked={pending}>
      <div className="dialog-dose">
        <div><strong>{confirming.name}</strong><p>{confirming.profileName}{confirming.dosage && ` · ${confirming.dosage}`}</p></div>
        <div><small>Theo lịch</small><time dateTime={confirming.scheduledAt}>{confirming.time}</time></div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <form className="fields" onSubmit={formValues(() => ({
        action: "confirm",
        scheduleId: confirming.scheduleId,
        date: confirming.date,
        time: confirming.scheduleType === "FIXED_TIME" ? confirming.time : undefined,
        actualAt: actualMode === "manual" ? new Date(`${actualDate || confirming.date}T${actualClock || confirming.time}:00`).toISOString() : undefined,
      }), command => void send(command))}>
        <div className="field-group">
          <span className="field-label">Giờ uống thực tế</span>
          <OptionSelectPopover
            name="actualMode"
            label="Giờ uống thực tế"
            value={actualMode}
            onChange={value => setActualMode(value === "manual" ? "manual" : "now")}
            options={[
              { value: "now", label: "Vừa uống", hint: "Ghi nhận theo thời điểm hiện tại" },
              { value: "manual", label: "Chọn ngày và giờ", hint: "Nhập lại thời điểm đã uống trước đó" },
            ]}
          />
        </div>
        {actualMode === "manual" && (
          <div className="date-pair">
            <div className="field-group">
              <span className="field-label">Ngày uống</span>
              <DatePopoverPicker
                variant="field"
                name="actualDate"
                value={actualDate || confirming.date}
                today={board?.today ?? confirming.date}
                onChange={setActualDate}
              />
            </div>
            <label>
              Giờ uống
              <input
                name="actualClock"
                type="time"
                value={actualClock}
                onChange={event => setActualClock(event.target.value)}
                required
              />
            </label>
          </div>
        )}
        <div className="dialog-actions">
          <button className="secondary" disabled={pending} type="button" onClick={() => setConfirming(null)}>Hủy</button>
          <button className="primary" disabled={pending}>{pending ? "Đang lưu…" : "Xác nhận đã uống"}</button>
        </div>
      </form>
    </Sheet>}
    {notice && (
      <div className="toast-notice" role="status" aria-live="polite">
        <CircleCheck size={17} aria-hidden="true" />
        <span>{notice}</span>
      </div>
    )}
  </>;
}

function Sheet({ title, description, icon: Icon, tone = "default", size = "default", children, onClose, locked = false }: {
  title: string;
  description?: string;
  icon: LucideIcon;
  tone?: "default" | "danger";
  size?: "default" | "wide";
  children: ReactNode;
  onClose: () => void;
  locked?: boolean;
}) {
  const id = useId();
  const open = useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog || dialog.open) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected && document.activeElement === document.body) trigger.focus();
    };
  }, []);
  return <dialog className="sheet" data-tone={tone} data-size={size} ref={open} onCancel={event => { event.preventDefault(); if (!locked) onClose(); }} aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-description` : undefined}>
    <header className="sheet-heading">
      <span className="sheet-icon"><Icon size={22} aria-hidden="true" /></span>
      <div><h2 id={`${id}-title`}>{title}</h2>{description && <p id={`${id}-description`}>{description}</p>}</div>
      <button className="sheet-close" type="button" aria-label="Đóng" disabled={locked} onClick={onClose}><X size={19} aria-hidden="true" /></button>
    </header>
    <div className="sheet-body">{children}</div>
  </dialog>;
}
