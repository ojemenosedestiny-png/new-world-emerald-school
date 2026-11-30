import { Router, type Request } from "express";
import QRCode from "qrcode";
import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import {
  db, feePaymentReportsTable, funfairPackages, funfairRegistrations, funfairSettings, paymentAccounts, portalClasses, portalImages, portalStudents,
  schoolTransactions, storeOrdersTable, type FunfairChild, type FunfairRegistrationRecord, type FunfairSettingsRecord,
} from "@workspace/db";
import {
  AddFunfairWalkinBody, CheckFunfairPupilBody, CheckinFunfairBody, FindFunfairTicketsBody, GetFunfairGateTicketParams, GetFunfairTicketParams, ManageFunfairBody,
  RegisterFunfairBody, ReportFunfairPaymentBody,
} from "@workspace/api-zod";
import { check, portalActor, staffOnly, type PortalActor } from "../lib/portal-auth";
import { publicRateLimit } from "../lib/public-rate-limit";
import { siteBaseUrl } from "../lib/accounts";
import { sendEmail } from "../lib/email";
import { DEFAULT_PACKAGES, emailKey, newTicketCode, newViewKey, normalTicketCode, phoneKey, priceGuests, ticketEmail, validEmail } from "../lib/funfair";

/**
 * The Fun Fair: public registration and tickets, the gate (any staff member), and the office's workspace.
 * Students and parents are checked against school records and enter free. Guests pay by bank transfer; a ticket is
 * valid at the gate only once the office confirms the payment (or staff took cash or a transfer at reception).
 */
export const portalFunfairRouter = Router();

async function settings(): Promise<FunfairSettingsRecord> {
  await db.insert(funfairSettings).values({ id: "funfair" }).onConflictDoNothing();
  const [row] = await db.select().from(funfairSettings).where(eq(funfairSettings.id, "funfair"));
  return row;
}
async function packages() {
  const rows = await db.select().from(funfairPackages).orderBy(asc(funfairPackages.sortOrder), asc(funfairPackages.id));
  if (rows.length) return rows;
  await db.insert(funfairPackages).values(DEFAULT_PACKAGES);
  return db.select().from(funfairPackages).orderBy(asc(funfairPackages.sortOrder), asc(funfairPackages.id));
}
/** The account guests pay into: the Fun Fair's own, or else the school fees account. */
async function bank(s: FunfairSettingsRecord) {
  if (s.accountNumber) return { bankName: s.bankName, accountName: s.accountName, accountNumber: s.accountNumber, paymentNote: s.paymentNote };
  const [fees] = await db.select().from(paymentAccounts).where(and(eq(paymentAccounts.purpose, "school_fees"), eq(paymentAccounts.active, true))).orderBy(desc(paymentAccounts.updatedAt)).limit(1);
  return { bankName: fees?.bankName ?? "", accountName: fees?.accountName ?? "", accountNumber: fees?.accountNumber ?? "", paymentNote: s.paymentNote };
}
const openNow = (s: FunfairSettingsRecord) => s.registrationOpen && Date.now() < s.closesAt.getTime();

async function eventView() {
  const s = await settings();
  const pk = await packages();
  const open = openNow(s);
  return {
    open, closesAt: s.closesAt.toISOString(), ...(open ? {} : { closedMessage: s.registrationOpen ? "Online registration has closed. Tickets are still sold at the gate on the day." : "Online registration is closed for now. Please call the school." }),
    packages: pk.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, description: p.description, priceKobo: p.priceKobo, active: p.active })),
    ...(await bank(s)), bannerDesktop: s.bannerDesktop, bannerMobile: s.bannerMobile,
  };
}

