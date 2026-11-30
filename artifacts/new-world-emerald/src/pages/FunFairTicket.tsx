import { useState } from "react";
import { useParams } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { getGetFunfairTicketQueryKey, useGetFunfairEvent, getGetFunfairEventQueryKey, useGetFunfairTicket, useReportFunfairPayment } from "@workspace/api-client-react";
import { ArrowLeft, CheckCircle2, Download, Loader2, Printer, Send } from "lucide-react";
import { Navbar, Footer } from "@/components/Layout";
import { BankAccountsPanel, ProofPicker, uploadProof } from "@/components/PaymentProof";
import { usePageTitle } from "@/lib/pageTitle";
import { errorMessage } from "@/portal/lib";
import { asset } from "@/lib/asset";
import { FF, FUNFAIR, TicketCard, naira, qrUrl } from "@/components/funfair/shared";

const errorText = (e: unknown) => errorMessage(e);

/** A guest's transfer: the bank details, then the receipt and/or reference for the office to confirm. */
function PayPanel({ code, viewKey, amountKobo, hasProof, reference }: { code: string; viewKey: string; amountKobo: number; hasProof: boolean; reference: string | null }) {
  const ev = useGetFunfairEvent({ query: { queryKey: getGetFunfairEventQueryKey() } });
  const report = useReportFunfairPayment();
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [ref, setRef] = useState(reference ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const account = ev.data?.accountNumber ? [{ label: "Fun Fair & Carol Party tickets", bankName: ev.data.bankName, accountName: ev.data.accountName, accountNumber: ev.data.accountNumber }] : [];
  const send = async () => {
    setErr("");
    if (!file && !ref.trim()) { setErr("Add a screenshot of the transfer or the transfer reference."); return; }
    setBusy(true);
    try {
      const proofId = file ? await uploadProof(file) : undefined;
      const t = await report.mutateAsync({ code, key: viewKey, data: { ...(proofId ? { proofId } : {}), ...(ref.trim() ? { transferReference: ref.trim() } : {}) } });
      qc.setQueryData(getGetFunfairTicketQueryKey(code, viewKey), t);
      setDone(true); setFile(null);
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <section className="mx-auto max-w-md rounded-3xl bg-white p-5 shadow-sm ring-1 ring-[#0F4D2A]/10 print:hidden" aria-labelledby="pay-title" data-testid="panel-ff-pay">
      <h2 id="pay-title" className="text-xl font-black" style={{ color: FF.dark }}>Pay {naira(amountKobo)} by bank transfer</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-[#0F4D2A]/80">
        <li>Transfer <b>{naira(amountKobo)}</b> to the school account below.</li>
        <li>Use <b className="font-mono">{code}</b> as the narration or description.</li>
        <li>Send the screenshot or reference here. Your ticket becomes valid once the school confirms it.</li>
      </ol>
      <div className="mt-4">{account.length ? <BankAccountsPanel accounts={account} /> : <p className="rounded-xl p-3 text-sm" style={{ background: FF.cream }}>Call {FUNFAIR.contacts.join(" or ")} for the school's account details.</p>}</div>
      {ev.data?.paymentNote && <p className="mb-3 text-sm text-[#0F4D2A]/80">{ev.data.paymentNote}</p>}
      {(hasProof || done) && <p className="mb-3 flex items-center gap-2 rounded-xl p-3 text-sm font-semibold" style={{ background: "#e7f5ec", color: FF.dark }} data-testid="text-ff-proof-received"><CheckCircle2 size={16} aria-hidden /> Payment details received. The school will confirm soon and email your ticket.</p>}
      <ProofPicker file={file} onFile={setFile} testId="input-ff-proof" />
      <label className="mt-3 block text-sm font-bold" style={{ color: FF.dark }} htmlFor="ff-ref">Transfer reference (optional)</label>
      <input id="ff-ref" className="mt-1 w-full rounded-xl border-2 border-[#0F4D2A]/15 px-4 py-3" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="From your bank app" data-testid="input-ff-reference" />
      {err && <p role="alert" className="mt-2 text-sm font-semibold" style={{ color: FF.red }}>{err}</p>}
      <button type="button" onClick={() => void send()} disabled={busy} className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-extrabold text-white disabled:opacity-60" style={{ background: FF.emerald }} data-testid="button-ff-send-payment">
        {busy ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />} Send payment details
      </button>
    </section>
  );
}

export default function FunFairTicket() {
  usePageTitle("Your Fun Fair & Carol Party Ticket | New World Emerald");
  const params = useParams<{ code: string; key: string }>();
  const code = decodeURIComponent(params.code ?? ""), viewKey = decodeURIComponent(params.key ?? "");
  const q = useGetFunfairTicket(code, viewKey, { query: { queryKey: getGetFunfairTicketQueryKey(code, viewKey), refetchInterval: (query) => (query.state.data?.paymentStatus === "pending" ? 30_000 : false), retry: 1 } });
  const t = q.data;
  return (
    <div className="min-h-screen" style={{ background: FF.cream }}>
      <div className="print:hidden"><Navbar solid /></div>
      <main className="mx-auto max-w-3xl space-y-6 px-4 pb-12 pt-28 print:p-0">
        <a href={asset("/funfair")} className="inline-flex items-center gap-1.5 text-sm font-bold print:hidden" style={{ color: FF.emerald }}><ArrowLeft size={16} /> Fun Fair &amp; Carol Party</a>
        {q.isLoading ? <div className="grid h-64 place-items-center"><Loader2 className="animate-spin" style={{ color: FF.emerald }} /></div>
          : !t ? <p className="rounded-3xl bg-white p-6 text-center" data-testid="text-ticket-missing">This ticket link is not valid. Use "Find my ticket" on the <a className="font-bold underline" href={asset("/funfair#find")}>Fun Fair page</a> with your email and phone number.</p>
            : (
              <>
                <TicketCard t={t} />
                <div className="flex flex-wrap justify-center gap-2 print:hidden">
                  <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl px-5 py-3 font-bold text-white" style={{ background: FF.dark }} data-testid="button-ff-print"><Printer size={18} /> Print / Save as PDF</button>
                  <a href={qrUrl(t)} download={`${t.ticketCode}.png`} className="inline-flex items-center gap-2 rounded-xl border-2 px-5 py-3 font-bold" style={{ borderColor: FF.dark, color: FF.dark }}><Download size={18} /> Save QR code</a>
                </div>
                {t.amountKobo > 0 && (t.paymentStatus === "pending" || t.paymentStatus === "failed") && (
                  <PayPanel code={t.ticketCode} viewKey={t.viewKey} amountKobo={t.amountKobo} hasProof={t.hasProof || !!t.transferReference} reference={t.transferReference ?? null} />
                )}
                <p className="text-center text-xs text-[#0F4D2A]/70 print:hidden">Keep this page or the email we sent you. Show the QR code at the gate. Questions: {FUNFAIR.contacts.join(" or ")}.</p>
              </>
            )}
      </main>
      <div className="print:hidden"><Footer /></div>
    </div>
  );
}
