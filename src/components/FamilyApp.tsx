"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { CircleCheck, Clock3, HeartPulse, LayoutGrid, List, Pencil, Plus, QrCode, RefreshCw, TriangleAlert, Users } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import Link from "next/link";
import type { readBoard } from "@/lib/schedule";

type Board = Awaited<ReturnType<typeof readBoard>>;
type Dose = Board["doses"][number];
type Profile = Board["profiles"][number];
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

const statusText: Record<Dose["status"], string> = {
  OVERDUE: "Quá giờ", DUE: "Đến giờ", UPCOMING: "Sắp tới", TAKEN: "Đã uống",
};
const ages: Record<string, string> = { CHILD: "Trẻ em", ADULT: "Người lớn", SENIOR: "Người lớn tuổi" };
const timingText = { EARLY: "Sớm hơn lịch", LATE: "Muộn hơn lịch", ON_TIME: "Đúng giờ" } as const;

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

function Brand() {
  return <Link href="/" className="brand"><span className="brand-mark"><HeartPulse size={21} /></span>TeamMedici</Link>;
}

function AuthScreen({ onAuthenticated, error }: { onAuthenticated: () => void; error: string }) {
  const [register, setRegister] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(command: Command) {
    setPending(true);
    setMessage("");
    try {
      await api("/api/auth/account", { ...command, action: register ? "register" : "login" });
      onAuthenticated();
    } catch (error) { setMessage(errorText(error)); }
    finally { setPending(false); }
  }
  return <main className="auth-shell">
    <Brand />
    <section className="auth-form">
      <h1>{register ? "Tạo tài khoản gia đình" : "Đăng nhập"}</h1>
      <p>Theo dõi lịch thuốc và cùng người thân xác nhận từng cữ.</p>
      <form className="fields" onSubmit={formValues(fields => Object.fromEntries(fields), submit)}>
        {register && <label>Họ và tên<input name="name" required maxLength={80} autoComplete="name" /></label>}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Mật khẩu<input name="password" type="password" required minLength={register ? 12 : 1} maxLength={128} autoComplete={register ? "new-password" : "current-password"} /></label>
        {register && <label>Mã mở đăng ký<input name="accessKey" type="password" required maxLength={128} autoComplete="off" /></label>}
        {(message || error) && <p className="error" role="alert">{message || error}</p>}
        <button className="primary" disabled={pending}>{pending ? "Đang xử lý…" : register ? "Tạo tài khoản" : "Đăng nhập"}</button>
      </form>
      <button className="text-button" onClick={() => { setRegister(!register); setMessage(""); }}>{register ? "Quay lại đăng nhập" : "Tạo tài khoản"}</button>
    </section>
  </main>;
}

function DoseCard({ dose, timezone, onConfirm }: { dose: Dose; timezone: string; onConfirm: () => void }) {
  const actual = dose.actualAt && new Intl.DateTimeFormat("vi-VN", { timeZone: timezone, dateStyle: "short", timeStyle: "short" }).format(new Date(dose.actualAt));
  return <article className={`dose-card ${dose.status.toLowerCase()}`}>
    <div className="dose-top"><time>{dose.time}</time><span className="dose-status">{statusText[dose.status]}</span></div>
    <h3>{dose.name}</h3>
    <p>{dose.profileName}{dose.dosage ? ` · ${dose.dosage}` : ""}</p>
    {dose.instruction && <p className="instructions">{dose.instruction}</p>}
    {actual && dose.timing && <p className="actual-time">{actual} · {timingText[dose.timing]}</p>}
    {dose.canConfirm && <button className="quiet" onClick={onConfirm}>Ghi nhận đã uống</button>}
  </article>;
}