const ticketView = (r: FunfairRegistrationRecord) => ({
  ticketCode: r.ticketCode, viewKey: r.viewKey, attendeeType: r.attendeeType as "parent" | "student" | "guest", fullName: r.fullName, email: r.email, phone: r.phone,
  admissionNumber: r.admissionNumber, childName: r.childName, className: r.className, partySize: r.partySize,
  children: (r.children?.length ? r.children : r.attendeeType === "parent" && r.childName ? [{ name: r.childName, admissionNumber: r.admissionNumber, className: r.className }] : [])
    .map((c) => ({ name: c.name, admissionNumber: c.admissionNumber, className: c.className })),
  packages: r.packages.map((l) => ({ name: l.name, priceKobo: l.priceKobo, quantity: l.quantity })), amountKobo: r.amountKobo,
  paymentMethod: r.paymentMethod as "free" | "transfer" | "cash", paymentStatus: r.paymentStatus as "free" | "pending" | "paid" | "failed",
  transferReference: r.transferReference ?? null, hasProof: !!r.proofImageId, checkedInCount: r.checkedInCount, source: r.source as "online" | "walk_in", createdAt: r.createdAt.toISOString(),
});
const staffView = (r: FunfairRegistrationRecord) => ({
  ...ticketView(r), id: r.id, checkedInAt: r.checkedInAt?.toISOString() ?? null, checkedInBy: r.checkedInBy ?? null, checkinLog: r.checkinLog,
  createdBy: r.createdBy, confirmedBy: r.confirmedBy ?? null, proofImageId: r.proofImageId ?? null,
});

/** A pupil on the school's records, by admission number (any capitals or spaces). */
async function pupil(admission: string) {
  const id = admission.trim().toUpperCase().replace(/\s+/g, "");
  if (!id) return null;
  const [row] = await db.select({ id: portalStudents.id, name: portalStudents.name, studentId: portalStudents.studentId, className: portalClasses.name })
    .from(portalStudents).leftJoin(portalClasses, eq(portalClasses.id, portalStudents.classId))
    .where(and(sql`upper(replace(${portalStudents.studentId}, ' ', '')) = ${id}`, eq(portalStudents.active, true)));
  return row ?? null;
}
/** "Ada O.": enough for a parent to recognise their child, without showing a full name to anyone who types an ID. */
export const shortName = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0] ?? "";
};
type Db = Pick<typeof db, "select" | "transaction" | "execute">;
/** The ticket a pupil is already on: their own student ticket, or a parent's family ticket. */
async function ticketFor(exec: Db, pupilId: number) {
  const [row] = await exec.select().from(funfairRegistrations)
    .where(or(eq(funfairRegistrations.studentPortalId, pupilId), sql`${funfairRegistrations.children} @> ${JSON.stringify([{ studentPortalId: pupilId }])}::jsonb`))
    .orderBy(asc(funfairRegistrations.id)).limit(1);
  return row;
}
/** Holds each pupil until the transaction ends, so two registrations for the same pupil at once cannot both succeed. */
async function lockPupils(exec: Db, ids: number[]) {
  for (const id of [...new Set(ids)].sort((a, b) => a - b)) await exec.execute(sql`select pg_advisory_xact_lock(7311, ${id})`);
}
const notFound = (admission: string) => `We could not find a pupil with admission number "${admission.trim()}". Check it on the school ID card or report card, or register as a Guest instead.`;

async function insertTicket(values: Omit<typeof funfairRegistrations.$inferInsert, "ticketCode" | "viewKey">, exec: Db = db) {
  for (let i = 0; i < 6; i++) {
    try {
      // Its own savepoint, so a clashing code can be retried inside a caller's transaction.
      return await exec.transaction(async (sp) => (await sp.insert(funfairRegistrations).values({ ...values, ticketCode: newTicketCode(), viewKey: newViewKey() }).returning())[0]);
    } catch (error) {
      if ((error as { code?: string }).code !== "23505" || i === 5) throw error;
    }
  }
  throw new Error("Could not create a ticket code.");
}

