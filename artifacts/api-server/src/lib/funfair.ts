import { randomBytes, randomInt } from "node:crypto";
import type { FunfairPackageLine, FunfairRegistrationRecord } from "@workspace/db";

/** The fair itself. Prices and packages live in the database (the office edits them); these never change. */
export const FUNFAIR = {
  title: "New World Emerald Fun Fair & Carol Party",
  date: "Saturday 5 December 2026",
  time: "9:00 AM",
  venue: "Plot 1, Emerald Building, New World Crescent, Oygiene, Audu Avenue, FOI Kubwa, Abuja",
  theme: "A Magical Christmas: Spreading Love, Joy and Togetherness",
  contacts: ["09060516753", "08131850593"],
  motto: "Believe Bigger Aim Higher",
};

export const DEFAULT_PACKAGES = [
  { name: "Full Emerald Package", description: "Food and every game", priceKobo: 30_000_00, sortOrder: 1 },
  { name: "Food Only", description: "Food and drinks", priceKobo: 15_000_00, sortOrder: 2 },
  { name: "Games Only", description: "Every game and ride", priceKobo: 15_000_00, sortOrder: 3 },
];

// No 0/O, 1/I or L, so a code read aloud or typed at the gate is not mistaken.
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newTicketCode() {
  let code = "";
  for (let i = 0; i < 5; i++) code += CODE_LETTERS[randomInt(CODE_LETTERS.length)];
  return `NWE-FF-${code}`;
}
export const newViewKey = () => randomBytes(12).toString("base64url");

/** What gate staff typed or scanned, as a ticket code: "nwe ff 4k7q2", "NWE-FF-4K7Q2" or just "4K7Q2". */
export function normalTicketCode(raw: string) {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const tail = s.startsWith("NWEFF") ? s.slice(5) : s;
  return /^[A-HJKMNP-Z2-9]{5}$/.test(tail) ? `NWE-FF-${tail}` : "";
}

/** The last 10 digits of a Nigerian number, so 0906..., +234906... and 234906... all match. */
export const phoneKey = (raw: string) => raw.replace(/\D/g, "").slice(-10);
export const emailKey = (raw: string) => raw.trim().toLowerCase();
export const validEmail = (raw: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw.trim());

/** A guest's packages: one per person, all of them active, adding up to the party size. */
export function priceGuests(
  choices: { packageId: number; quantity: number }[],
  packages: { id: number; name: string; priceKobo: number; active: boolean }[],
  partySize: number,
): { lines: FunfairPackageLine[]; total: number } | { error: string } {
  const lines: FunfairPackageLine[] = [];
  for (const c of choices) {
    if (!c.quantity) continue;
    const p = packages.find((x) => x.id === c.packageId && x.active);
    if (!p) return { error: "One of the packages chosen is not available. Please choose again." };
    const line = lines.find((l) => l.packageId === p.id);
    if (line) line.quantity += c.quantity; else lines.push({ packageId: p.id, name: p.name, priceKobo: p.priceKobo, quantity: c.quantity });
  }
  const people = lines.reduce((n, l) => n + l.quantity, 0);
  if (people !== partySize) return { error: `Choose a package for each person: ${people} chosen for ${partySize} ${partySize === 1 ? "person" : "people"}.` };
  return { lines, total: lines.reduce((n, l) => n + l.priceKobo * l.quantity, 0) };
}

