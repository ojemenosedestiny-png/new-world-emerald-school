import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { checkFunfairPupil, useFindFunfairTickets, useGetFunfairEvent, useRegisterFunfair, getGetFunfairEventQueryKey, type FunfairTicket } from "@workspace/api-client-react";
import { AlertCircle, ArrowRight, CheckCircle2, GraduationCap, Loader2, Minus, Phone, Plus, Search, Sparkles, Ticket, Users, X } from "lucide-react";
import { Navbar, Footer } from "@/components/Layout";
import { usePageTitle } from "@/lib/pageTitle";
import { errorMessage } from "@/portal/lib";
import { asset } from "@/lib/asset";
import { BANNER, bannerSrc, EventFacts, FF, FUNFAIR, STATUS, TYPE_LABEL, naira, ticketPath } from "@/components/funfair/shared";

type Kind = "parent" | "student" | "guest";
const field = "w-full rounded-xl border-2 border-[#0F4D2A]/15 bg-white px-4 py-3 text-base text-[#0F4D2A] outline-none transition focus:border-[#1B7A3E] focus:ring-4 focus:ring-[#1B7A3E]/15";
const label = "mb-1.5 block text-sm font-bold text-[#0F4D2A]";
const errorText = (e: unknown) => errorMessage(e);
const status = (e: unknown) => (e && typeof e === "object" && "status" in e ? Number((e as { status?: number }).status) : 0);