/** Sends the ticket (or the booking with payment details) to the registrant. Never blocks the response. */
async function emailTicket(req: Request, r: FunfairRegistrationRecord) {
  if (!r.email) return;
  const base = siteBaseUrl();
  if (!base) return;
  try {
    const b = await bank(await settings());
    const sent = await sendEmail({ to: r.email, ...ticketEmail(r, base, b) });
    if (sent.sent) await db.update(funfairRegistrations).set({ emailSentAt: new Date() }).where(eq(funfairRegistrations.id, r.id));
  } catch (error) { req.log?.warn({ err: error }, "Fun Fair ticket email failed"); }
}

// ---------- Public
portalFunfairRouter.get("/funfair/event", async (_req, res) => { res.json(await eventView()); });

portalFunfairRouter.post("/funfair/pupil", publicRateLimit("funfair-pupil", 120, "Too many checks from this connection. Please wait an hour or call the school."), async (req, res) => {
  const input = CheckFunfairPupilBody.parse(req.body);
  const kid = await pupil(input.admissionNumber);
  if (!kid) { res.json({ found: false, registered: false }); return; }
  res.json({ found: true, registered: !!(await ticketFor(db, kid.id)), shortName: shortName(kid.name), className: kid.className ?? "" });
});

const alreadyTicketed = (kids: { name: string; studentId: string }[]) => kids.length === 1
  ? `${shortName(kids[0].name)} (${kids[0].studentId}) is already registered for the Fun Fair. Each pupil can be on one ticket only. Use "Find my ticket" with the email and phone used to register.`
  : `These pupils are already registered for the Fun Fair: ${kids.map((k) => `${shortName(k.name)} (${k.studentId})`).join(", ")}. Each pupil can be on one ticket only. Remove them, or use "Find my ticket" with the email and phone used to register.`;

