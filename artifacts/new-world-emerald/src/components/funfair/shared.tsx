import type { FunfairTicket } from "@workspace/api-client-react";
import { CalendarDays, Clock, MapPin, Users } from "lucide-react";
import { asset } from "@/lib/asset";

/** The fair itself (prices and packages come from the server, which the office edits). */
export const FUNFAIR = {
  title: "New World Emerald Fun Fair & Carol Party",
  name: "Fun Fair & Carol Party",
  date: "Saturday 5 December 2026",
  shortDate: "Sat, 5th December",
  time: "9:00 AM",
  venue: "Plot 1, Emerald Building, New World Crescent, Oygiene, Audu Avenue, FOI Kubwa, Abuja",
  shortVenue: "FOI Kubwa, Abuja",
  theme: "A Magical Christmas",
  themeLine: "Spreading Love, Joy and Togetherness",
  contacts: ["09060516753", "08131850593"],
  motto: "Believe Bigger Aim Higher",
  // The day after the fair: the homepage stops promoting it.
  endsAt: new Date("2026-12-06T00:00:00+01:00"),
};
/**
 * The school's own banners, under new names whenever the picture changes, so browsers and Cloudflare that saved
 * the old picture (it said Friday) fetch the new one. A banner the office set to its own link is left alone.
 */
export const BANNER = { desktop: "/images/funfair/banner-meal.webp", mobile: "/images/funfair/banner-mobile-meal.webp" };
const OLD_BANNERS: Record<string, string> = {
  "/images/funfair/banner.webp": BANNER.desktop, "/images/funfair/banner-mobile.webp": BANNER.mobile,
  "/images/funfair/banner-sat.webp": BANNER.desktop, "/images/funfair/banner-mobile-sat.webp": BANNER.mobile,
  "/images/funfair/banner-carol.webp": BANNER.desktop, "/images/funfair/banner-mobile-carol.webp": BANNER.mobile,
};
export function bannerSrc(path: string | undefined, fallback: string) {
  const p = OLD_BANNERS[path ?? ""] ?? (path || fallback);
  return /^https?:\/\//i.test(p) ? p : asset(p);
}
export const FF = { emerald: "#1B7A3E", dark: "#0F4D2A", red: "#E63B2E", gold: "#F5B800", sky: "#4FB3E8", cream: "#FFF6E0" };

export const naira = (kobo: number) => "₦" + (kobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 });
export const TYPE_LABEL: Record<string, string> = { parent: "Parent", student: "Student", guest: "Guest" };
export const STATUS: Record<string, { label: string; bg: string }> = {
  free: { label: "Free entry", bg: FF.emerald },
  paid: { label: "Paid", bg: FF.emerald },
  pending: { label: "Waiting for payment confirmation", bg: "#B7791F" },
  failed: { label: "Payment not confirmed", bg: FF.red },
};
export const ticketValid = (t: Pick<FunfairTicket, "paymentStatus">) => t.paymentStatus === "free" || t.paymentStatus === "paid";
export const ticketPath = (t: Pick<FunfairTicket, "ticketCode" | "viewKey">) => `/funfair/ticket/${encodeURIComponent(t.ticketCode)}/${encodeURIComponent(t.viewKey)}`;
export const qrUrl = (t: Pick<FunfairTicket, "ticketCode" | "viewKey">) => asset(`/api/portal/funfair/tickets/${encodeURIComponent(t.ticketCode)}/${encodeURIComponent(t.viewKey)}/qr.png`);

export function EventFacts({ dark = false }: { dark?: boolean }) {
  const chip = "flex items-start gap-2 rounded-xl border px-3 py-2 text-sm " + (dark ? "border-white/20 bg-white/5 text-white" : "border-[#0F4D2A]/15 bg-white text-[#0F4D2A]");
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <p className={chip}><CalendarDays size={16} className="mt-0.5 shrink-0" style={{ color: FF.gold }} aria-hidden /><span><b className="block text-[10px] uppercase tracking-[0.18em] opacity-70">Date</b>{FUNFAIR.date}</span></p>
      <p className={chip}><Clock size={16} className="mt-0.5 shrink-0" style={{ color: FF.gold }} aria-hidden /><span><b className="block text-[10px] uppercase tracking-[0.18em] opacity-70">Time</b>{FUNFAIR.time}</span></p>
      <p className={chip}><MapPin size={16} className="mt-0.5 shrink-0" style={{ color: FF.gold }} aria-hidden /><span><b className="block text-[10px] uppercase tracking-[0.18em] opacity-70">Venue</b>{FUNFAIR.shortVenue}</span></p>
    </div>
  );
}