function GroupForms({ send, pending }: { send: (command: Command) => void; pending: boolean }) {
  return <div className="group-forms">
    <form className="fields" onSubmit={formValues(fields => ({ action: "create-family", name: fields.get("name") }), send)}>
      <h2>Tạo nhóm</h2><label>Tên gia đình<input name="name" required maxLength={80} /></label>
      <button className="primary" disabled={pending}>Tạo nhóm</button>
    </form>
    <form className="fields" onSubmit={formValues(fields => ({ action: "join-family", inviteCode: fields.get("inviteCode") }), send)}>
      <h2>Tham gia nhóm</h2><label>Mã mời tài khoản<input name="inviteCode" required pattern="[0-9a-fA-F]{12}" maxLength={12} autoComplete="off" /></label>
      <button className="secondary" disabled={pending}>Tham gia</button>
    </form>
  </div>;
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
    <label>Độ tuổi<select name="ageGroup" value={age} onChange={event => {
      const value = event.target.value;
      setAge(value);
      if (!profile) setMode(value === "SENIOR" ? "SIMPLE" : "STANDARD");
    }}>{Object.entries(ages).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
    <label>Giao diện<select name="uiMode" value={mode} onChange={event => setMode(event.target.value)}><option value="SIMPLE">Chữ lớn</option><option value="STANDARD">Tiêu chuẩn</option></select></label>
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

  if (step === "edit") return <Sheet title="Chỉnh sửa hồ sơ" onClose={onClose} locked={pending}>
    {error && <p className="error" role="alert">{error}</p>}
    <ProfileForm profile={profile} pending={pending} send={send} />
    {canDelete && <div className="profile-removal"><button className="danger-link" disabled={pending} onClick={() => goTo("review")}>Xóa hồ sơ</button></div>}
  </Sheet>;

  return <Sheet title={step === "review" ? "Xem lại trước khi xóa" : "Xác nhận xóa hồ sơ"} onClose={onClose} locked={pending}>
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
  const [person, setPerson] = useState("");
  const [view, setView] = useState<"board" | "timeline">("board");
  const [panel, setPanel] = useState<"profile" | "medication" | "groups" | "devices" | null>(null);
  const [confirming, setConfirming] = useState<Dose | null>(null);
  const [pairing, setPairing] = useState<Pairing & { name: string }>();
  const [editingProfile, setEditingProfile] = useState<Profile>();
  const [actualMode, setActualMode] = useState<"now" | "manual">("now");

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const query = new URLSearchParams();
      if (family) query.set("family", family);
      if (date) query.set("date", date);
      const response = await fetch(`/api/family?${query}`, { signal, cache: "no-store" });
      const value = await response.json();
      if (signal?.aborted) return;
      if (response.status === 401) setData(undefined);
      else if (!response.ok) throw new ApiError(response.status, value.error);
      else setData(value);
    } catch (error) { if (!signal?.aborted) setError(errorText(error)); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [family, date]);

  useEffect(() => {
    const request = new AbortController();
    const initial = window.setTimeout(() => void refresh(request.signal), 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh(request.signal);
    }, 15_000);
    return () => { request.abort(); window.clearTimeout(initial); window.clearInterval(timer); };
  }, [refresh]);

  async function send(command: Command) {
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ familyId?: string; actualAt?: string }>("/api/family", { familyId: data?.familyId, ...command });
      if (result.familyId && result.familyId !== family) { setFamily(result.familyId); setDate(""); setPerson(""); }
      else await refresh();
      setPanel(null);
      setConfirming(null);
      setEditingProfile(undefined);
      if (result.actualAt) setNotice("Đã ghi nhận giờ uống.");
      if (command.action === "edit-profile") setNotice("Đã cập nhật hồ sơ.");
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
      setData(undefined); setFamily(""); setDate(""); setPerson(""); setPanel(null); setPairing(undefined); setEditingProfile(undefined);
    } catch (error) { setError(errorText(error)); }
  }

  if (loading) return <main className="auth-shell"><Brand /><p role="status">Đang tải TeamMedici…</p></main>;
  if (!data) return <AuthScreen onAuthenticated={() => { setError(""); void refresh(); }} error={error} />;

  const board = data.board;
  const selected = data.families.find(item => item.family.id === data.familyId);
  const admin = selected?.role === "ADMIN";
  const visible = board?.doses.filter(dose => !person || person === dose.profileId) ?? [];
  const lanes = [
    { name: "Cần nhắc", icon: TriangleAlert, style: "attention", items: visible.filter(dose => dose.status === "OVERDUE"), empty: "Không có cữ quá giờ." },
    { name: "Chờ uống", icon: Clock3, style: "waiting", items: visible.filter(dose => dose.status === "UPCOMING" || dose.status === "DUE"), empty: "Không có cữ đang chờ." },
    { name: "Đã uống", icon: CircleCheck, style: "done", items: visible.filter(dose => dose.status === "TAKEN"), empty: "Chưa ghi nhận cữ nào." },
  ];
  const cards = (doses: Dose[]) => doses.map(dose => <DoseCard key={dose.id} dose={dose} timezone={board!.timezone} onConfirm={() => { setActualMode("now"); setConfirming(dose); setError(""); }} />);
  const panelTitles = { profile: "Thêm hồ sơ", medication: "Thêm lịch thuốc", groups: "Nhóm gia đình", devices: "Thiết bị đã ghép" };
  let panelContents: ReactNode;
  if (panel === "profile") panelContents = <ProfileForm pending={pending} send={command => void send(command)} />;
  if (panel === "medication" && board) panelContents = <form className="fields" onSubmit={formValues(fields => ({
    action: "medication", ...Object.fromEntries(fields), times: String(fields.get("times")).split(",").map(value => value.trim()), endDate: fields.get("endDate") || undefined,
  }), command => void send(command))}>
    <label>Hồ sơ<select name="profileId" defaultValue={person || undefined}>{board.profiles.filter(profile => profile.own || (admin && !profile.linked)).map(profile => <option key={profile.id} value={profile.id}>{profile.displayName}</option>)}</select></label>
    <div className="form-row"><label>Tên thuốc<input name="name" required maxLength={120} /></label><label>Liều dùng<input name="dosage" required maxLength={80} /></label></div>
    <label>Giờ uống hằng ngày<input name="times" required placeholder="08:00, 20:00" aria-describedby="times-help" /><small id="times-help">Nhập theo giờ của nhóm, cách nhau bằng dấu phẩy.</small></label>
    <div className="form-row"><label>Bắt đầu<input name="startDate" type="date" defaultValue={board.today} required /></label><label>Kết thúc<input name="endDate" type="date" /></label></div>
    <label>Hướng dẫn<textarea name="instruction" maxLength={500} rows={2} /></label>
    <label>Quyền xem<select name="privacy"><option value="PUBLIC">Chia sẻ với gia đình</option><option value="STATUS_ONLY">Chỉ chia sẻ trạng thái</option><option value="PRIVATE">Riêng tư</option></select></label>
    <button className="primary" disabled={pending}>Lưu lịch thuốc</button>
  </form>;
  if (panel === "groups") panelContents = <><GroupForms pending={pending} send={command => void send(command)} />{data.inviteCode && <p>Mã mời vào nhóm <strong className="invite">{data.inviteCode}</strong></p>}</>;
  if (panel === "devices") panelContents = data.devices?.length ? <ul className="devices">{data.devices.map(device => <li key={device.id}>
    <span>{device.deviceName} · {board?.profiles.find(profile => profile.id === device.profileId)?.displayName}</span>
    <button className="quiet" disabled={pending} onClick={() => void send({ action: "revoke", sessionId: device.id })}>Ngắt kết nối</button>
  </li>)}</ul> : <p>Chưa có thiết bị nào. Dùng nút Ghép thiết bị ở hồ sơ người thân.</p>;

  return <>
    <header className="app-header"><div className="topbar"><Brand /><div className="account"><span>{data.user.name}</span><button className="text-button" onClick={() => void logout()}>Đăng xuất</button></div></div></header>
    <main className="workspace">
      <div className="workspace-title"><div><h1>{selected?.family.name ?? "Gia đình của bạn"}</h1><p>{board ? "Lịch thuốc và tiến độ của cả nhà" : "Tạo nhóm mới hoặc nhập mã mời của người thân."}</p></div>
        {board && <div className="actions"><button className="secondary" onClick={() => setPanel("groups")}><Users size={17} />Nhóm gia đình</button>{admin && <button className="secondary" onClick={() => setPanel("profile")}><Plus size={17} />Hồ sơ</button>}<button className="primary" onClick={() => setPanel("medication")}><Plus size={17} />Lịch thuốc</button></div>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {!board ? <GroupForms pending={pending} send={command => void send(command)} /> : <>
        <section className="people" aria-label="Tiến độ thành viên">
          <div className="section-heading"><h2>Tiến độ thành viên</h2>{admin && <button className="text-button" onClick={() => setPanel("devices")}>Quản lý thiết bị</button>}</div>
          <div className="people-grid">{board.profiles.map(profile => {
            const doses = board.doses.filter(dose => dose.profileId === profile.id);
            const taken = doses.filter(dose => dose.status === "TAKEN").length;
            const late = doses.filter(dose => dose.status === "OVERDUE").length;
            return <article className={`person ${person === profile.id ? "person-selected" : ""}`} key={profile.id}>
              <button className="person-filter" aria-pressed={person === profile.id} onClick={() => setPerson(person === profile.id ? "" : profile.id)}><span className="initial">{profile.displayName.trim().at(0)?.toUpperCase()}</span><span><strong>{profile.displayName}</strong><small>{ages[profile.ageGroup]}</small></span></button>
              <p className="person-progress"><strong>{taken}/{doses.length}</strong> cữ đã uống{late > 0 && <span>{late} quá giờ</span>}</p>
              <div className="person-actions">
                {(profile.own || (admin && !profile.linked)) && <button className="quiet" aria-label={`Sửa hồ sơ ${profile.displayName}`} onClick={() => { setError(""); setEditingProfile(profile); }}><Pencil size={15} />Sửa hồ sơ</button>}
                {admin && !profile.linked && <button className="quiet" disabled={pending} onClick={() => void pair(profile)}><QrCode size={16} />Ghép thiết bị</button>}
              </div>
            </article>;
          })}</div>
        </section>
        <section className="daily" aria-label="Lịch thuốc">
          <div className="board-toolbar"><h2>Lịch thuốc{person ? ` · ${board.profiles.find(profile => profile.id === person)?.displayName ?? ""}` : ""}</h2><div className="actions">
            {data.families.length > 1 && <select aria-label="Nhóm gia đình" value={data.familyId} onChange={event => { setFamily(event.target.value); setPerson(""); setDate(""); setPairing(undefined); }}>{data.families.map(item => <option key={item.family.id} value={item.family.id}>{item.family.name}</option>)}</select>}
            <input aria-label="Ngày xem lịch" type="date" value={board.date} onChange={event => setDate(event.target.value)} />
            <button className="secondary" onClick={() => void refresh()} aria-label="Làm mới lịch"><RefreshCw size={16} /></button>
            <div className="segmented" aria-label="Cách xem lịch"><button aria-pressed={view === "board"} onClick={() => setView("board")}><LayoutGrid size={16} />Kanban</button><button aria-pressed={view === "timeline"} onClick={() => setView("timeline")}><List size={16} />Theo giờ</button></div>
          </div></div>
          {!visible.length ? <div className="empty"><Clock3 size={26} /><h3>Chưa có cữ thuốc trong ngày này</h3><p>Thêm lịch thuốc hoặc chọn một ngày khác để xem.</p><button className="primary" onClick={() => setPanel("medication")}>Thêm lịch thuốc</button></div>
            : view === "board" ? <div className="kanban">{lanes.map(lane => <section className={`lane ${lane.style}`} key={lane.name}><h3><lane.icon size={17} />{lane.name}<span>{lane.items.length}</span></h3>{lane.items.length ? cards(lane.items) : <p className="lane-empty">{lane.empty}</p>}</section>)}</div>
            : <div className="timeline">{cards(visible)}</div>}
        </section>
        {!!board.courses.length && <section className="streaks"><h2>Chuỗi ngày theo lịch thuốc</h2><ul>{board.courses.filter(course => !person || person === course.profileId).map(course => <li key={course.scheduleId}><span>{course.name} · {board.profiles.find(profile => profile.id === course.profileId)?.displayName}</span><strong>{course.streak} ngày</strong></li>)}</ul></section>}
      </>}
    </main>
    {panel && <Sheet title={panelTitles[panel]} onClose={() => setPanel(null)}>{error && <p className="error" role="alert">{error}</p>}{panelContents}</Sheet>}
    {editingProfile && <ProfileSettings key={editingProfile.id} profile={editingProfile} canDelete={Boolean(admin && !editingProfile.linked)} pending={pending} error={error}
      send={command => void send(command)} onClose={() => { setEditingProfile(undefined); setError(""); }} clearError={() => setError("")} />}
    {pairing && <Sheet title={`Ghép thiết bị cho ${pairing.name}`} onClose={() => setPairing(undefined)}><div className="pairing"><p>Mở TeamMedici trên điện thoại rồi chọn quét QR hoặc nhập mã.</p><QRCodeSVG value={pairing.qrPayload} size={176} marginSize={2} title="Mã QR ghép thiết bị" /><strong aria-label="Mã gồm sáu chữ số">{pairing.shortCode.slice(0, 3)} {pairing.shortCode.slice(3)}</strong><p>Mã dùng một lần, hết hạn lúc {new Date(pairing.expiresAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}.</p></div></Sheet>}
    {confirming && <Sheet title="Ghi nhận cữ thuốc" onClose={() => setConfirming(null)}>
      <p><strong>{confirming.name}</strong> · {confirming.profileName} · Lịch {confirming.time}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <form className="fields" onSubmit={formValues(fields => ({ action: "confirm", scheduleId: confirming.scheduleId, date: confirming.date, time: confirming.time, actualAt: actualMode === "manual" ? new Date(String(fields.get("actualAt"))).toISOString() : undefined }), command => void send(command))}>
        <label>Giờ uống thực tế<select value={actualMode} onChange={event => setActualMode(event.target.value === "manual" ? "manual" : "now")}><option value="now">Vừa uống</option><option value="manual">Chọn ngày và giờ</option></select></label>
        {actualMode === "manual" && <label>Ngày giờ theo thiết bị của bạn<input name="actualAt" type="datetime-local" required /></label>}
        <button className="primary" disabled={pending}>{pending ? "Đang lưu…" : "Xác nhận đã uống"}</button>
      </form>
    </Sheet>}
  </>;
}

function Sheet({ title, children, onClose, locked = false }: { title: string; children: ReactNode; onClose: () => void; locked?: boolean }) {
  const open = useCallback((dialog: HTMLDialogElement | null) => { if (dialog && !dialog.open) dialog.showModal(); }, []);
  return <dialog className="sheet" ref={open} onCancel={event => { event.preventDefault(); if (!locked) onClose(); }} aria-label={title}>
    <div className="sheet-heading"><h2>{title}</h2><button className="secondary" disabled={locked} onClick={onClose}>Đóng</button></div>{children}
  </dialog>;
}