portalFunfairRouter.post("/funfair/register", publicRateLimit("funfair-register", 30, "Too many registrations from this connection. Please wait an hour or call the school."), async (req, res) => {
  const s = await settings();
  check(openNow(s), "Online registration is closed. Tickets are still sold at the gate on the day.", 409);
  const input = RegisterFunfairBody.parse(req.body);
  const fullName = input.fullName.trim().replace(/\s+/g, " ");
  const email = emailKey(input.email);
  check(fullName.length >= 2, "Enter the full name.");
  check(validEmail(email), "Enter a valid email address. Your ticket is sent there.");
  check(phoneKey(input.phone).length === 10, "Enter a valid phone number.");
  let values: Omit<typeof funfairRegistrations.$inferInsert, "ticketCode" | "viewKey">;
  const base = { fullName, email, phone: input.phone.trim(), source: "online", createdBy: "online" };
  if (input.attendeeType === "student") {
    const kid = await pupil(input.admissionNumber ?? "");
    check(kid, notFound(input.admissionNumber ?? ""), 404);
    const out = await db.transaction(async (tx) => {
      await lockPupils(tx, [kid.id]);
      const had = await ticketFor(tx, kid.id);
      if (had) {
        // The same student registering again with the same contact details (a second tap) gets their ticket back.
        check(had.attendeeType === "student" && emailKey(had.email) === email && phoneKey(had.phone) === phoneKey(input.phone), alreadyTicketed([kid]), 409);
        return { row: had, fresh: false };
      }
      return { row: await insertTicket({ ...base, attendeeType: "student", fullName: kid.name, admissionNumber: kid.studentId, className: kid.className ?? input.className?.trim() ?? "", studentPortalId: kid.id, partySize: 1, paymentMethod: "free", paymentStatus: "free" }, tx), fresh: true };
    });
    if (out.fresh) void emailTicket(req, out.row);
    res.json(ticketView(out.row)); return;
  }
  if (input.attendeeType === "parent") {
    const typed = (input.admissionNumbers?.length ? input.admissionNumbers : [input.admissionNumber ?? ""]).map((a) => a.trim()).filter(Boolean);
    check(typed.length, "Enter your child's admission number.");
    check(typed.length <= 10, "Register up to 10 children on one family ticket.");
    const kids: NonNullable<Awaited<ReturnType<typeof pupil>>>[] = [];
    for (const a of typed) {
      const kid = await pupil(a);
      check(kid, notFound(a), 404);
      if (!kids.some((k) => k.id === kid.id)) kids.push(kid);
    }
    check(input.partySize >= kids.length && input.partySize <= 15, `A family ticket admits ${kids.length} to 15 people: count your ${kids.length === 1 ? "child" : `${kids.length} children`} and every adult coming.`);
    const children: FunfairChild[] = kids.map((k) => ({ studentPortalId: k.id, name: k.name, admissionNumber: k.studentId, className: k.className ?? "" }));
    const out = await db.transaction(async (tx) => {
      await lockPupils(tx, kids.map((k) => k.id));
      const held = new Map<number, FunfairRegistrationRecord>();
      for (const k of kids) { const t = await ticketFor(tx, k.id); if (t) held.set(k.id, t); }
      if (held.size) {
        // A second tap of the same form (same children, same phone) gets the ticket back.
        const [first] = held.values();
        const same = held.size === kids.length && [...held.values()].every((t) => t.id === first.id) && first.attendeeType === "parent"
          && phoneKey(first.phone) === phoneKey(input.phone) && (first.children.length || 1) === kids.length;
        check(same, alreadyTicketed(kids.filter((k) => held.has(k.id))), 409);
        return { row: first, fresh: false };
      }
      return { row: await insertTicket({ ...base, attendeeType: "parent", childName: kids.map((k) => k.name).join(", "), admissionNumber: kids.map((k) => k.studentId).join(", "),
        className: [...new Set(kids.map((k) => k.className ?? "").filter(Boolean))].join(", "), studentPortalId: kids[0].id, children, partySize: input.partySize, paymentMethod: "free", paymentStatus: "free" }, tx), fresh: true };
    });
    if (out.fresh) void emailTicket(req, out.row);
    res.json(ticketView(out.row)); return;
  }
  {
    const priced = priceGuests(input.packages ?? [], await packages(), input.partySize);
    check(!("error" in priced), "error" in priced ? priced.error : "");
    values = { ...base, attendeeType: "guest", partySize: input.partySize, packages: priced.lines, amountKobo: priced.total, paymentMethod: priced.total ? "transfer" : "free", paymentStatus: priced.total ? "pending" : "free" };
  }
  const row = await insertTicket(values);
  void emailTicket(req, row);
  res.json(ticketView(row));
});

portalFunfairRouter.post("/funfair/find", publicRateLimit("funfair-find", 30, "Too many searches from this connection. Please wait an hour or call the school."), async (req, res) => {
  const input = FindFunfairTicketsBody.parse(req.body);
  const email = emailKey(input.email), phone = phoneKey(input.phone);
  check(validEmail(email) && phone.length === 10, "Enter the email and phone number you registered with.");
  const rows = await db.select().from(funfairRegistrations)
    .where(and(eq(funfairRegistrations.email, email), sql`right(regexp_replace(${funfairRegistrations.phone}, '\\D', '', 'g'), 10) = ${phone}`))
    .orderBy(desc(funfairRegistrations.createdAt)).limit(10);
  res.json(rows.map(ticketView));
});

async function byKey(code: string, key: string) {
  const ticketCode = normalTicketCode(code);
  const [row] = ticketCode ? await db.select().from(funfairRegistrations).where(eq(funfairRegistrations.ticketCode, ticketCode)) : [];
  check(row && row.viewKey === key, "Ticket not found.", 404);
  return row;
}
portalFunfairRouter.get("/funfair/tickets/:code/:key", async (req, res) => {
  const { code, key } = GetFunfairTicketParams.parse(req.params);
  res.json(ticketView(await byKey(code, key)));
});
portalFunfairRouter.get("/funfair/tickets/:code/:key/qr.png", async (req, res) => {
  const row = await byKey(String(req.params.code), String(req.params.key));
  const png = await QRCode.toBuffer(row.ticketCode, { type: "png", width: 360, margin: 1, errorCorrectionLevel: "M", color: { dark: "#0F4D2A", light: "#FFFFFF" } });
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.send(png);
});