/** The ticket, as shown on screen, printed, and in the email. */
export function TicketCard({ t }: { t: FunfairTicket }) {
  const valid = ticketValid(t);
  const st = STATUS[t.paymentStatus] ?? STATUS.pending;
  const row = (k: string, v: string) => (
    <div className="flex justify-between gap-4 border-b border-dashed border-[#0F4D2A]/15 py-2 text-sm last:border-0"><dt className="text-[#0F4D2A]/65">{k}</dt><dd className="text-right font-semibold text-[#0F4D2A]">{v}</dd></div>
  );
  return (
    <article className="funfair-ticket mx-auto w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-xl ring-1 ring-[#0F4D2A]/10 print:shadow-none" data-testid="funfair-ticket">
      <header className="relative px-5 pb-5 pt-5 text-white" style={{ background: FF.dark }}>
        <div className="flex items-center gap-3">
          <img src={asset("/logo.jpg")} width={52} height={60} alt="New World Emerald Private School" className="h-[60px] w-[52px] rounded-lg bg-white object-contain p-1" />
          <div className="min-w-0">
            <p className="text-sm font-extrabold leading-tight tracking-wide">NEW WORLD EMERALD PRIVATE SCHOOL</p>
            <p className="mt-1 text-[10px] font-bold tracking-[0.22em]" style={{ color: FF.gold }}>{FUNFAIR.motto.toUpperCase()}</p>
          </div>
        </div>
        <p className="mt-4 text-2xl font-black" style={{ color: FF.gold }}>Fun Fair &amp; Carol Party Ticket</p>
        <p className="text-xs text-white/80">{FUNFAIR.theme}: {FUNFAIR.themeLine}</p>
        <div className="absolute -bottom-3 left-0 right-0 flex justify-between px-1" aria-hidden>{Array.from({ length: 18 }, (_, i) => <span key={i} className="h-6 w-6 rounded-full bg-white" />)}</div>
      </header>
      <div className="px-5 pb-5 pt-7 text-center">
        <img src={qrUrl(t)} width={190} height={190} alt={`QR code for ticket ${t.ticketCode}`} className={"mx-auto h-[190px] w-[190px] " + (valid ? "" : "opacity-40")} data-testid="img-ticket-qr" />
        <p className="mt-2 font-mono text-2xl font-black tracking-[0.12em]" style={{ color: FF.dark }} data-testid="text-ticket-code">{t.ticketCode}</p>
        <span className="mt-2 inline-block rounded-full px-3 py-1 text-xs font-bold text-white" style={{ background: st.bg }} data-testid="text-ticket-status">{st.label}</span>
        <dl className="mt-4 text-left">
          {row("Name", t.fullName)}
          {row("Ticket type", TYPE_LABEL[t.attendeeType] ?? t.attendeeType)}
          {t.children?.length
            ? row(t.children.length === 1 ? "Child" : "Children", t.children.map((c) => `${c.name}${c.admissionNumber ? ` (${c.admissionNumber})` : ""}`).join(", "))
            : t.childName ? row("Child", `${t.childName}${t.admissionNumber ? ` (${t.admissionNumber})` : ""}`) : t.admissionNumber ? row("Admission number", t.admissionNumber) : null}
          {row("People admitted", String(t.partySize))}
          {t.packages.length > 0 && row("Packages", t.packages.map((l) => `${l.quantity} × ${l.name}`).join(", "))}
          {row("Amount", t.amountKobo ? naira(t.amountKobo) : "Free")}
          {row("Payment", t.paymentStatus === "free" ? "Free entry" : t.paymentStatus === "paid" ? `Paid${t.paymentMethod === "cash" ? " (cash)" : t.paymentMethod === "transfer" ? " (transfer)" : ""}` : st.label)}
          {row("Date", `${FUNFAIR.date}, ${FUNFAIR.time}`)}
        </dl>
        <p className="mt-3 flex items-start gap-1.5 text-left text-xs text-[#0F4D2A]/70"><MapPin size={13} className="mt-0.5 shrink-0" aria-hidden />{FUNFAIR.venue}</p>
        {t.checkedInCount > 0 && <p className="mt-2 flex items-center justify-center gap-1 text-xs font-semibold" style={{ color: FF.emerald }}><Users size={13} aria-hidden /> {t.checkedInCount} of {t.partySize} admitted</p>}
        {!valid && <p className="mt-3 rounded-xl px-3 py-2 text-xs font-semibold" style={{ background: FF.cream, color: "#6b4f00" }}>This ticket works at the gate once the school confirms your payment.</p>}
      </div>
    </article>
  );
}
