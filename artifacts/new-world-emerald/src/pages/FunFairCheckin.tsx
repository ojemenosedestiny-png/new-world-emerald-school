import { useEffect, useRef, useState } from "react";
import { addFunfairWalkin, checkinFunfair, getFunfairGateTicket, useGetFunfairEvent, getGetFunfairEventQueryKey, useGetPortalSession, getGetPortalSessionQueryKey, type FunfairStaffTicket } from "@workspace/api-client-react";
import { AlertTriangle, Camera, CameraOff, CheckCircle2, Keyboard, Loader2, Minus, Plus, ScanLine, UserPlus, XCircle } from "lucide-react";
import { usePageTitle } from "@/lib/pageTitle";
import { errorMessage } from "@/portal/lib";
import { asset } from "@/lib/asset";
import { FF, STATUS, TYPE_LABEL, naira, ticketPath, ticketValid } from "@/components/funfair/shared";

const errorText = (e: unknown) => errorMessage(e);
type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/** The phone's camera reads the ticket's QR code: the browser's own reader where it has one, otherwise jsQR. */
function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [err, setErr] = useState("");
  const latest = useRef(onCode); latest.current = onCode;
  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null, stopped = false, timer = 0;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    void (async () => {
      try {
        const Native = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
        const detector = Native && ((await Native.getSupportedFormats?.().catch((): string[] => [])) ?? []).includes("qr_code") ? new Native({ formats: ["qr_code"] }) : null;
        const jsqr = detector ? null : (await import("jsqr")).default;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        const tick = async () => {
          if (stopped) return;
          const v = video.current;
          let text: string | null = null;
          if (v && v.readyState >= 2) {
            if (detector) { try { text = (await detector.detect(v))[0]?.rawValue ?? null; } catch { /* next frame */ } }
            else if (jsqr && ctx && v.videoWidth) {
              canvas.width = v.videoWidth; canvas.height = v.videoHeight;
              ctx.drawImage(v, 0, 0);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              text = jsqr(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
            }
          }
          if (text) { latest.current(text); setOn(false); return; }
          timer = window.setTimeout(() => void tick(), 200);
        };
        void tick();
      } catch { setErr("The camera did not start. Allow camera access in the browser, or type the code below."); setOn(false); }
    })();
    return () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [on]);
  return (
    <div>
      {on ? (
        <div className="relative overflow-hidden rounded-3xl bg-black">
          <video ref={video} className="aspect-square w-full object-cover" playsInline muted />
          <div className="pointer-events-none absolute inset-10 rounded-2xl border-4" style={{ borderColor: FF.gold }} aria-hidden />
          <button type="button" onClick={() => setOn(false)} className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold" data-testid="button-stop-scan"><CameraOff size={16} /> Stop</button>
        </div>
      ) : (
        <button type="button" onClick={() => { setErr(""); setOn(true); }} className="flex w-full items-center justify-center gap-3 rounded-3xl py-8 text-xl font-black text-white shadow-lg" style={{ background: FF.emerald }} data-testid="button-start-scan">
          <Camera size={28} /> Scan ticket QR
        </button>
      )}
      {err && <p role="alert" className="mt-2 text-sm font-semibold" style={{ color: FF.red }}>{err}</p>}
    </div>
  );
}

