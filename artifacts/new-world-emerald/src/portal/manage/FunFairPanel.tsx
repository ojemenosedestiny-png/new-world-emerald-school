import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetFunfairAdminQueryKey, getGetFunfairEventQueryKey, useGetFunfairAdmin, useManageFunfair, type FunfairAdminCommand, type FunfairEvent, type FunfairPackage, type FunfairStaffTicket } from "@workspace/api-client-react";
import { CheckCircle2, Download, ExternalLink, Image as ImageIcon, Mail, Plus, ScanLine, Search, Ticket, XCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { asset } from "@/lib/asset";
import { ErrorPanel, Skeleton, StatusPill } from "../ui";
import { errorMessage, formatDateTime, fromLocalInput, toLocalInput } from "../lib";
import { STATUS, TYPE_LABEL, naira, ticketPath } from "@/components/funfair/shared";
import { downloadCsv } from "./results";

const TONE: Record<string, "green" | "gold" | "red" | "muted"> = { free: "green", paid: "green", pending: "gold", failed: "red" };
const csvCell = (v: string | number) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

function useFunfairCommand() {
  const m = useManageFunfair();
  const qc = useQueryClient();
  const { toast } = useToast();
  const run = async (data: FunfairAdminCommand) => {
    try {
      const r = await m.mutateAsync({ data });
      toast({ title: r.message });
      await Promise.all([qc.invalidateQueries({ queryKey: getGetFunfairAdminQueryKey() }), qc.invalidateQueries({ queryKey: getGetFunfairEventQueryKey() })]);
      return true;
    } catch (e) { toast({ variant: "destructive", title: "Not saved", description: errorMessage(e) }); return false; }
  };
  return { run, pending: m.isPending };
}

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="portal-card p-4">
      <p className="portal-label">{label}</p>
      <p className="mt-1 font-serif text-3xl font-semibold tabular-nums">{value}</p>
      {note && <p className="mt-0.5 text-xs text-[hsl(var(--p-ink)/0.6)]">{note}</p>}
    </div>
  );
}

function PackageRow({ p, onSave, pending }: { p?: FunfairPackage; onSave: (v: { id?: number; name: string; description: string; priceKobo: number; active: boolean }) => Promise<boolean>; pending: boolean }) {
  const [v, setV] = useState({ name: p?.name ?? "", description: p?.description ?? "", price: p ? String(p.priceKobo / 100) : "", active: p?.active ?? true });
  const changed = !p || v.name !== p.name || v.description !== p.description || Number(v.price) * 100 !== p.priceKobo || v.active !== p.active;
  const valid = v.name.trim() && Number(v.price) >= 0 && v.price !== "";
  return (
    <li className="grid gap-2 rounded-xl border border-[hsl(var(--p-line))] p-3 sm:grid-cols-[1.2fr_1.4fr_120px_auto_auto] sm:items-center" data-testid={p ? `ff-package-${p.id}` : "ff-package-new"}>
      <input className="portal-input !py-2" placeholder="Package name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} aria-label="Package name" />
      <input className="portal-input !py-2" placeholder="What it includes" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} aria-label="Description" />
      <label className="relative"><span className="sr-only">Price in naira</span><span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm">₦</span>
        <input type="number" min={0} className="portal-input !py-2 !pl-7" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} data-testid={p ? `ff-price-${p.id}` : "ff-price-new"} /></label>
      <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> On sale</label>
      <button type="button" className="portal-btn !py-2 text-sm" disabled={pending || !changed || !valid} onClick={() => void onSave({ ...(p ? { id: p.id } : {}), name: v.name, description: v.description, priceKobo: Math.round(Number(v.price) * 100), active: v.active }).then((ok) => { if (ok && !p) setV({ name: "", description: "", price: "", active: true }); })} data-testid={p ? `ff-save-${p.id}` : "ff-add-package"}>{p ? "Save" : <><Plus size={14} /> Add</>}</button>
    </li>
  );
}