/** A payment screenshot that exists and is not already attached to anything else. */
async function freeProof(id: string) {
  check(/^[0-9a-f-]{36}$/.test(id), "The payment screenshot could not be found. Please upload it again.");
  const [image] = await db.select({ id: portalImages.id }).from(portalImages).where(and(eq(portalImages.id, id), eq(portalImages.purpose, "payment")));
  check(image, "The payment screenshot could not be found. Please upload it again.");
  const used = await Promise.all([
    db.select({ id: storeOrdersTable.id }).from(storeOrdersTable).where(eq(storeOrdersTable.proofImageId, id)),
    db.select({ id: feePaymentReportsTable.id }).from(feePaymentReportsTable).where(eq(feePaymentReportsTable.proofImageId, id)),
    db.select({ id: schoolTransactions.id }).from(schoolTransactions).where(eq(schoolTransactions.receiptImageId, id)),
    db.select({ id: funfairRegistrations.id }).from(funfairRegistrations).where(eq(funfairRegistrations.proofImageId, id)),
  ]);
  check(used.every((r) => !r.length), "That screenshot is already attached to another payment. Please upload it again.");
}
portalFunfairRouter.post("/funfair/tickets/:code/:key/payment", async (req, res) => {
  const { code, key } = GetFunfairTicketParams.parse(req.params);
  const row = await byKey(code, key);
  const input = ReportFunfairPaymentBody.parse(req.body);
  check(row.amountKobo > 0 && row.paymentStatus !== "paid" && row.paymentStatus !== "free", "This ticket does not need a payment.", 409);
  const proof = input.proofId?.trim() || null, ref = input.transferReference?.trim() || null;
  check(proof || ref, "Upload the transfer receipt or enter the transfer reference.");
  if (proof && proof !== row.proofImageId) await freeProof(proof);
  const [updated] = await db.update(funfairRegistrations).set({ ...(proof ? { proofImageId: proof } : {}), ...(ref ? { transferReference: ref } : {}), paymentStatus: "pending" })
    .where(eq(funfairRegistrations.id, row.id)).returning();
  res.json(ticketView(updated));
});

// ---------- Gate: any staff member
const staffLabel = (req: Request, actor: PortalActor) => req.identity?.email || actor.name || "Staff";
portalFunfairRouter.get("/funfair/gate/tickets/:code", async (req, res) => {
  staffOnly(await portalActor(req));
  const { code } = GetFunfairGateTicketParams.parse(req.params);
  const ticketCode = normalTicketCode(code);
  check(ticketCode, "That is not a Fun Fair ticket code. Codes look like NWE-FF-4K7Q2.", 404);
  const [row] = await db.select().from(funfairRegistrations).where(eq(funfairRegistrations.ticketCode, ticketCode));
  check(row, `No ticket ${ticketCode}. Check the code, or register them as a walk-in.`, 404);
  res.json(staffView(row));
});

