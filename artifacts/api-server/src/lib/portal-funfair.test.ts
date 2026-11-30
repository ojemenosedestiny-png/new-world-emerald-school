import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import express from "express";
import type { AddressInfo } from "node:net";
import { eq, inArray, like } from "drizzle-orm";
import { db, pool, funfairPackages, funfairRegistrations, funfairSettings, portalClasses, portalStudents, portalTeachers } from "@workspace/db";
import portalRouter from "../routes/portal";
import { setStaffEmailResolverForTest } from "./portal-auth";

// The Fun Fair from end to end: free parent and student tickets, a guest paying by transfer, a rejected payment,
// a walk-in paying cash, partial and duplicate admits at the gate, and who may do what.
test("fun fair: registration, transfer payments, walk-ins and the gate", async () => {
  const marker = `QA-FF-${randomUUID().slice(0, 8)}`.toUpperCase();
  const m = marker.toLowerCase();
  const admin = `office-${m}@example.test`, teacher = `gate-${m}@example.test`;
  const saved = process.env.SCHOOL_ADMIN_EMAILS;
  process.env.SCHOOL_ADMIN_EMAILS = admin;
  setStaffEmailResolverForTest(async (req) => (typeof req.headers["x-test-teacher"] === "string" ? req.headers["x-test-teacher"] : null));
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.log = { error() {}, warn() {}, info() {} } as unknown as typeof req.log;
    if (req.headers["x-test-admin"] === marker) { req.dbUser = { id: `synthetic-${marker}` } as NonNullable<typeof req.dbUser>; req.identity = { email: admin, emailVerified: true, mfa: true }; }
    if (typeof req.headers["x-test-teacher"] === "string") { req.dbUser = { id: `t-${m}` } as NonNullable<typeof req.dbUser>; req.identity = { email: teacher, emailVerified: true, mfa: true }; }
    next();
  });
  app.use("/api/portal", portalRouter);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/portal`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const call = async (path: string, method = "GET", body?: unknown, who: "admin" | "teacher" | null = null): Promise<{ status: number; data: any; type: string }> => {
    const r = await fetch(root + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(who === "admin" ? { "X-Test-Admin": marker } : who === "teacher" ? { "X-Test-Teacher": teacher } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const type = r.headers.get("content-type") ?? "";
    return { status: r.status, data: type.includes("json") ? await r.json() : null, type };
  };
  const classIds: number[] = [];
  const emails = (tag: string) => `${tag}-${m}@example.test`;
  try {
    const [cls] = await db.insert(portalClasses).values({ name: `${marker} JSS 1A` }).returning();
    classIds.push(cls.id);
    const pupils = await db.insert(portalStudents).values([
      ["00126", "Faizallah Hassan"], ["00201", "Amina Bello"], ["00301", "Tobi Okafor"], ["00302", "Zara Okafor"], ["00303", "Musa Okafor"], ["00401", "Grace Eze"], ["00501", "Ife Ade"],
    ].map(([n, name]) => ({ studentId: `${marker}/${n}`, name, classId: cls.id, passwordHash: "x", mustChangePassword: false }))).returning();
    const [kid, amina, tobi, zara, musa, grace, ife] = pupils;
    await db.insert(portalTeachers).values({ email: teacher, name: `${marker} Gate Teacher`, classIds: [] });

    // The office opens registration and sets the account guests pay into.
    assert.equal((await call("/funfair/admin", "GET", undefined, "teacher")).status, 403, "teachers do not run the office side");
    assert.equal((await call("/funfair/admin")).status, 401);
    const open = await call("/funfair/admin", "POST", { action: "saveSettings", settings: { registrationOpen: true, closesAt: new Date(Date.now() + 86_400_000).toISOString(), bankName: "Test Bank", accountName: "New World Emerald", accountNumber: "0123456789" } }, "admin");
    assert.equal(open.status, 200, JSON.stringify(open.data));
    const ev = (await call("/funfair/event")).data;
    assert.deepEqual([ev.open, ev.accountNumber, ev.bankName], [true, "0123456789", "Test Bank"]);
    assert.ok(ev.packages.length >= 3, "the three packages are there by default");
    const full = ev.packages.find((p: { name: string }) => p.name === "Full Emerald Package"), food = ev.packages.find((p: { name: string }) => p.name === "Food Only");

    // A parent: free, the child found by admission number however it is typed.
    const parentBody = { attendeeType: "parent", fullName: "Mrs Hassan", phone: "0906 051 6753", email: emails("parent"), admissionNumber: `${marker.toLowerCase()}/00126 `, childName: "Faiz", partySize: 3 };
    const parent = await call("/funfair/register", "POST", parentBody);
    assert.equal(parent.status, 200, JSON.stringify(parent.data));
    assert.match(parent.data.ticketCode, /^NWE-FF-[A-Z0-9]{5}$/);
    assert.deepEqual([parent.data.paymentStatus, parent.data.childName, parent.data.partySize, parent.data.amountKobo], ["free", "Faizallah Hassan", 3, 0]);
    assert.equal((await call("/funfair/register", "POST", parentBody)).data.ticketCode, parent.data.ticketCode, "registering twice gives the same ticket");
    const unknown = await call("/funfair/register", "POST", { ...parentBody, admissionNumber: "NOPE/1" });
    assert.equal(unknown.status, 404);
    assert.match(unknown.data.error, /register as a Guest/);

    // Each pupil is on one ticket only: Faiz is on his mother's family ticket, so he cannot get his own.
    const faizAgain = await call("/funfair/register", "POST", { attendeeType: "student", fullName: "Faiz", phone: "09060516753", email: emails("student"), admissionNumber: kid.studentId, partySize: 1 });
    assert.equal(faizAgain.status, 409);
    assert.match(faizAgain.data.error, /Faizallah H\. .* already registered/);

    // The form checks an admission number while it is typed: found or not, already registered or not, a short name only.
    const pupilCheck = async (admissionNumber: string) => (await call("/funfair/pupil", "POST", { admissionNumber })).data;
    assert.deepEqual(await pupilCheck(kid.studentId.toLowerCase()), { found: true, registered: true, shortName: "Faizallah H.", className: cls.name });
    assert.deepEqual(await pupilCheck(amina.studentId), { found: true, registered: false, shortName: "Amina B.", className: cls.name });
    assert.deepEqual(await pupilCheck("NOPE/1"), { found: false, registered: false });

    // A student: free, their name from the school's records; registering again with the same details gives the same
    // ticket, and anyone else using that ID is refused.
    const studentBody = { attendeeType: "student", fullName: "Amina", phone: "09060516753", email: emails("student"), admissionNumber: amina.studentId, className: "JSS 1A", partySize: 1 };
    const student = await call("/funfair/register", "POST", studentBody);
    assert.deepEqual([student.status, student.data.fullName, student.data.paymentStatus], [200, "Amina Bello", "free"]);
    assert.equal((await call("/funfair/register", "POST", studentBody)).data.ticketCode, student.data.ticketCode);
    assert.equal((await call("/funfair/register", "POST", { ...studentBody, fullName: "Another Name", phone: "08000000000", email: emails("other") })).status, 409);
    assert.equal((await pupilCheck(amina.studentId)).registered, true);

    // A parent with several children registers them all at once, on one family ticket.
    const familyBody = { attendeeType: "parent", fullName: "Mr Okafor", phone: "08031112222", email: emails("family"), admissionNumbers: [tobi.studentId, zara.studentId, musa.studentId, ` ${tobi.studentId.toLowerCase()}`], partySize: 5 };
    assert.equal((await call("/funfair/register", "POST", { ...familyBody, partySize: 2 })).status, 400, "everyone coming includes the three children");
    const family = await call("/funfair/register", "POST", familyBody);
    assert.equal(family.status, 200, JSON.stringify(family.data));
    assert.deepEqual(family.data.children.map((c: { name: string }) => c.name), ["Tobi Okafor", "Zara Okafor", "Musa Okafor"]);
    assert.deepEqual([family.data.partySize, family.data.childName, family.data.paymentStatus], [5, "Tobi Okafor, Zara Okafor, Musa Okafor", "free"]);
    assert.equal((await call("/funfair/register", "POST", familyBody)).data.ticketCode, family.data.ticketCode, "a second tap gives the same ticket");
    for (const c of [tobi, zara, musa]) assert.equal((await pupilCheck(c.studentId)).registered, true);
    // Another form with one of them on it is refused, naming that child, and nobody on it is registered.
    const clash = await call("/funfair/register", "POST", { ...familyBody, phone: "07000000000", admissionNumbers: [grace.studentId, zara.studentId], partySize: 3 });
    assert.equal(clash.status, 409);
    assert.match(clash.data.error, /Zara O\./);
    assert.equal((await pupilCheck(grace.studentId)).registered, false);
    const famRow = await db.select().from(funfairRegistrations).where(eq(funfairRegistrations.ticketCode, family.data.ticketCode));
    assert.equal(famRow[0].children.length, 3);

    // Two registrations for the same pupil at the same moment: only one gets a ticket.
    const race = await Promise.all(["1", "2"].map((n) => call("/funfair/register", "POST", { ...studentBody, admissionNumber: ife.studentId, phone: `0810000000${n}`, email: emails("race" + n) })));
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);

    // A guest: one package per person, waiting for the transfer.
    const guestBody = { attendeeType: "guest", fullName: "Mr Okoro", phone: "08131850593", email: emails("guest"), partySize: 2, packages: [{ packageId: full.id, quantity: 1 }, { packageId: food.id, quantity: 1 }] };
    assert.equal((await call("/funfair/register", "POST", { ...guestBody, partySize: 3 })).status, 400, "a package for each person");
    const guest = await call("/funfair/register", "POST", guestBody);
    assert.equal(guest.status, 200, JSON.stringify(guest.data));
    assert.deepEqual([guest.data.paymentStatus, guest.data.paymentMethod, guest.data.amountKobo], ["pending", "transfer", full.priceKobo + food.priceKobo]);
    const g = guest.data;

    // The ticket opens only with its private key; its QR is a picture of the code.
    assert.equal((await call(`/funfair/tickets/${g.ticketCode}/${g.viewKey}`)).data.fullName, "Mr Okoro");
    assert.equal((await call(`/funfair/tickets/${g.ticketCode}/wrong-key`)).status, 404);
    const qr = await call(`/funfair/tickets/${g.ticketCode}/${g.viewKey}/qr.png`);
    assert.deepEqual([qr.status, qr.type], [200, "image/png"]);

    // Find my ticket: email and phone must both match.
    assert.deepEqual((await call("/funfair/find", "POST", { email: emails("guest").toUpperCase(), phone: "+234 813 185 0593" })).data.map((t: { ticketCode: string }) => t.ticketCode), [g.ticketCode]);
    assert.deepEqual((await call("/funfair/find", "POST", { email: emails("guest"), phone: "08000000000" })).data, []);

    // The gate: strangers cannot look; an unpaid ticket is refused.
    assert.equal((await call(`/funfair/gate/tickets/${g.ticketCode}`)).status, 401);
    const atGate = await call(`/funfair/gate/tickets/${g.ticketCode.toLowerCase()}`, "GET", undefined, "teacher");
    assert.deepEqual([atGate.status, atGate.data.paymentStatus], [200, "pending"]);
    const unpaid = await call("/funfair/gate/checkin", "POST", { ticketCode: g.ticketCode, count: 1 }, "teacher");
    assert.equal(unpaid.status, 409);
    assert.match(unpaid.data.error, /Not paid yet/);

    // The guest reports the transfer; the office confirms it.
    assert.equal((await call(`/funfair/tickets/${g.ticketCode}/${g.viewKey}/payment`, "POST", {})).status, 400);
    assert.equal((await call(`/funfair/tickets/${g.ticketCode}/${g.viewKey}/payment`, "POST", { transferReference: "TRX-1" })).data.transferReference, "TRX-1");
    const reg = await db.select().from(funfairRegistrations).where(eq(funfairRegistrations.ticketCode, g.ticketCode));
    assert.equal((await call("/funfair/admin", "POST", { action: "confirmPayment", registrationId: reg[0].id }, "teacher")).status, 403);
    const confirmed = await call("/funfair/admin", "POST", { action: "confirmPayment", registrationId: reg[0].id }, "admin");
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));

    // Partial admits for the group, then a duplicate scan is refused.
    const first = await call("/funfair/gate/checkin", "POST", { ticketCode: g.ticketCode, count: 1 }, "teacher");
    assert.deepEqual([first.status, first.data.checkedInCount, first.data.checkinLog[0].by], [200, 1, teacher]);
    assert.match((await call("/funfair/gate/checkin", "POST", { ticketCode: g.ticketCode, count: 2 }, "teacher")).data.error, /Only 1 more person/);
    assert.equal((await call("/funfair/gate/checkin", "POST", { ticketCode: g.ticketCode, count: 1 }, "teacher")).data.checkedInCount, 2);
    const again = await call("/funfair/gate/checkin", "POST", { ticketCode: g.ticketCode, count: 1 }, "teacher");
    assert.equal(again.status, 409);
    assert.match(again.data.error, /Already used/);
    assert.equal((await call("/funfair/gate/tickets/NWE-FF-ZZZZZ", "GET", undefined, "teacher")).status, 404, "invalid ticket");

    // A transfer that never arrived.
    const failed = (await call("/funfair/register", "POST", { ...guestBody, email: emails("guest2"), partySize: 1, packages: [{ packageId: food.id, quantity: 1 }] })).data;
    const failedRow = (await db.select().from(funfairRegistrations).where(eq(funfairRegistrations.ticketCode, failed.ticketCode)))[0];
    assert.equal((await call("/funfair/admin", "POST", { action: "rejectPayment", registrationId: failedRow.id }, "admin")).status, 200);
    assert.match((await call("/funfair/gate/checkin", "POST", { ticketCode: failed.ticketCode, count: 1 }, "teacher")).data.error, /Payment was not confirmed/);

    // A walk-in paying cash at the gate: paid at once, recorded against the staff member.
    const walk = await call("/funfair/gate/walkin", "POST", { attendeeType: "guest", fullName: "Gate Buyer", phone: "08011112222", partySize: 2, packages: [{ packageId: food.id, quantity: 2 }], paymentMethod: "cash" }, "teacher");
    assert.equal(walk.status, 200, JSON.stringify(walk.data));
    assert.deepEqual([walk.data.paymentStatus, walk.data.paymentMethod, walk.data.source, walk.data.createdBy, walk.data.amountKobo], ["paid", "cash", "walk_in", teacher, food.priceKobo * 2]);
    assert.equal((await call("/funfair/gate/walkin", "POST", { attendeeType: "guest", fullName: "Nope", partySize: 1, packages: [{ packageId: food.id, quantity: 1 }], paymentMethod: "cash" })).status, 401, "strangers cannot issue tickets");

    // Prices are edited by the office; tickets already issued keep theirs.
    assert.equal((await call("/funfair/admin", "POST", { action: "savePackage", package: { id: food.id, name: "Food Only", description: "", priceKobo: 20_000_00, active: true } }, "admin")).status, 200);
    assert.equal((await call("/funfair/event")).data.packages.find((p: { id: number }) => p.id === food.id).priceKobo, 20_000_00);
    assert.equal((await call(`/funfair/tickets/${g.ticketCode}/${g.viewKey}`)).data.amountKobo, full.priceKobo + food.priceKobo);
    await db.update(funfairPackages).set({ priceKobo: food.priceKobo }).where(eq(funfairPackages.id, food.id));

    // The office's view.
    const office = (await call("/funfair/admin", "GET", undefined, "admin")).data;
    const mine = office.registrations.filter((r: { email: string; fullName: string }) => r.email.endsWith(`-${m}@example.test`) || r.fullName === "Gate Buyer");
    assert.ok(mine.length >= 5);

    // Closed: online registration refused; walk-ins still work.
    assert.equal((await call("/funfair/admin", "POST", { action: "saveSettings", settings: { registrationOpen: false } }, "admin")).status, 200);
    assert.equal((await call("/funfair/event")).data.open, false);
    assert.equal((await call("/funfair/register", "POST", { ...guestBody, email: emails("late") })).status, 409);
    // At the gate too: a pupil already registered is pointed to their ticket; a new pupil gets one.
    const dupWalk = await call("/funfair/gate/walkin", "POST", { attendeeType: "student", fullName: "Walk In Pupil", partySize: 1, admissionNumber: kid.studentId, paymentMethod: "free" }, "teacher");
    assert.equal(dupWalk.status, 409);
    assert.ok(dupWalk.data.error.includes(parent.data.ticketCode), dupWalk.data.error);
    assert.equal((await call("/funfair/gate/walkin", "POST", { attendeeType: "student", fullName: "Walk In Pupil", partySize: 1, admissionNumber: grace.studentId, paymentMethod: "free" }, "teacher")).status, 200);
  } finally {
    server.close();
    await db.delete(funfairRegistrations).where(like(funfairRegistrations.email, `%-${m}@example.test`));
    await db.delete(funfairRegistrations).where(eq(funfairRegistrations.createdBy, teacher));
    await db.update(funfairSettings).set({ registrationOpen: true, bankName: "", accountName: "", accountNumber: "" }).where(eq(funfairSettings.id, "funfair"));
    if (classIds.length) await db.delete(portalStudents).where(inArray(portalStudents.classId, classIds));
    if (classIds.length) await db.delete(portalClasses).where(inArray(portalClasses.id, classIds));
    await db.delete(portalTeachers).where(eq(portalTeachers.email, teacher));
    setStaffEmailResolverForTest(null);
    if (saved === undefined) delete process.env.SCHOOL_ADMIN_EMAILS; else process.env.SCHOOL_ADMIN_EMAILS = saved;
    await pool.end();
  }
});