function TicketAtGate({ t, onDone }: { t: FunfairStaffTicket; onDone: (t: FunfairStaffTicket, admitted: number) => void }) {
  const left = t.partySize - t.checkedInCount;
  const [count, setCount] = useState(Math.max(1, left));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const paid = ticketValid(t);
  const warning = !paid ? (t.paymentStatus === "pending" ? "NOT PAID YET: the office has not confirmed this transfer. Send them to reception." : "PAYMENT NOT CONFIRMED. Send them to reception.")
    : left <= 0 ? `ALREADY USED: all ${t.partySize} admitted${t.checkedInAt ? ` (last at ${new Date(t.checkedInAt).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" })}${t.checkedInBy ? " by " + t.checkedInBy : ""})` : ""}.` : "";
  const admit = async () => {
    setBusy(true); setErr("");
    try { onDone(await checkinFunfair({ ticketCode: t.ticketCode, count }), count); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <section className="overflow-hidden rounded-3xl bg-white shadow-xl" data-testid="gate-ticket">
      <div className="px-5 py-4 text-white" style={{ background: warning ? FF.red : FF.dark }}>
        <p className="font-mono text-lg font-black tracking-widest">{t.ticketCode}</p>
        <p className="text-2xl font-black">{t.fullName}</p>
        <p className="text-sm opacity-90">{TYPE_LABEL[t.attendeeType]}{t.childName ? ` · ${(t.children?.length ?? 0) > 1 ? "children" : "child"}: ${t.childName}` : ""}{t.admissionNumber ? ` · ${t.admissionNumber}` : ""}</p>
      </div>
      <div className="space-y-3 p-5">
        {warning && <p className="flex items-start gap-2 rounded-2xl p-3 text-base font-black" style={{ background: "#fdecea", color: "#8a1c13" }} role="alert" data-testid="gate-warning"><AlertTriangle className="mt-0.5 shrink-0" size={20} /> {warning}</p>}
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl p-3" style={{ background: FF.cream }}><dt className="text-xs font-bold uppercase tracking-wider opacity-60">Party</dt><dd className="text-2xl font-black" style={{ color: FF.dark }}>{t.partySize}</dd></div>
          <div className="rounded-xl p-3" style={{ background: FF.cream }}><dt className="text-xs font-bold uppercase tracking-wider opacity-60">Already in</dt><dd className="text-2xl font-black" style={{ color: FF.dark }}>{t.checkedInCount}</dd></div>
          <div className="col-span-2 rounded-xl p-3" style={{ background: FF.cream }}><dt className="text-xs font-bold uppercase tracking-wider opacity-60">Payment</dt>
            <dd className="font-bold" style={{ color: paid ? FF.emerald : FF.red }}>{STATUS[t.paymentStatus]?.label}{t.amountKobo ? ` · ${naira(t.amountKobo)}` : ""}</dd></div>
          {t.packages.length > 0 && <div className="col-span-2 rounded-xl p-3" style={{ background: FF.cream }}><dt className="text-xs font-bold uppercase tracking-wider opacity-60">Packages</dt><dd className="font-bold" style={{ color: FF.dark }}>{t.packages.map((l) => `${l.quantity} × ${l.name}`).join(", ")}</dd></div>}
        </dl>
        {!warning && (
          <>
            {left > 1 && (
              <div className="flex items-center justify-between gap-3"><span className="text-sm font-bold" style={{ color: FF.dark }}>People coming in now</span>
                <div className="inline-flex items-center rounded-xl border-2 border-[#0F4D2A]/15">
                  <button type="button" className="grid h-12 w-12 place-items-center" disabled={count <= 1} onClick={() => setCount(count - 1)} aria-label="Fewer"><Minus /></button>
                  <span className="w-10 text-center text-2xl font-black" data-testid="gate-count">{count}</span>
                  <button type="button" className="grid h-12 w-12 place-items-center" disabled={count >= left} onClick={() => setCount(count + 1)} aria-label="More"><Plus /></button>
                </div></div>
            )}
            <button type="button" disabled={busy} onClick={() => void admit()} className="flex w-full items-center justify-center gap-3 rounded-3xl py-6 text-2xl font-black text-white shadow-lg disabled:opacity-60" style={{ background: FF.emerald }} data-testid="button-admit">
              {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 size={28} />} Admit {count} of {left}
            </button>
          </>
        )}
        {err && <p role="alert" className="text-sm font-bold" style={{ color: FF.red }}>{err}</p>}
      </div>
    </section>
  );
}

function Walkin({ onIssued }: { onIssued: (t: FunfairStaffTicket) => void }) {
  const ev = useGetFunfairEvent({ query: { queryKey: getGetFunfairEventQueryKey() } });
  const [kind, setKind] = useState<"guest" | "parent" | "student">("guest");
  const [f, setF] = useState({ fullName: "", phone: "", email: "", admissionNumber: "", partySize: 1, method: "cash" as "cash" | "transfer", reference: "" });
  const [qty, setQty] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pk = ev.data?.packages ?? [];
  const chosen = Object.values(qty).reduce((n, q) => n + q, 0);
  const total = pk.reduce((s, p) => s + p.priceKobo * (qty[p.id] ?? 0), 0);
  const input = "w-full rounded-xl border-2 border-[#0F4D2A]/15 px-3 py-3";
  const submit = async () => {
    setErr("");
    if (kind === "guest" && chosen !== f.partySize) { setErr(`Choose a package for each person: ${chosen} chosen for ${f.partySize}.`); return; }
    setBusy(true);
    try {
      onIssued(await addFunfairWalkin({
        attendeeType: kind, fullName: f.fullName, phone: f.phone, email: f.email, partySize: kind === "student" ? 1 : f.partySize,
        paymentMethod: kind === "guest" ? f.method : "free", ...(f.reference.trim() ? { transferReference: f.reference.trim() } : {}),
        ...(kind !== "guest" ? { admissionNumber: f.admissionNumber } : { packages: Object.entries(qty).filter(([, q]) => q > 0).map(([id, q]) => ({ packageId: Number(id), quantity: q })) }),
      }));
      setF({ fullName: "", phone: "", email: "", admissionNumber: "", partySize: 1, method: "cash", reference: "" }); setQty({});
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm" data-testid="panel-walkin">
      <div className="grid grid-cols-3 gap-2">{(["guest", "parent", "student"] as const).map((k) => (
        <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={"rounded-xl border-2 py-2 font-bold " + (kind === k ? "border-[#1B7A3E] bg-[#1B7A3E] text-white" : "border-[#0F4D2A]/15")} data-testid={"walkin-kind-" + k}>{TYPE_LABEL[k]}</button>
      ))}</div>
      <input className={input} placeholder="Full name" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} data-testid="input-walkin-name" />
      <div className="grid grid-cols-2 gap-2">
        <input className={input} type="tel" placeholder="Phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <input className={input} type="email" placeholder="Email (optional)" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      </div>
      {kind !== "guest" && <input className={input + " uppercase"} placeholder={kind === "parent" ? "Child's admission number" : "Admission number"} value={f.admissionNumber} onChange={(e) => setF({ ...f, admissionNumber: e.target.value })} data-testid="input-walkin-admission" />}
      {kind !== "student" && (
        <label className="flex items-center justify-between gap-3 text-sm font-bold">People<input type="number" min={1} max={kind === "parent" ? 10 : 30} className={input + " !w-24 text-center"} value={f.partySize} onChange={(e) => setF({ ...f, partySize: Math.max(1, Number(e.target.value) || 1) })} data-testid="input-walkin-people" /></label>
      )}
      {kind === "guest" && (
        <>
          {pk.map((p) => (
            <label key={p.id} className="flex items-center justify-between gap-3 text-sm"><span><b>{p.name}</b> · {naira(p.priceKobo)}</span>
              <input type="number" min={0} max={30} className={input + " !w-20 text-center"} value={qty[p.id] ?? 0} onChange={(e) => setQty({ ...qty, [p.id]: Math.max(0, Number(e.target.value) || 0) })} data-testid={"input-walkin-qty-" + p.id} /></label>
          ))}
          <div className="grid grid-cols-2 gap-2">{(["cash", "transfer"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={f.method === m} onClick={() => setF({ ...f, method: m })} className={"rounded-xl border-2 py-2 font-bold capitalize " + (f.method === m ? "border-[#0F4D2A] bg-[#0F4D2A] text-white" : "border-[#0F4D2A]/15")} data-testid={"walkin-method-" + m}>{m}</button>
          ))}</div>
          {f.method === "transfer" && <input className={input} placeholder="Transfer reference" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />}
          <p className="text-right text-xl font-black" style={{ color: FF.red }}>{naira(total)} <span className="text-sm font-semibold text-[#0F4D2A]/60">({chosen} of {f.partySize} chosen)</span></p>
        </>
      )}
      {err && <p role="alert" className="text-sm font-bold" style={{ color: FF.red }}>{err}</p>}
      <button type="button" onClick={() => void submit()} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-lg font-black text-white disabled:opacity-60" style={{ background: FF.red }} data-testid="button-walkin-issue">
        {busy ? <Loader2 className="animate-spin" /> : <UserPlus />} {kind === "guest" ? `Take ${naira(total)} ${f.method} and issue ticket` : "Issue free ticket"}
      </button>
    </section>
  );
}

export default function FunFairCheckin() {
  usePageTitle("Fun Fair gate | New World Emerald");
  const session = useGetPortalSession({ query: { queryKey: getGetPortalSessionQueryKey() } });
  const [tab, setTab] = useState<"scan" | "walkin">("scan");
  const [code, setCode] = useState("");
  const [ticket, setTicket] = useState<FunfairStaffTicket | null>(null);
  const [looking, setLooking] = useState(false);
  const [err, setErr] = useState("");
  const [flash, setFlash] = useState<{ text: string; ok: boolean } | null>(null);
  const staff = session.data?.role === "admin" || session.data?.role === "teacher";

  const look = async (raw: string) => {
    setErr(""); setFlash(null); setTicket(null);
    // The QR holds the code; a pasted ticket link works too.
    const value = raw.includes("/funfair/ticket/") ? decodeURIComponent(raw.split("/funfair/ticket/")[1].split("/")[0]) : raw;
    if (!value.trim()) return;
    setLooking(true);
    try { setTicket(await getFunfairGateTicket(value.trim())); } catch (e) { setErr(errorText(e)); } finally { setLooking(false); }
  };

  if (session.isLoading) return <div className="grid min-h-screen place-items-center" style={{ background: FF.cream }}><Loader2 className="animate-spin" /></div>;
  if (!staff) return (
    <div className="grid min-h-screen place-items-center px-4" style={{ background: FF.cream }}>
      <div className="max-w-sm rounded-3xl bg-white p-6 text-center shadow">
        <img src={asset("/logo.jpg")} width={60} height={70} alt="New World Emerald Private School" className="mx-auto h-[70px] w-[60px] object-contain" />
        <h1 className="mt-3 text-2xl font-black" style={{ color: FF.dark }}>Fun Fair gate</h1>
        <p className="mt-2 text-sm">Staff only. Sign in with your school staff account.</p>
        <a href={asset("/sign-in?returnTo=funfair-checkin")} className="mt-4 inline-block rounded-xl px-5 py-3 font-bold text-white" style={{ background: FF.emerald }} data-testid="link-gate-signin">Staff sign-in</a>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen pb-10" style={{ background: FF.cream }}>
      <header className="sticky top-0 z-10 flex items-center gap-3 px-4 py-3 text-white shadow" style={{ background: FF.dark }}>
        <img src={asset("/logo.jpg")} width={34} height={40} alt="" className="h-10 w-[34px] rounded bg-white object-contain p-0.5" />
        <div className="min-w-0 flex-1"><p className="text-lg font-black leading-tight" style={{ color: FF.gold }}>Fun Fair gate</p><p className="truncate text-xs text-white/75">{session.data?.name}</p></div>
        <a href={asset("/portal/manage")} className="rounded-full border border-white/30 px-3 py-1 text-xs font-bold">Portal</a>
      </header>
      <div className="mx-auto max-w-md space-y-4 px-4 pt-4">
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white p-1 shadow-sm">
          <button type="button" aria-pressed={tab === "scan"} onClick={() => setTab("scan")} className={"flex items-center justify-center gap-2 rounded-xl py-3 font-bold " + (tab === "scan" ? "text-white" : "")} style={tab === "scan" ? { background: FF.dark } : undefined} data-testid="tab-gate-scan"><ScanLine size={18} /> Check in</button>
          <button type="button" aria-pressed={tab === "walkin"} onClick={() => setTab("walkin")} className={"flex items-center justify-center gap-2 rounded-xl py-3 font-bold " + (tab === "walkin" ? "text-white" : "")} style={tab === "walkin" ? { background: FF.dark } : undefined} data-testid="tab-gate-walkin"><UserPlus size={18} /> Walk-in</button>
        </div>

        {flash && <p className="flex items-center gap-2 rounded-2xl p-4 text-lg font-black text-white" style={{ background: flash.ok ? FF.emerald : FF.red }} role="status" data-testid="gate-flash">{flash.ok ? <CheckCircle2 /> : <XCircle />} {flash.text}</p>}

        {tab === "scan" ? (
          <>
            <Scanner onCode={(c) => void look(c)} />
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void look(code); }}>
              <label className="relative flex-1"><span className="sr-only">Ticket code</span><Keyboard size={18} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50" aria-hidden />
                <input className="w-full rounded-2xl border-2 border-[#0F4D2A]/15 bg-white py-4 pl-10 pr-3 font-mono text-lg uppercase" placeholder="NWE-FF-4K7Q2" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" data-testid="input-gate-code" /></label>
              <button type="submit" disabled={looking} className="rounded-2xl px-5 font-black text-white" style={{ background: FF.dark }} data-testid="button-gate-find">{looking ? <Loader2 className="animate-spin" /> : "Find"}</button>
            </form>
            {err && <p className="flex items-start gap-2 rounded-2xl p-4 text-base font-black" style={{ background: "#fdecea", color: "#8a1c13" }} role="alert" data-testid="gate-error"><XCircle className="mt-0.5 shrink-0" /> INVALID: {err}</p>}
            {ticket && <TicketAtGate key={ticket.ticketCode + ticket.checkedInCount} t={ticket} onDone={(t, n) => { setTicket(null); setCode(""); setFlash({ ok: true, text: `Admitted ${n}: ${t.fullName} (${t.checkedInCount} of ${t.partySize} in)` }); }} />}
          </>
        ) : (
          <>
            <Walkin onIssued={(t) => { setTab("scan"); setTicket(t); setFlash({ ok: true, text: `Ticket ${t.ticketCode} issued to ${t.fullName}` }); }} />
          </>
        )}
        {ticket && <p className="text-center text-xs"><a className="font-bold underline" href={asset(ticketPath(ticket))} target="_blank" rel="noreferrer">Open the ticket to print it</a></p>}
      </div>
    </div>
  );
}
