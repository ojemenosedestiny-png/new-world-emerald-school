import { pgTable, serial, text, integer, boolean, timestamp, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";

/**
 * The school Fun Fair: packages guests buy, the event settings, and every registration (each one is a ticket).
 * Students and parents enter free; guests buy a package per person and pay by bank transfer, which the office
 * confirms. Gate staff admit people by scanning the ticket's QR code.
 */
export const funfairPackages = pgTable("funfair_packages", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  priceKobo: integer("price_kobo").notNull(),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export type FunfairPackageRecord = typeof funfairPackages.$inferSelect;

export const funfairSettings = pgTable("funfair_settings", {
  id: text("id").primaryKey().default("funfair"),
  registrationOpen: boolean("registration_open").notNull().default(true),
  // Online registration closes at the end of the day before the fair (Lagos time).
  closesAt: timestamp("closes_at", { withTimezone: true }).notNull().default(new Date("2026-12-04T23:59:59+01:00")),
  bankName: text("bank_name").notNull().default(""),
  accountName: text("account_name").notNull().default(""),
  accountNumber: text("account_number").notNull().default(""),
  paymentNote: text("payment_note").notNull().default(""),
  bannerDesktop: text("banner_desktop").notNull().default("/images/funfair/banner.webp"),
  bannerMobile: text("banner_mobile").notNull().default("/images/funfair/banner-mobile.webp"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export type FunfairSettingsRecord = typeof funfairSettings.$inferSelect;

export interface FunfairPackageLine { packageId: number; name: string; priceKobo: number; quantity: number }
export interface FunfairCheckin { count: number; by: string; at: string }
/** A pupil on a parent's family ticket. Each pupil is on one ticket only (their own, or one family ticket). */
export interface FunfairChild { studentPortalId: number; name: string; admissionNumber: string; className: string }

export const funfairRegistrations = pgTable("funfair_registrations", {
  id: serial("id").primaryKey(),
  ticketCode: text("ticket_code").notNull(),
  // A secret in the ticket link, so nobody can open someone else's ticket by guessing codes.
  viewKey: text("view_key").notNull(),
  // "parent", "student" or "guest"
  attendeeType: text("attendee_type").notNull(),
  fullName: text("full_name").notNull(),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  admissionNumber: text("admission_number").notNull().default(""),
  childName: text("child_name").notNull().default(""),
  className: text("class_name").notNull().default(""),
  studentPortalId: integer("student_portal_id"),
  // A parent's children on this family ticket (studentPortalId and the text columns above hold the first one).
  children: jsonb("children").$type<FunfairChild[]>().notNull().default([]),
  partySize: integer("party_size").notNull().default(1),
  packages: jsonb("packages").$type<FunfairPackageLine[]>().notNull().default([]),
  amountKobo: integer("amount_kobo").notNull().default(0),
  // "free", "transfer" or "cash"
  paymentMethod: text("payment_method").notNull().default("free"),
  // "free", "pending" (waiting for the office to confirm the transfer), "paid" or "failed"
  paymentStatus: text("payment_status").notNull().default("free"),
  transferReference: text("transfer_reference"),
  proofImageId: text("proof_image_id"),
  confirmedBy: text("confirmed_by"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  // "online" or "walk_in"
  source: text("source").notNull().default("online"),
  checkedInCount: integer("checked_in_count").notNull().default(0),
  checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
  checkedInBy: text("checked_in_by"),
  checkinLog: jsonb("checkin_log").$type<FunfairCheckin[]>().notNull().default([]),
  createdBy: text("created_by").notNull().default(""),
  emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("funfair_ticket_code_unique").on(t.ticketCode),
  uniqueIndex("funfair_proof_unique").on(t.proofImageId),
  index("funfair_email_idx").on(t.email),
]);
export type FunfairRegistrationRecord = typeof funfairRegistrations.$inferSelect;
