import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import express from "express";
import type { AddressInfo } from "node:net";
import { inArray, like } from "drizzle-orm";
import { db, pool, portalClasses, portalScores, portalStudents, portalSubjects, portalTeachers, portalTerms } from "@workspace/db";
import portalRouter from "../routes/portal";
import { setStaffEmailResolverForTest } from "./portal-auth";

// A subject teacher enters and sees results for the subjects they teach in other classes, as well as their own class,
// even when the sign-in token carries no email (the portal knows the teacher from their verified email).
test("a subject teacher enters results for their subject in classes they are not class teacher of", async () => {
  const marker = `QA-STR-${randomUUID().slice(0, 8)}`.toUpperCase();
  const m = marker.toLowerCase();
  const english = `english-${m}@example.test`;
  setStaffEmailResolverForTest(async (req) => (typeof req.headers["x-test-teacher"] === "string" ? req.headers["x-test-teacher"] : null));
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.log = { error() {}, warn() {}, info() {} } as unknown as typeof req.log;
    if (typeof req.headers["x-test-teacher"] === "string") {
      req.dbUser = { id: `id-${req.headers["x-test-teacher"]}` } as NonNullable<typeof req.dbUser>;
      // As on the live site when the session token has no email claim.
      req.identity = { email: null, emailVerified: false };
    }
    next();
  });
  app.use("/api/portal", portalRouter);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/portal`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const call = async (query: string, body?: unknown): Promise<{ status: number; data: any }> => {
    const r = await fetch(root + "/reports/manage" + query, { method: body === undefined ? "GET" : "POST", headers: { "Content-Type": "application/json", "X-Test-Teacher": english }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  const classIds: number[] = [];
  const termIds: number[] = [];
  try {
    const [own, y8, y9, notMine] = await db.insert(portalClasses).values([`${marker} Year 11 Bijou`, `${marker} Year 8 Amber`, `${marker} Year 9 Amber`, `${marker} Year 7 Amber`].map((name) => ({ name }))).returning();
    classIds.push(own.id, y8.id, y9.id, notMine.id);
    const [teacher] = await db.insert(portalTeachers).values({ email: english, name: `${marker} Mrs English`, classIds: [own.id], signature: "data:image/png;base64,AAAA" }).returning();
    const [term] = await db.insert(portalTerms).values({ session: `${2100 + Math.floor(Math.random() * 800)}/${marker}`, term: "First Term" }).returning();
    termIds.push(term.id);
    const subjects = await db.insert(portalSubjects).values([
      { classId: y8.id, name: "English Language", teacherId: teacher.id },
      { classId: y8.id, name: "Mathematics" },
      { classId: y9.id, name: "English Language", teacherId: teacher.id },
      { classId: notMine.id, name: "English Language" },
    ]).returning();
    const [y8English, y8Maths, y9English, y7English] = subjects;
    const students = await db.insert(portalStudents).values([
      { studentId: `${marker}-1`, name: "Ada Obi", classId: y8.id, passwordHash: "x", mustChangePassword: false },
      { studentId: `${marker}-2`, name: "Bayo Ade", classId: y9.id, passwordHash: "x", mustChangePassword: false },
      { studentId: `${marker}-3`, name: "Chi Eze", classId: notMine.id, passwordHash: "x", mustChangePassword: false },
    ]).returning();
    const [ada, bayo, chi] = students;

    // Her classes: her own and the two where she teaches English; not Year 7.
    const list = await call("");
    assert.equal(list.status, 200, JSON.stringify(list.data));
    assert.deepEqual(list.data.classes.map((c: { id: number }) => c.id).filter((id: number) => classIds.includes(id)).sort(), [own.id, y8.id, y9.id].sort());

    // Year 8: she sees the class's results and may edit English only.
    const ws = await call(`?termId=${term.id}&classId=${y8.id}`);
    assert.equal(ws.status, 200, JSON.stringify(ws.data));
    assert.deepEqual([ws.data.isClassTeacher, ws.data.editableSubjectIds], [false, [y8English.id]]);

    // She enters English for Year 8 and Year 9, but not Mathematics nor Year 7.
    const save = (entries: unknown[]) => call("", { action: "saveScores", scores: { termId: term.id, entries } });
    const ok = await save([{ studentId: ada.id, subjectId: y8English.id, ca: 30, exam: 50 }, { studentId: bayo.id, subjectId: y9English.id, ca: 28, exam: 44 }]);
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal((await save([{ studentId: ada.id, subjectId: y8Maths.id, ca: 30, exam: 50 }])).status, 403);
    assert.equal((await save([{ studentId: chi.id, subjectId: y7English.id, ca: 30, exam: 50 }])).status, 403);
    assert.equal((await call(`?termId=${term.id}&classId=${notMine.id}`)).status, 403);
    const saved = await db.select().from(portalScores).where(inArray(portalScores.subjectId, [y8English.id, y9English.id]));
    assert.equal(saved.length, 2);

    // Her own class still works as before, with her saved signature.
    const mine = await call(`?termId=${term.id}&classId=${own.id}`);
    assert.equal(mine.status, 200);
    assert.deepEqual([mine.data.isClassTeacher, mine.data.mySignature], [true, "data:image/png;base64,AAAA"]);
  } finally {
    setStaffEmailResolverForTest(null);
    server.close();
    if (termIds.length) await db.delete(portalScores).where(inArray(portalScores.termId, termIds));
    if (classIds.length) await db.delete(portalStudents).where(inArray(portalStudents.classId, classIds));
    if (classIds.length) await db.delete(portalSubjects).where(inArray(portalSubjects.classId, classIds));
    if (termIds.length) await db.delete(portalTerms).where(inArray(portalTerms.id, termIds));
    await db.delete(portalTeachers).where(like(portalTeachers.name, `${marker}%`));
    if (classIds.length) await db.delete(portalClasses).where(inArray(portalClasses.id, classIds));
    await pool.end();
  }
});