portalFunfairRouter.post("/funfair/gate/checkin", async (req, res) => {
  const actor = await portalActor(req);
  staffOnly(actor);
  const input = CheckinFunfairBody.parse(req.body);
  const ticketCode = normalTicketCode(input.ticketCode);
  check(ticketCode, "That is not a Fun Fair ticket code.", 404);
  const by = staffLabel(req, actor);
  const row = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(funfairRegistrations).where(eq(funfairRegistrations.ticketCode, ticketCode)).for("update");
    check(r, `No ticket ${ticketCode}.`, 404);
    check(r.paymentStatus === "free" || r.paymentStatus === "paid", r.paymentStatus === "pending" ? "Not paid yet: the office has not confirmed this transfer. Send them to reception." : "Payment was not confirmed for this ticket. Send them to reception.", 409);
    const left = r.partySize - r.checkedInCount;
    check(left > 0, `Already used: all ${r.partySize} ${r.partySize === 1 ? "person has" : "people have"} been admitted.`, 409);
    check(input.count <= left, `Only ${left} more ${left === 1 ? "person" : "people"} can be admitted on this ticket.`, 409);
    const now = new Date();
    const [u] = await tx.update(funfairRegistrations).set({
      checkedInCount: r.checkedInCount + input.count, checkedInAt: now, checkedInBy: by,
      checkinLog: [...r.checkinLog, { count: input.count, by, at: now.toISOString() }],
    }).where(eq(funfairRegistrations.id, r.id)).returning();
    return u;
  });
  res.json(staffView(row));
});

portalFunfairRouter.post("/funfair/gate/walkin", async (req, res) => {
  const actor = await portalActor(req);
  staffOnly(actor);
  const input = AddFunfairWalkinBody.parse(req.body);
  const by = staffLabel(req, actor);
  const fullName = input.fullName.trim().replace(/\s+/g, " ");
  const email = input.email?.trim() ? emailKey(input.email) : "";
  check(!email || validEmail(email), "Check the email address, or leave it empty.");
  const base = { fullName, email, phone: input.phone?.trim() ?? "", source: "walk_in", createdBy: by };
  let values: Omit<typeof funfairRegistrations.$inferInsert, "ticketCode" | "viewKey">;
  if (input.attendeeType === "guest") {
    const priced = priceGuests(input.packages ?? [], await packages(), input.partySize);
    check(!("error" in priced), "error" in priced ? priced.error : "");
    check(!priced.total || input.paymentMethod === "cash" || input.paymentMethod === "transfer", "Choose cash or transfer for a paying guest.");
    const now = new Date();
    values = { ...base, attendeeType: "guest", partySize: input.partySize, packages: priced.lines, amountKobo: priced.total,
      paymentMethod: priced.total ? input.paymentMethod : "free", paymentStatus: priced.total ? "paid" : "free",
      transferReference: input.transferReference?.trim() || null, ...(priced.total ? { confirmedBy: by, confirmedAt: now } : {}) };
  } else {
    const kid = await pupil(input.admissionNumber ?? "");
    check(kid, notFound(input.admissionNumber ?? ""), 404);
    const had = await ticketFor(db, kid.id);
    check(!had, had ? `${kid.name} is already registered on ticket ${had.ticketCode}. Search or scan that ticket instead.` : "", 409);
    values = { ...base, attendeeType: input.attendeeType, ...(input.attendeeType === "parent" ? { children: [{ studentPortalId: kid.id, name: kid.name, admissionNumber: kid.studentId, className: kid.className ?? "" }] } : {}), ...(input.attendeeType === "student" ? { fullName: kid.name, partySize: 1 } : { childName: kid.name, partySize: Math.min(10, input.partySize) }),
      admissionNumber: kid.studentId, className: kid.className ?? "", studentPortalId: kid.id, paymentMethod: "free", paymentStatus: "free" };
  }
  const row = await insertTicket(values);
  void emailTicket(req, row);
  res.json(staffView(row));
});

// ---------- The office
async function officeOnly(req: Request) {
  const actor = await portalActor(req);
  staffOnly(actor);
  check(actor.role === "admin", "Only the school office manages the Fun Fair.", 403);
  return actor;
}
portalFunfairRouter.get("/funfair/admin", async (req, res) => {
  await officeOnly(req);
  const [event, pk, rows] = await Promise.all([eventView(), packages(), db.select().from(funfairRegistrations).orderBy(desc(funfairRegistrations.createdAt))]);
  res.json({ event, packages: pk.map((p) => ({ id: p.id, name: p.name, description: p.description, priceKobo: p.priceKobo, active: p.active })), registrations: rows.map(staffView) });
});