function Settings({ event, run, pending }: { event: FunfairEvent; run: (d: FunfairAdminCommand) => Promise<boolean>; pending: boolean }) {
  const [s, setS] = useState({ closesAt: event.closesAt, bankName: event.bankName, accountName: event.accountName, accountNumber: event.accountNumber, paymentNote: event.paymentNote, bannerDesktop: event.bannerDesktop, bannerMobile: event.bannerMobile });
  const closedByToggle = !event.open && Date.now() < new Date(event.closesAt).getTime();
  return (
    <section className="portal-card space-y-4 p-5" aria-labelledby="ff-settings">
      <h3 id="ff-settings" className="font-serif text-xl font-semibold">Settings</h3>
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[hsl(var(--p-paper-2)/0.7)] p-3">
        <StatusPill tone={event.open ? "green" : "red"}>{event.open ? "Online registration open" : "Online registration closed"}</StatusPill>
        <button type="button" className={event.open ? "portal-btn-ghost" : "portal-btn"} disabled={pending} onClick={() => void run({ action: "saveSettings", settings: { registrationOpen: !event.open || closedByToggle ? true : false } })} data-testid="button-ff-toggle-open">
          {event.open ? "Close registration now" : "Open registration"}
        </button>
        <span className="text-xs text-[hsl(var(--p-ink)/0.6)]">Walk-ins at the gate always work.</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">Online registration closes<input type="datetime-local" className="portal-input mt-1" value={toLocalInput(s.closesAt)} onChange={(e) => setS({ ...s, closesAt: fromLocalInput(e.target.value) })} data-testid="input-ff-closes" /></label>
        <span />
        <label className="text-sm font-semibold">Bank<input className="portal-input mt-1" value={s.bankName} onChange={(e) => setS({ ...s, bankName: e.target.value })} data-testid="input-ff-bank" /></label>
        <label className="text-sm font-semibold">Account name<input className="portal-input mt-1" value={s.accountName} onChange={(e) => setS({ ...s, accountName: e.target.value })} /></label>
        <label className="text-sm font-semibold">Account number<input className="portal-input mt-1 font-mono" inputMode="numeric" value={s.accountNumber} onChange={(e) => setS({ ...s, accountNumber: e.target.value })} data-testid="input-ff-account" /></label>
        <label className="text-sm font-semibold">Note for payers (optional)<input className="portal-input mt-1" value={s.paymentNote} onChange={(e) => setS({ ...s, paymentNote: e.target.value })} /></label>
      </div>
      {!event.accountNumber && <p className="text-xs text-[hsl(var(--p-ink)/0.6)]">Leave the account empty to show the school fees account to guests.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {(["bannerDesktop", "bannerMobile"] as const).map((k) => (
          <div key={k}>
            <label className="text-sm font-semibold">{k === "bannerDesktop" ? "Desktop banner (1920 × 720)" : "Phone banner (1080 × 1350)"}<input className="portal-input mt-1 text-sm" value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} placeholder="/images/funfair/banner.webp or https://..." /></label>
            <img src={asset(s[k])} alt="" className={"mt-2 rounded-lg border border-[hsl(var(--p-line))] object-cover " + (k === "bannerDesktop" ? "aspect-[8/3] w-full" : "aspect-[4/5] w-32")} />
          </div>
        ))}
      </div>
      <p className="text-xs text-[hsl(var(--p-ink)/0.6)]">To change a banner, upload the picture in the website's media library (Admin portal), copy its address and paste it here.</p>
      <button type="button" className="portal-btn" disabled={pending} onClick={() => void run({ action: "saveSettings", settings: s })} data-testid="button-ff-save-settings">Save settings</button>
    </section>
  );
}

