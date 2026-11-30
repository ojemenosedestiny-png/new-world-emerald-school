import assert from "node:assert/strict";
import { test } from "node:test";
import { newTicketCode, normalTicketCode, phoneKey, priceGuests, ticketEmail, validEmail } from "./funfair";

test("fun fair: ticket codes are short, unambiguous and read back from anything typed or scanned", () => {
  for (let i = 0; i < 200; i++) assert.match(newTicketCode(), /^NWE-FF-[A-HJ-NP-Z2-9]{5}$/);
  assert.equal(normalTicketCode("nwe-ff-4k7q2"), "NWE-FF-4K7Q2");
  assert.equal(normalTicketCode(" NWE FF 4K7Q2 "), "NWE-FF-4K7Q2");
  assert.equal(normalTicketCode("4k7q2"), "NWE-FF-4K7Q2");
  assert.equal(normalTicketCode("hello"), "");
  assert.equal(normalTicketCode("NWE-FF-4K7Q2X"), "");
});

test("fun fair: phone numbers match however they are written", () => {
  assert.equal(phoneKey("09060516753"), "9060516753");
  assert.equal(phoneKey("+234 906 051 6753"), "9060516753");
  assert.equal(phoneKey("2349060516753"), "9060516753");
  assert.equal(validEmail("ada@example.com"), true);
  assert.equal(validEmail("ada@example"), false);
});

test("fun fair: guests pay for one active package per person", () => {
  const pk = [{ id: 1, name: "Full Emerald Package", priceKobo: 30_000_00, active: true }, { id: 2, name: "Food Only", priceKobo: 15_000_00, active: true }, { id: 3, name: "Old", priceKobo: 1_00, active: false }];
  const ok = priceGuests([{ packageId: 1, quantity: 1 }, { packageId: 2, quantity: 2 }], pk, 3);
  assert.ok(!("error" in ok));
  assert.equal(ok.total, 60_000_00);
  assert.deepEqual(ok.lines.map((l) => [l.name, l.quantity]), [["Full Emerald Package", 1], ["Food Only", 2]]);
  assert.match((priceGuests([{ packageId: 1, quantity: 1 }], pk, 3) as { error: string }).error, /1 chosen for 3 people/);
  assert.match((priceGuests([{ packageId: 3, quantity: 1 }], pk, 1) as { error: string }).error, /not available/);
  assert.match((priceGuests([{ packageId: 99, quantity: 1 }], pk, 1) as { error: string }).error, /not available/);
});

test("fun fair: the ticket email carries the QR, the link and safe text", () => {
  const r = {
    id: 1, ticketCode: "NWE-FF-4K7Q2", viewKey: "k3y", attendeeType: "guest", fullName: "Ada <b>Obi</b>", phone: "0906", email: "ada@example.com", admissionNumber: "", childName: "", className: "",
    studentPortalId: null, children: [], partySize: 2, packages: [{ packageId: 1, name: "Food Only", priceKobo: 15_000_00, quantity: 2 }], amountKobo: 30_000_00, paymentMethod: "transfer", paymentStatus: "pending",
    transferReference: null, proofImageId: null, confirmedBy: null, confirmedAt: null, source: "online", checkedInCount: 0, checkedInAt: null, checkedInBy: null, checkinLog: [], createdBy: "online", emailSentAt: null, createdAt: new Date(),
  };
  const mail = ticketEmail(r, "https://school.example", { bankName: "Zenith", accountName: "New World Emerald", accountNumber: "1234567890" });
  assert.match(mail.subject, /payment needed/);
  assert.ok(mail.html.includes("https://school.example/api/portal/funfair/tickets/NWE-FF-4K7Q2/k3y/qr.png"));
  assert.ok(mail.html.includes("https://school.example/funfair/ticket/NWE-FF-4K7Q2/k3y"));
  assert.ok(mail.html.includes("https://school.example/logo.jpg"));
  assert.ok(mail.html.includes("1234567890"));
  assert.ok(!mail.html.includes("<b>Obi</b>") && mail.html.includes("Ada &lt;b&gt;Obi&lt;/b&gt;"), "names are escaped");
  assert.match(ticketEmail({ ...r, paymentStatus: "paid" }, "https://school.example").subject, /Your Fun Fair & Carol Party ticket NWE-FF-4K7Q2/);
});