export const naira = (kobo: number) => "₦" + (kobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const TYPE_LABEL: Record<string, string> = { parent: "Parent", student: "Student", guest: "Guest" };
export const STATUS_LABEL: Record<string, string> = { free: "Free entry", pending: "Waiting for payment confirmation", paid: "Paid", failed: "Payment not confirmed" };

/** The ticket email: the same design as the ticket page, with its QR code and a link to open or print it. */
export function ticketEmail(r: FunfairRegistrationRecord, base: string, bank?: { bankName: string; accountName: string; accountNumber: string }) {
  const link = `${base}/funfair/ticket/${encodeURIComponent(r.ticketCode)}/${encodeURIComponent(r.viewKey)}`;
  const qr = `${base}/api/portal/funfair/tickets/${encodeURIComponent(r.ticketCode)}/${encodeURIComponent(r.viewKey)}/qr.png`;
  const valid = r.paymentStatus === "free" || r.paymentStatus === "paid";
  const lines = r.packages.map((l) => `${l.quantity} × ${esc(l.name)} (${naira(l.priceKobo)})`).join("<br>");
  const row = (k: string, v: string) => `<tr><td style="padding:6px 0;color:#5b6b60;font-size:13px;width:140px">${k}</td><td style="padding:6px 0;font-size:14px;color:#0F4D2A;font-weight:600">${v}</td></tr>`;
  const pay = !valid && r.paymentStatus === "pending" && bank?.accountNumber
    ? `<div style="margin:18px 0;padding:14px 16px;border-radius:12px;background:#FFF6E0;border:1px solid #F5B800;color:#3d2f00;font-size:14px;line-height:1.5">
         <b>To complete your booking, transfer ${naira(r.amountKobo)}</b> to ${esc(bank.bankName)}, ${esc(bank.accountName)}, <b>${esc(bank.accountNumber)}</b>.
         Use <b>${esc(r.ticketCode)}</b> as the transfer narration, then upload the receipt from your ticket page. Your ticket becomes valid once the school confirms payment.</div>`
    : "";
  const subject = valid ? `Your Fun Fair & Carol Party ticket ${r.ticketCode}` : `Your Fun Fair & Carol Party booking ${r.ticketCode}: payment needed`;
  const html = `<!doctype html><html><body style="margin:0;background:#FFF6E0;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="background:#0F4D2A;border-radius:18px 18px 0 0;padding:20px 22px;color:#fff">
      <table role="presentation" style="width:100%"><tr>
        <td style="width:64px"><img src="${base}/logo.jpg" width="56" height="64" alt="New World Emerald Private School" style="display:block;border-radius:8px;background:#fff"></td>
        <td style="padding-left:12px"><div style="font-size:16px;font-weight:700;letter-spacing:.5px">NEW WORLD EMERALD PRIVATE SCHOOL</div>
          <div style="font-size:11px;font-weight:700;letter-spacing:2px;color:#F5B800;margin-top:4px">${esc(FUNFAIR.motto.toUpperCase())}</div></td>
      </tr></table>
      <div style="font-size:26px;font-weight:800;color:#F5B800;margin-top:16px">Fun Fair &amp; Carol Party Ticket</div>
      <div style="font-size:13px;opacity:.85;margin-top:4px">${esc(FUNFAIR.theme)}</div>
    </div>
    <div style="background:#fff;border-radius:0 0 18px 18px;padding:22px;border:1px solid #e6dcc0;border-top:0">
      <div style="text-align:center">
        <img src="${qr}" width="200" height="200" alt="Ticket QR code ${esc(r.ticketCode)}" style="display:inline-block">
        <div style="font-family:monospace;font-size:22px;font-weight:700;letter-spacing:2px;color:#0F4D2A;margin-top:6px">${esc(r.ticketCode)}</div>
        <div style="display:inline-block;margin-top:8px;padding:4px 12px;border-radius:999px;font-size:12px;font-weight:700;background:${valid ? "#1B7A3E" : "#E63B2E"};color:#fff">${esc(STATUS_LABEL[r.paymentStatus] ?? r.paymentStatus)}</div>
      </div>
      ${pay}
      <table role="presentation" style="width:100%;margin-top:16px;border-collapse:collapse">
        ${row("Name", esc(r.fullName))}
        ${row("Ticket type", esc(TYPE_LABEL[r.attendeeType] ?? r.attendeeType))}
        ${r.children?.length ? row(r.children.length === 1 ? "Child" : "Children", r.children.map((c) => `${esc(c.name)} (${esc(c.admissionNumber)})`).join("<br>")) : ""}
        ${row("People admitted", String(r.partySize))}
        ${r.packages.length ? row("Packages", lines) : ""}
        ${row("Amount", r.amountKobo ? naira(r.amountKobo) : "Free")}
        ${row("Date", `${FUNFAIR.date}, ${FUNFAIR.time}`)}
        ${row("Venue", esc(FUNFAIR.venue))}
      </table>
      <div style="text-align:center;margin-top:20px"><a href="${link}" style="display:inline-block;background:#E63B2E;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:12px">Open or print your ticket</a></div>
      <p style="font-size:12px;color:#5b6b60;margin-top:18px;line-height:1.5">Show this QR code at the gate. Questions: ${FUNFAIR.contacts.join(" or ")}.</p>
    </div>
  </div></body></html>`;
  const text = [`${FUNFAIR.title}: ticket ${r.ticketCode}`, `Name: ${r.fullName}`, `Type: ${TYPE_LABEL[r.attendeeType]}`, `People admitted: ${r.partySize}`,
    `Status: ${STATUS_LABEL[r.paymentStatus]}`, r.amountKobo ? `Amount: ${naira(r.amountKobo)}` : "Free entry",
    !valid && bank?.accountNumber ? `Pay ${naira(r.amountKobo)} to ${bank.bankName}, ${bank.accountName}, ${bank.accountNumber}, narration ${r.ticketCode}.` : "",
    `${FUNFAIR.date}, ${FUNFAIR.time}. ${FUNFAIR.venue}.`, `Open or print: ${link}`, `Questions: ${FUNFAIR.contacts.join(" or ")}`].filter(Boolean).join("\n");
  return { subject, html, text };
}