/** The office's Fun Fair workspace: numbers, payments to confirm, every registration, packages and settings. */
export function FunFairPanel() {
  const q = useGetFunfairAdmin({ query: { queryKey: getGetFunfairAdminQueryKey(), refetchInterval: 60_000 } });
  const cmd = useFunfairCommand();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const rows = q.data?.registrations ?? [];
  const stats = useMemo(() => {
    const valid = rows.filter((r) => r.paymentStatus === "free" || r.paymentStatus === "paid");
    const people = (t: string) => rows.filter((r) => r.attendeeType === t).reduce((n, r) => n + r.partySize, 0);
    const paid = rows.filter((r) => r.paymentStatus === "paid");
    const byPackage = new Map<string, number>(), byMethod = new Map<string, number>();
    for (const r of paid) {
      for (const l of r.packages) byPackage.set(l.name, (byPackage.get(l.name) ?? 0) + l.priceKobo * l.quantity);
      byMethod.set(r.paymentMethod, (byMethod.get(r.paymentMethod) ?? 0) + r.amountKobo);
    }
    return {
      tickets: rows.length, parents: people("parent"), students: people("student"), guests: people("guest"),
      expected: valid.reduce((n, r) => n + r.partySize, 0), arrived: rows.reduce((n, r) => n + r.checkedInCount, 0),
      revenue: paid.reduce((n, r) => n + r.amountKobo, 0), byPackage: [...byPackage], byMethod: [...byMethod],
      pending: rows.filter((r) => r.paymentStatus === "pending"),
    };
  }, [rows]);
  const s = search.trim().toLowerCase();
  const shown = rows.filter((r) => (!type || r.attendeeType === type) && (!status || r.paymentStatus === status)
    && (!s || [r.ticketCode, r.fullName, r.phone, r.email, r.admissionNumber, r.childName].some((v) => v.toLowerCase().includes(s))));
  const exportCsv = () => {
    const head = ["Ticket", "Type", "Name", "Phone", "Email", "Admission number", "Child", "Class", "People", "Packages", "Amount (NGN)", "Payment method", "Payment status", "Transfer reference", "Source", "Admitted", "Registered", "Created by", "Confirmed by"];
    const lines = shown.map((r) => [r.ticketCode, TYPE_LABEL[r.attendeeType], r.fullName, r.phone, r.email, r.admissionNumber, r.childName, r.className, r.partySize,
      r.packages.map((l) => `${l.quantity} x ${l.name}`).join("; "), r.amountKobo / 100, r.paymentMethod, r.paymentStatus, r.transferReference ?? "", r.source, r.checkedInCount,
      new Date(r.createdAt).toLocaleString("en-NG"), r.createdBy, r.confirmedBy ?? ""].map(csvCell).join(","));
    downloadCsv(`fun-fair-registrations-${new Date().toISOString().slice(0, 10)}.csv`, [head.join(","), ...lines].join("\n"));
  };

  if (q.isLoading) return <Skeleton className="h-72" />;
  if (q.isError || !q.data) return <ErrorPanel title="The Fun Fair did not load" message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  return (
    <div className="space-y-6" data-testid="panel-funfair">
      <div className="flex flex-wrap gap-2">
        <a href={asset("/admin/funfair/checkin")} className="portal-btn" data-testid="link-ff-gate"><ScanLine size={15} /> Gate check-in and walk-ins</a>
        <a href={asset("/funfair")} target="_blank" rel="noreferrer" className="portal-btn-ghost"><ExternalLink size={14} /> Public page</a>
        <button type="button" className="portal-btn-ghost" onClick={exportCsv} disabled={!shown.length} data-testid="button-ff-export"><Download size={14} /> Export CSV (Excel)</button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="ff-stats">
        <Stat label="Tickets" value={stats.tickets} note={`${stats.parents + stats.students + stats.guests} people registered`} />
        <Stat label="Parents · students · guests" value={`${stats.parents} · ${stats.students} · ${stats.guests}`} note="People on each kind of ticket" />
        <Stat label="Arrived" value={`${stats.arrived} / ${stats.expected}`} note="Admitted at the gate / valid tickets' people" />
        <Stat label="Paid" value={naira(stats.revenue)} note={stats.pending.length ? `${stats.pending.length} transfers waiting (${naira(stats.pending.reduce((n, r) => n + r.amountKobo, 0))})` : "No transfers waiting"} />
      </div>
      {(stats.byPackage.length > 0 || stats.byMethod.length > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="portal-card p-4"><p className="portal-label">Revenue by package</p><ul className="mt-2 space-y-1 text-sm">{stats.byPackage.map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><b>{naira(v)}</b></li>)}</ul></div>
          <div className="portal-card p-4"><p className="portal-label">Revenue by payment method</p><ul className="mt-2 space-y-1 text-sm">{stats.byMethod.map(([k, v]) => <li key={k} className="flex justify-between capitalize"><span>{k}</span><b>{naira(v)}</b></li>)}</ul></div>
        </div>
      )}

      {stats.pending.length > 0 && (
        <section className="portal-card space-y-3 p-5" aria-labelledby="ff-pending" data-testid="ff-pending">
          <h3 id="ff-pending" className="font-serif text-xl font-semibold">Transfers to confirm ({stats.pending.length})</h3>
          <p className="text-sm text-[hsl(var(--p-ink)/0.65)]">Check each against the bank statement. Confirming makes the ticket valid at the gate and emails it to the guest.</p>
          <ul className="space-y-2">{[...stats.pending].sort((a, b) => Number(!!b.proofImageId || !!b.transferReference) - Number(!!a.proofImageId || !!a.transferReference)).map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[hsl(var(--p-line))] p-3" data-testid={"ff-pending-" + r.id}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{r.fullName} <span className="font-mono text-xs">{r.ticketCode}</span></p>
                <p className="text-xs text-[hsl(var(--p-ink)/0.65)]">{naira(r.amountKobo)} · {r.partySize} {r.partySize === 1 ? "person" : "people"} · {r.phone}{r.transferReference ? ` · ref ${r.transferReference}` : ""}</p>
              </div>
              {r.proofImageId ? <a className="portal-btn-ghost !py-1.5 text-xs" href={asset(`/api/portal/images/${r.proofImageId}`)} target="_blank" rel="noreferrer"><ImageIcon size={13} /> Receipt</a> : !r.transferReference && <span className="text-xs text-[hsl(var(--p-ink)/0.5)]">No receipt yet</span>}
              <button type="button" className="portal-btn !py-1.5 text-xs" disabled={cmd.pending} onClick={() => void cmd.run({ action: "confirmPayment", registrationId: r.id })} data-testid={"ff-confirm-" + r.id}><CheckCircle2 size={13} /> Confirm paid</button>
              <button type="button" className="portal-btn-ghost !py-1.5 text-xs" disabled={cmd.pending} onClick={() => void cmd.run({ action: "rejectPayment", registrationId: r.id })} data-testid={"ff-reject-" + r.id}><XCircle size={13} /> Not paid</button>
            </li>
          ))}</ul>
        </section>
      )}

      <section className="space-y-3" aria-labelledby="ff-list">
        <h3 id="ff-list" className="font-serif text-xl font-semibold">Registrations</h3>
        <div className="flex flex-wrap gap-2">
          <label className="relative min-w-[14rem] flex-1"><span className="sr-only">Search</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
            <input className="portal-input !pl-9" placeholder="Name, ticket code, phone, email or admission number" value={search} onChange={(e) => setSearch(e.target.value)} data-testid="input-ff-search" /></label>
          <select className="portal-input !w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type" data-testid="select-ff-type"><option value="">Everyone</option><option value="parent">Parents</option><option value="student">Students</option><option value="guest">Guests</option></select>
          <select className="portal-input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Payment" data-testid="select-ff-status"><option value="">Any payment</option><option value="free">Free</option><option value="paid">Paid</option><option value="pending">Waiting</option><option value="failed">Not paid</option></select>
        </div>
        <div className="portal-card overflow-x-auto !p-0">
          <table className="w-full min-w-[820px] text-sm" data-testid="table-ff">
            <thead className="text-left text-xs uppercase tracking-wider text-[hsl(var(--p-ink)/0.6)]"><tr><th className="px-4 py-2">Ticket</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Type</th><th className="px-3 py-2 text-right">People</th><th className="px-3 py-2 text-right">In</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">Payment</th><th className="px-3 py-2">Registered</th><th className="px-3 py-2" /></tr></thead>
            <tbody>{shown.map((r: FunfairStaffTicket) => (
              <tr key={r.id} className="border-t border-[hsl(var(--p-line))]" data-testid={"ff-row-" + r.id}>
                <td className="px-4 py-2 font-mono text-xs font-semibold">{r.ticketCode}{r.source === "walk_in" && <span className="ml-1 rounded bg-[hsl(var(--p-paper-2))] px-1 font-sans text-[10px]">walk-in</span>}</td>
                <td className="px-3 py-2"><span className="font-semibold">{r.fullName}</span><span className="block text-xs text-[hsl(var(--p-ink)/0.55)]">{r.childName ? `Child: ${r.childName} · ` : ""}{r.phone}</span></td>
                <td className="px-3 py-2">{TYPE_LABEL[r.attendeeType]}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.partySize}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.checkedInCount}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.amountKobo ? naira(r.amountKobo) : "Free"}</td>
                <td className="px-3 py-2"><StatusPill tone={TONE[r.paymentStatus] ?? "muted"}>{STATUS[r.paymentStatus]?.label ?? r.paymentStatus}</StatusPill></td>
                <td className="px-3 py-2 text-xs">{formatDateTime(r.createdAt)}</td>
                <td className="px-3 py-2"><div className="flex gap-1">
                  <a className="portal-btn-ghost !px-2 !py-1" href={asset(ticketPath(r))} target="_blank" rel="noreferrer" aria-label={`Open ticket ${r.ticketCode}`}><Ticket size={13} /></a>
                  {r.email && <button type="button" className="portal-btn-ghost !px-2 !py-1" disabled={cmd.pending} onClick={() => void cmd.run({ action: "resendEmail", registrationId: r.id })} aria-label={`Email ticket ${r.ticketCode} again`}><Mail size={13} /></button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table>
          {!shown.length && <p className="p-6 text-center text-sm text-[hsl(var(--p-ink)/0.6)]">{rows.length ? "No registration matches." : "No registrations yet. Share the Fun Fair page: /funfair"}</p>}
        </div>
      </section>

      <section className="portal-card space-y-3 p-5" aria-labelledby="ff-packages">
        <h3 id="ff-packages" className="font-serif text-xl font-semibold">Guest packages and prices</h3>
        <p className="text-sm text-[hsl(var(--p-ink)/0.65)]">Students and parents enter free. A new price applies to new bookings; tickets already issued keep the price they were booked at.</p>
        <ul className="space-y-2">{q.data.packages.map((p) => <PackageRow key={p.id + ":" + p.priceKobo + ":" + p.active + ":" + p.name} p={p} pending={cmd.pending} onSave={(v) => cmd.run({ action: "savePackage", package: v })} />)}
          <PackageRow pending={cmd.pending} onSave={(v) => cmd.run({ action: "savePackage", package: v })} /></ul>
      </section>

      <Settings key={q.data.event.closesAt + q.data.event.accountNumber + q.data.event.bannerDesktop + q.data.event.bannerMobile} event={q.data.event} run={cmd.run} pending={cmd.pending} />
    </div>
  );
}