function Stepper({ value, onChange, min = 0, max = 20, label: name, testId }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string; testId: string }) {
  return (
    <div className="inline-flex items-center rounded-xl border-2 border-[#0F4D2A]/15 bg-white" role="group" aria-label={name}>
      <button type="button" className="grid h-11 w-11 place-items-center text-[#0F4D2A] disabled:opacity-30" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Fewer: ${name}`}><Minus size={16} /></button>
      <span className="w-8 text-center text-lg font-extrabold tabular-nums text-[#0F4D2A]" data-testid={testId}>{value}</span>
      <button type="button" className="grid h-11 w-11 place-items-center text-[#0F4D2A] disabled:opacity-30" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`More: ${name}`}><Plus size={16} /></button>
    </div>
  );
}

/** What the school's records say about an admission number, checked while it is typed. */
type PupilState = { state: "idle" | "checking" | "ok" | "registered" | "missing"; shortName?: string; className?: string };
function usePupilCheck(admission: string): PupilState {
  const [st, setSt] = useState<PupilState>({ state: "idle" });
  useEffect(() => {
    const a = admission.trim();
    if (a.length < 4) { setSt({ state: "idle" }); return; }
    let live = true;
    setSt({ state: "checking" });
    const t = setTimeout(() => {
      checkFunfairPupil({ admissionNumber: a })
        .then((r) => { if (live) setSt(!r.found ? { state: "missing" } : { state: r.registered ? "registered" : "ok", shortName: r.shortName, className: r.className }); })
        .catch(() => { if (live) setSt({ state: "idle" }); });
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [admission]);
  return st;
}

/** An admission number box that says at once whether the pupil is found, and whether they already have a ticket. */
function AdmissionField({ id, label: text, value, onChange, onState, onRemove, testId }: {
  id: string; label: string; value: string; onChange: (v: string) => void; onState: (s: PupilState["state"]) => void; onRemove?: () => void; testId: string;
}) {
  const st = usePupilCheck(value);
  const report = useRef(onState);
  report.current = onState;
  // Recorded as the message appears, so a quick tap on submit already knows.
  useLayoutEffect(() => { report.current(st.state); }, [st.state]);
  return (
    <div>
      <label className={label} htmlFor={id}>{text}</label>
      <div className="flex gap-2">
        <input id={id} className={field + " uppercase"} placeholder="e.g. NW/SEC/24/00126" value={value} onChange={(e) => onChange(e.target.value)} required aria-describedby={id + "-status"} data-testid={testId} />
        {onRemove && <button type="button" onClick={onRemove} className="grid w-12 shrink-0 place-items-center rounded-xl border-2 border-[#0F4D2A]/15 bg-white text-[#0F4D2A]" aria-label={"Remove " + text} data-testid={testId + "-remove"}><X size={18} /></button>}
      </div>
      <p id={id + "-status"} aria-live="polite" className="mt-1.5 min-h-5 text-sm font-semibold" data-testid={testId + "-status"}>
        {st.state === "checking" && <span className="inline-flex items-center gap-1.5 text-[#0F4D2A]/60"><Loader2 size={14} className="animate-spin" /> Checking school records...</span>}
        {st.state === "ok" && <span className="inline-flex items-center gap-1.5" style={{ color: FF.emerald }}><CheckCircle2 size={15} /> {st.shortName}{st.className ? ` · ${st.className}` : ""}</span>}
        {st.state === "registered" && <span className="inline-flex items-start gap-1.5" style={{ color: FF.red }}><AlertCircle size={15} className="mt-0.5 shrink-0" /> Already registered: {st.shortName} already has a Fun Fair ticket. Use "Find my ticket" below.</span>}
        {st.state === "missing" && <span className="inline-flex items-start gap-1.5" style={{ color: "#8a5a00" }}><AlertCircle size={15} className="mt-0.5 shrink-0" /> No pupil with this admission number. Check the school ID card or report card.</span>}
      </p>
    </div>
  );
}

let nextChildKey = 1;
function RegistrationForm() {
  const ev = useGetFunfairEvent({ query: { queryKey: getGetFunfairEventQueryKey(), staleTime: 60_000 } });
  const register = useRegisterFunfair();
  const [, setLocation] = useLocation();
  const [kind, setKind] = useState<Kind | null>(null);
  const [f, setF] = useState({ fullName: "", phone: "", email: "", admissionNumber: "", className: "", partySize: 1 });
  // A parent's children (one family ticket for all of them), and what the records say about each.
  const [kids, setKids] = useState<{ key: number; adm: string }[]>([{ key: 0, adm: "" }]);
  const [checks, setChecks] = useState<Record<number, PupilState["state"]>>({});
  const setCheck = (key: number, st: PupilState["state"]) => setChecks((c) => (c[key] === st ? c : { ...c, [key]: st }));
  const [qty, setQty] = useState<Record<number, number>>({});
  const [problem, setProblem] = useState<{ text: string; notFound?: boolean } | null>(null);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const packages = ev.data?.packages ?? [];
  const chosen = Object.values(qty).reduce((n, q) => n + q, 0);
  const total = useMemo(() => packages.reduce((s, p) => s + p.priceKobo * (qty[p.id] ?? 0), 0), [packages, qty]);

  if (ev.isLoading) return <div className="grid h-40 place-items-center"><Loader2 className="animate-spin" style={{ color: FF.emerald }} /></div>;
  if (!ev.data) return <p className="rounded-2xl bg-white p-6 text-center">The registration form did not load. Please refresh the page, or call {FUNFAIR.contacts.join(" or ")}.</p>;
  if (!ev.data.open) return <p className="rounded-2xl bg-white p-6 text-center font-semibold" style={{ color: FF.dark }} data-testid="text-funfair-closed">{ev.data.closedMessage ?? "Online registration is closed."} Call {FUNFAIR.contacts.join(" or ")}.</p>;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setProblem(null);
    if (!kind) return;
    if (kind === "guest" && chosen !== f.partySize) { setProblem({ text: `Choose a package for each person: ${chosen} chosen for ${f.partySize}.` }); return; }
    const taken = kind === "student" ? checks[-1] === "registered" : kind === "parent" && kids.some((k) => checks[k.key] === "registered");
    if (taken) { setProblem({ text: kind === "student" ? "This student is already registered for the Fun Fair. Each pupil can be on one ticket only." : "A child on this form is already registered for the Fun Fair. Remove them: each pupil can be on one ticket only." }); return; }
    const admissions = kids.map((k) => k.adm.trim()).filter(Boolean);
    if (kind === "parent" && !admissions.length) { setProblem({ text: "Enter your child's admission number." }); return; }
    register.mutate({ data: {
      attendeeType: kind, fullName: f.fullName, phone: f.phone, email: f.email, partySize: kind === "student" ? 1 : kind === "parent" ? Math.max(f.partySize, admissions.length) : f.partySize,
      ...(kind === "student" ? { admissionNumber: f.admissionNumber, className: f.className } : {}), ...(kind === "parent" ? { admissionNumbers: admissions } : {}),
      ...(kind === "guest" ? { packages: Object.entries(qty).filter(([, q]) => q > 0).map(([id, q]) => ({ packageId: Number(id), quantity: q })) } : {}),
    } }, {
      onSuccess: (t) => setLocation(ticketPath(t)),
      onError: (err) => setProblem({ text: errorText(err), notFound: status(err) === 404 && kind !== "guest" }),
    });
  };
  const kinds: { k: Kind; title: string; note: string; icon: typeof Users }[] = [
    { k: "parent", title: "Parent", note: "Free family entry", icon: Users },
    { k: "student", title: "Student", note: "Free entry", icon: GraduationCap },
    { k: "guest", title: "Guest", note: `From ${naira(Math.min(...packages.map((p) => p.priceKobo), 0) || packages[0]?.priceKobo || 0)} per person`, icon: Sparkles },
  ];

  return (
    <form onSubmit={submit} className="space-y-5" noValidate data-testid="form-funfair">
      <fieldset>
        <legend className="mb-3 text-lg font-extrabold" style={{ color: FF.dark }}>I am a:</legend>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {kinds.map(({ k, title, note, icon: Icon }) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setProblem(null); if (k === "parent" && f.partySize < kids.length + 1) set({ partySize: kids.length + 1 }); }} data-testid={"funfair-kind-" + k}
              className={"flex flex-col items-center gap-1 rounded-2xl border-2 px-2 py-4 text-center transition " + (kind === k ? "border-[#1B7A3E] bg-[#1B7A3E] text-white shadow-lg" : "border-[#0F4D2A]/15 bg-white text-[#0F4D2A] hover:border-[#1B7A3E]")}>
              <Icon size={24} aria-hidden />
              <span className="text-base font-extrabold">{title}</span>
              <span className={"text-[11px] font-semibold " + (kind === k ? "text-white/85" : "text-[#0F4D2A]/60")}>{note}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {kind && (
        <div className="space-y-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#0F4D2A]/10 sm:p-6">
          <div><label className={label} htmlFor="ff-name">{kind === "student" ? "Student's full name" : "Full name"}</label>
            <input id="ff-name" className={field} autoComplete="name" value={f.fullName} onChange={(e) => set({ fullName: e.target.value })} required data-testid="input-ff-name" /></div>
          {kind === "parent" && (
            <div className="space-y-3 rounded-2xl p-4" style={{ background: FF.cream }} data-testid="ff-children">
              <p className="text-sm font-bold" style={{ color: FF.dark }}>Your children at New World Emerald <span className="font-semibold opacity-70">· one family ticket for all of them</span></p>
              {kids.map((k, i) => (
                <AdmissionField key={k.key} id={"ff-child-" + k.key} label={`Child ${i + 1}: admission number`} value={k.adm} testId={"input-ff-child-" + i}
                  onChange={(v) => setKids((all) => all.map((x) => (x.key === k.key ? { ...x, adm: v } : x)))} onState={(st) => setCheck(k.key, st)}
                  onRemove={kids.length > 1 ? () => { setKids((all) => all.filter((x) => x.key !== k.key)); set({ partySize: Math.max(kids.length - 1, f.partySize - 1) }); } : undefined} />
              ))}
              {kids.length < 10 && (
                <button type="button" onClick={() => { setKids((all) => [...all, { key: nextChildKey++, adm: "" }]); set({ partySize: Math.min(15, f.partySize + 1) }); }}
                  className="inline-flex items-center gap-2 rounded-xl border-2 border-dashed px-4 py-2.5 text-sm font-bold" style={{ borderColor: FF.emerald, color: FF.emerald }} data-testid="button-ff-add-child">
                  <Plus size={16} /> Add another child
                </button>
              )}
            </div>
          )}
          {kind === "student" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className={label} htmlFor="ff-class">Class</label><input id="ff-class" className={field} placeholder="e.g. JSS 1A" value={f.className} onChange={(e) => set({ className: e.target.value })} data-testid="input-ff-class" /></div>
              <AdmissionField id="ff-adm" label="Admission number" value={f.admissionNumber} onChange={(v) => set({ admissionNumber: v })} onState={(st) => setCheck(-1, st)} testId="input-ff-admission" />
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className={label} htmlFor="ff-phone">{kind === "student" ? "Parent's phone" : "Phone number"}</label><input id="ff-phone" type="tel" inputMode="tel" autoComplete="tel" className={field} placeholder="0803 000 0000" value={f.phone} onChange={(e) => set({ phone: e.target.value })} required data-testid="input-ff-phone" /></div>
            <div><label className={label} htmlFor="ff-email">{kind === "student" ? "Parent's email" : "Email"}</label><input id="ff-email" type="email" inputMode="email" autoComplete="email" className={field} placeholder="Your ticket is sent here" value={f.email} onChange={(e) => set({ email: e.target.value })} required data-testid="input-ff-email" /></div>
          </div>
          {kind === "parent" && (
            <div className="flex flex-wrap items-center justify-between gap-3"><span className={label + " !mb-0"}>Everyone coming (your children and the adults)</span>
              <Stepper value={Math.max(f.partySize, kids.length)} min={kids.length} max={15} onChange={(n) => set({ partySize: n })} label="Family members" testId="text-ff-family" /></div>
          )}
          {kind === "guest" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3"><span className={label + " !mb-0"}>Number of people</span>
                <Stepper value={f.partySize} min={1} max={20} onChange={(n) => set({ partySize: n })} label="Number of people" testId="text-ff-people" /></div>
              <p className="text-sm font-bold" style={{ color: FF.dark }}>Choose a package for each person</p>
              <ul className="space-y-2">
                {packages.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#0F4D2A]/10 p-3" style={{ background: (qty[p.id] ?? 0) > 0 ? FF.cream : "white" }}>
                    <span className="min-w-0"><span className="block font-extrabold" style={{ color: FF.dark }}>{p.name}</span><span className="text-sm text-[#0F4D2A]/70">{p.description ? `${p.description} · ` : ""}<b style={{ color: FF.red }}>{naira(p.priceKobo)}</b> per person</span></span>
                    <Stepper value={qty[p.id] ?? 0} max={f.partySize} onChange={(n) => setQty((q) => ({ ...q, [p.id]: Math.max(0, Math.min(n, f.partySize - (chosen - (q[p.id] ?? 0)))) }))} label={p.name} testId={"text-ff-qty-" + p.id} />
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-white" style={{ background: FF.dark }} data-testid="funfair-total">
                <span className="text-sm">{chosen === f.partySize ? `${chosen} ${chosen === 1 ? "person" : "people"}` : <span style={{ color: FF.gold }}>Choose {f.partySize - chosen > 0 ? `${f.partySize - chosen} more` : `${chosen - f.partySize} fewer`}</span>}</span>
                <span className="text-2xl font-black" style={{ color: FF.gold }}>{naira(total)}</span>
              </div>
              <p className="text-xs text-[#0F4D2A]/70">You pay by bank transfer after registering. Your ticket becomes valid once the school confirms the payment.</p>
            </div>
          )}
          {problem && (
            <div role="alert" className="rounded-2xl border-2 p-4 text-sm font-semibold" style={{ borderColor: FF.red, background: "#fdecea", color: "#8a1c13" }} data-testid="text-ff-problem">
              {problem.text}
              {problem.notFound && <button type="button" className="mt-2 block rounded-xl px-4 py-2 text-sm font-bold text-white" style={{ background: FF.emerald }} onClick={() => { setKind("guest"); setProblem(null); }} data-testid="button-ff-as-guest">Register as a Guest instead</button>}
            </div>
          )}
          <button type="submit" disabled={register.isPending} className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-lg font-extrabold text-white shadow-lg transition hover:-translate-y-0.5 disabled:opacity-60" style={{ background: FF.red, boxShadow: "0 6px 0 #a3261c" }} data-testid="button-ff-submit">
            {register.isPending ? <Loader2 className="animate-spin" size={20} /> : <Ticket size={20} />} {kind === "guest" ? `Book ${f.partySize} ${f.partySize === 1 ? "ticket" : "tickets"} · ${naira(total)}` : kind === "parent" ? (kids.length > 1 ? `Get our free family ticket (${kids.length} children)` : "Get our free family ticket") : "Get my free ticket"}
          </button>
        </div>
      )}
    </form>
  );
}

function FindTicket() {
  const find = useFindFunfairTickets();
  const [email, setEmail] = useState(""), [phone, setPhone] = useState("");
  const [found, setFound] = useState<FunfairTicket[] | null>(null);
  const [err, setErr] = useState("");
  return (
    <section aria-labelledby="find-title" className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#0F4D2A]/10 sm:p-6" id="find">
      <h2 id="find-title" className="flex items-center gap-2 text-xl font-extrabold" style={{ color: FF.dark }}><Search size={20} aria-hidden /> Find my ticket</h2>
      <p className="mt-1 text-sm text-[#0F4D2A]/70">Enter the email and phone number you registered with. Both must match.</p>
      <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); setErr(""); find.mutate({ data: { email, phone } }, { onSuccess: setFound, onError: (x) => setErr(errorText(x)) }); }}>
        <input className={field} type="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="input-find-email" />
        <input className={field} type="tel" placeholder="Phone number" aria-label="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="input-find-phone" />
        <button type="submit" disabled={find.isPending} className="rounded-xl px-5 py-3 font-bold text-white" style={{ background: FF.emerald }} data-testid="button-find-ticket">{find.isPending ? "Searching..." : "Find"}</button>
      </form>
      {err && <p role="alert" className="mt-3 text-sm font-semibold" style={{ color: FF.red }}>{err}</p>}
      {found && (found.length === 0
        ? <p className="mt-3 text-sm" data-testid="text-find-none">No ticket matches that email and phone number together.</p>
        : <ul className="mt-3 space-y-2" data-testid="list-found-tickets">{found.map((t) => (
            <li key={t.ticketCode}><a href={asset(ticketPath(t))} className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[#0F4D2A]/10 p-3 hover:border-[#1B7A3E]">
              <span><span className="block font-mono font-extrabold" style={{ color: FF.dark }}>{t.ticketCode}</span><span className="text-sm text-[#0F4D2A]/70">{t.fullName} · {TYPE_LABEL[t.attendeeType]} · {STATUS[t.paymentStatus]?.label}</span></span><ArrowRight size={18} style={{ color: FF.emerald }} /></a></li>
          ))}</ul>)}
    </section>
  );
}

export default function FunFair() {
  usePageTitle("Fun Fair & Carol Party Tickets | New World Emerald Private School");
  const ev = useGetFunfairEvent({ query: { queryKey: getGetFunfairEventQueryKey(), staleTime: 60_000 } });
  const desktop = bannerSrc(ev.data?.bannerDesktop, BANNER.desktop);
  const mobile = bannerSrc(ev.data?.bannerMobile, BANNER.mobile);
  return (
    <div className="min-h-screen" style={{ background: FF.cream }}>
      <Navbar solid />
      <main className="pt-20 lg:pt-24">
        <a href="#register" className="block" aria-label="Christmas Carol and Parent Appreciation tickets now open: register and get your ticket" data-testid="link-funfair-banner">
          <picture>
            <source media="(max-width: 767px)" srcSet={mobile} width={1080} height={1350} />
            <img src={desktop} width={1920} height={720} alt="New World Emerald Fun Fair & Carol Party, Saturday 5th December, 9:00 AM, FOI Kubwa, Abuja. A Magical Christmas. Christmas Carol and Parent Appreciation tickets now open." className="h-auto w-full" fetchPriority="high" />
          </picture>
        </a>

        <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:py-12">
          <section aria-labelledby="ff-details" className="rounded-3xl p-5 text-white shadow-xl sm:p-8" style={{ background: FF.dark }}>
            <p className="text-xs font-bold tracking-[0.24em]" style={{ color: FF.gold }}>THEME: {FUNFAIR.theme.toUpperCase()}</p>
            <h1 id="ff-details" className="mt-2 text-3xl font-black leading-tight sm:text-4xl" style={{ color: FF.gold }}>Fun Fair &amp; Carol Party Tickets Now Open</h1>
            <p className="mt-2 text-white/85">{FUNFAIR.themeLine}. A day of food, games, rides and Christmas magic for the whole Emerald family.</p>
            <div className="mt-5"><EventFacts dark /></div>
            <p className="mt-3 text-sm text-white/75">{FUNFAIR.venue}</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_2fr]">
              <div className="rounded-2xl p-4" style={{ background: FF.emerald }}>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/80">Students &amp; parents</p>
                <p className="text-3xl font-black" style={{ color: FF.gold }}>FREE</p>
                <p className="text-sm text-white/80">Bring your child's admission number.</p>
              </div>
              <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/15">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/80">Guests: per person</p>
                <ul className="mt-2 grid gap-2 sm:grid-cols-3" data-testid="list-ff-packages">
                  {(ev.data?.packages ?? []).map((p) => (
                    <li key={p.id} className="rounded-xl bg-white px-3 py-2 text-[#0F4D2A]"><span className="block text-sm font-bold">{p.name}</span><span className="text-xl font-black" style={{ color: FF.red }}>{naira(p.priceKobo)}</span></li>
                  ))}
                </ul>
              </div>
            </div>
            <a href="#register" className="mt-6 inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-lg font-extrabold text-white" style={{ background: FF.red, boxShadow: "0 5px 0 #a3261c" }} data-testid="link-ff-register">Register &amp; Get Your Ticket <ArrowRight size={20} /></a>
          </section>

          <section id="register" aria-labelledby="ff-register" className="scroll-mt-28">
            <h2 id="ff-register" className="mb-4 flex items-center gap-2 text-2xl font-black" style={{ color: FF.dark }}><Ticket aria-hidden /> Register</h2>
            <RegistrationForm />
          </section>

          <FindTicket />

          <p className="flex flex-wrap items-center justify-center gap-2 text-center text-sm" style={{ color: FF.dark }}><Phone size={15} aria-hidden /> Questions? Call {FUNFAIR.contacts.map((c, i) => <a key={c} href={`tel:${c}`} className="font-bold underline">{c}{i < FUNFAIR.contacts.length - 1 ? "" : ""}</a>).reduce<React.ReactNode[]>((a, x, i) => (i ? [...a, " or ", x] : [x]), [])}</p>
        </div>
      </main>
      <Footer />
    </div>
  );
}