portalFunfairRouter.post("/funfair/admin", async (req, res) => {
  const actor = await officeOnly(req);
  const body = ManageFunfairBody.parse(req.body);
  const by = staffLabel(req, actor);
  switch (body.action) {
    case "saveSettings": {
      const s = body.settings;
      check(s, "Settings required.");
      const closesAt = s.closesAt ? new Date(s.closesAt) : undefined;
      check(!closesAt || Number.isFinite(closesAt.getTime()), "Choose a valid closing time.");
      const banner = (v: string | undefined) => v === undefined ? undefined : (v.trim() || undefined);
      for (const v of [s.bannerDesktop, s.bannerMobile]) check(!v?.trim() || /^(\/|https:\/\/)/.test(v.trim()), "A banner must be a picture address starting with / or https://.");
      await settings();
      await db.update(funfairSettings).set({
        ...(s.registrationOpen !== undefined ? { registrationOpen: s.registrationOpen } : {}), ...(closesAt ? { closesAt } : {}),
        ...(s.bankName !== undefined ? { bankName: s.bankName.trim() } : {}), ...(s.accountName !== undefined ? { accountName: s.accountName.trim() } : {}),
        ...(s.accountNumber !== undefined ? { accountNumber: s.accountNumber.replace(/\s/g, "") } : {}), ...(s.paymentNote !== undefined ? { paymentNote: s.paymentNote.trim() } : {}),
        ...(banner(s.bannerDesktop) ? { bannerDesktop: banner(s.bannerDesktop)! } : {}), ...(banner(s.bannerMobile) ? { bannerMobile: banner(s.bannerMobile)! } : {}),
        updatedAt: new Date(),
      }).where(eq(funfairSettings.id, "funfair"));
      res.json({ message: "Fun Fair settings saved." });
      return;
    }
    case "savePackage": {
      const p = body.package;
      check(p, "Package required.");
      check(p.name.trim(), "Name the package.");
      const values = { name: p.name.trim(), description: (p.description ?? "").trim(), priceKobo: p.priceKobo, active: p.active };
      if (p.id) {
        const [u] = await db.update(funfairPackages).set(values).where(eq(funfairPackages.id, p.id)).returning({ id: funfairPackages.id });
        check(u, "Package not found.", 404);
      } else await db.insert(funfairPackages).values({ ...values, sortOrder: 100 });
      res.json({ message: `"${values.name}" saved. New bookings use this price; tickets already issued keep theirs.` });
      return;
    }
    case "confirmPayment":
    case "rejectPayment":
    case "resendEmail": {
      check(body.registrationId, "Choose a registration.");
      const [r] = await db.select().from(funfairRegistrations).where(eq(funfairRegistrations.id, body.registrationId));
      check(r, "Registration not found.", 404);
      if (body.action === "resendEmail") {
        check(r.email, "This registration has no email address.");
        await emailTicket(req, r);
        res.json({ message: `Ticket sent again to ${r.email}.` });
        return;
      }
      check(r.amountKobo > 0 && r.paymentMethod !== "free", "This ticket is free.", 409);
      const confirm = body.action === "confirmPayment";
      const [u] = await db.update(funfairRegistrations).set(confirm
        ? { paymentStatus: "paid", confirmedBy: by, confirmedAt: new Date() }
        : { paymentStatus: "failed", confirmedBy: by, confirmedAt: new Date() }).where(eq(funfairRegistrations.id, r.id)).returning();
      // The guest gets their valid ticket (or the news) by email.
      void emailTicket(req, u);
      res.json({ message: confirm ? `Payment confirmed: ${u.ticketCode} is now valid at the gate.` : `${u.ticketCode} marked as not paid.` });
      return;
    }
  }
});
