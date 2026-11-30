import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ApiError } from "@workspace/api-client-react";
import FunFair from "../src/pages/FunFair";
import { BANNER, bannerSrc, TicketCard } from "../src/components/funfair/shared";

const event = {
  open: true, closesAt: "2026-12-04T22:59:59Z", bankName: "Test Bank", accountName: "New World Emerald", accountNumber: "0123456789", paymentNote: "",
  bannerDesktop: "/images/funfair/banner.webp", bannerMobile: "/images/funfair/banner-mobile.webp",
  packages: [{ id: 1, name: "Full Emerald Package", description: "", priceKobo: 3_000_000, active: true }, { id: 2, name: "Food Only", description: "", priceKobo: 1_500_000, active: true }],
};
const api = vi.hoisted(() => ({ register: vi.fn(), check: vi.fn() }));
vi.mock("@workspace/api-client-react", async (original) => ({
  ...await original<typeof import("@workspace/api-client-react")>(),
  useGetFunfairEvent: () => ({ data: event, isLoading: false }),
  useRegisterFunfair: () => ({ mutate: api.register, isPending: false }),
  useFindFunfairTickets: () => ({ mutate: vi.fn(), isPending: false }),
  checkFunfairPupil: api.check,
}));
vi.mock("@/components/Layout", () => ({ Navbar: () => null, Footer: () => null }));
const wrap = (c: ReactNode) => <QueryClientProvider client={new QueryClient()}>{c}</QueryClientProvider>;
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("a guest picks a package per person and sees the total change", () => {
  render(wrap(<FunFair />));
  expect(screen.getByTestId("list-ff-packages").textContent).toContain("₦30,000");
  fireEvent.click(screen.getByTestId("funfair-kind-guest"));
  fireEvent.click(screen.getByRole("button", { name: "More: Number of people" }));
  fireEvent.click(screen.getByRole("button", { name: "More: Full Emerald Package" }));
  fireEvent.click(screen.getByRole("button", { name: "More: Food Only" }));
  expect(screen.getByTestId("funfair-total").textContent).toContain("₦45,000");
  expect(screen.getByTestId("button-ff-submit").textContent).toContain("Book 2 tickets · ₦45,000");
  fireEvent.change(screen.getByTestId("input-ff-name"), { target: { value: "Mr Okoro" } });
  fireEvent.click(screen.getByTestId("button-ff-submit"));
  expect(api.register).toHaveBeenCalledWith({ data: expect.objectContaining({ attendeeType: "guest", partySize: 2, packages: [{ packageId: 1, quantity: 1 }, { packageId: 2, quantity: 1 }] }) }, expect.anything());
});

it("an admission number that is not found offers to register as a guest", async () => {
  api.register.mockImplementation((_v: unknown, opts: { onError: (e: unknown) => void }) => opts.onError(new ApiError(new Response(null, { status: 404 }), { error: "We could not find a pupil with admission number \"X1\". Check it, or register as a Guest instead." }, { method: "POST", url: "/api/portal/funfair/register" })));
  render(wrap(<FunFair />));
  fireEvent.click(screen.getByTestId("funfair-kind-parent"));
  fireEvent.change(screen.getByTestId("input-ff-name"), { target: { value: "Mrs Hassan" } });
  fireEvent.change(screen.getByTestId("input-ff-child-0"), { target: { value: "X1" } });
  fireEvent.click(screen.getByTestId("button-ff-submit"));
  await waitFor(() => expect(screen.getByTestId("text-ff-problem").textContent).toContain("could not find a pupil"));
  fireEvent.click(screen.getByTestId("button-ff-as-guest"));
  expect(screen.getByTestId("funfair-kind-guest").getAttribute("aria-pressed")).toBe("true");
  expect((screen.getByTestId("input-ff-name") as HTMLInputElement).value).toBe("Mrs Hassan");
});

it("the ticket shows the code, QR, status and details", () => {
  render(<TicketCard t={{ ticketCode: "NWE-FF-4K7Q2", viewKey: "k", attendeeType: "guest", fullName: "Mr Okoro", email: "", phone: "", admissionNumber: "", childName: "", className: "", partySize: 2,
    packages: [{ name: "Food Only", priceKobo: 1_500_000, quantity: 2 }], amountKobo: 3_000_000, paymentMethod: "transfer", paymentStatus: "pending", transferReference: null, hasProof: false, checkedInCount: 0, source: "online", createdAt: "2026-11-30T10:00:00Z" }} />);
  expect(screen.getByTestId("text-ticket-code").textContent).toBe("NWE-FF-4K7Q2");
  expect(screen.getByTestId("text-ticket-status").textContent).toBe("Waiting for payment confirmation");
  expect(screen.getByTestId("img-ticket-qr").getAttribute("src")).toContain("/api/portal/funfair/tickets/NWE-FF-4K7Q2/k/qr.png");
  expect(screen.getByTestId("funfair-ticket").textContent).toContain("2 × Food Only");
});

it("the banners load under their new names, so a saved old picture (it said Friday) is not shown", () => {
  const { container } = render(wrap(<FunFair />));
  const img = container.querySelector('[data-testid="link-funfair-banner"] img') as HTMLImageElement;
  const source = container.querySelector('[data-testid="link-funfair-banner"] source') as HTMLSourceElement;
  expect(img.getAttribute("src")).toContain("/images/funfair/banner-carol.webp");
  expect(source.getAttribute("srcset")).toContain("/images/funfair/banner-mobile-carol.webp");
  expect(bannerSrc("https://res.cloudinary.com/x/banner.jpg", BANNER.desktop)).toBe("https://res.cloudinary.com/x/banner.jpg");
  expect(bannerSrc(undefined, BANNER.desktop)).toContain("banner-carol.webp");
});

it("a student ID that already has a ticket is flagged while typing, and cannot be registered again", async () => {
  api.check.mockResolvedValue({ found: true, registered: true, shortName: "Ada O.", className: "Year 8 Amber" });
  render(wrap(<FunFair />));
  fireEvent.click(screen.getByTestId("funfair-kind-student"));
  fireEvent.change(screen.getByTestId("input-ff-name"), { target: { value: "Ada Obi" } });
  fireEvent.change(screen.getByTestId("input-ff-admission"), { target: { value: "NW/SEC/24/00126" } });
  await waitFor(() => expect(screen.getByTestId("input-ff-admission-status").textContent).toContain("Already registered: Ada O."));
  expect(api.check).toHaveBeenCalledWith({ admissionNumber: "NW/SEC/24/00126" });
  fireEvent.click(screen.getByTestId("button-ff-submit"));
  expect(screen.getByTestId("text-ff-problem").textContent).toContain("already registered");
  expect(api.register).not.toHaveBeenCalled();
});

it("a parent registers all their children on one family ticket", async () => {
  const kids: Record<string, string> = { "NW/PRI/24/00001": "Tobi H.", "NW/PRI/24/00002": "Zara H.", "NW/SEC/23/00003": "Musa H." };
  api.check.mockImplementation(async ({ admissionNumber }: { admissionNumber: string }) => ({ found: true, registered: false, shortName: kids[admissionNumber], className: "Year 3" }));
  render(wrap(<FunFair />));
  fireEvent.click(screen.getByTestId("funfair-kind-parent"));
  fireEvent.change(screen.getByTestId("input-ff-name"), { target: { value: "Mrs Hassan" } });
  fireEvent.click(screen.getByTestId("button-ff-add-child"));
  fireEvent.click(screen.getByTestId("button-ff-add-child"));
  Object.keys(kids).forEach((adm, i) => fireEvent.change(screen.getByTestId("input-ff-child-" + i), { target: { value: adm } }));
  await waitFor(() => expect(screen.getByTestId("input-ff-child-2-status").textContent).toContain("Musa H."));
  expect(screen.getByTestId("text-ff-family").textContent).toBe("4");
  expect(screen.getByTestId("button-ff-submit").textContent).toContain("3 children");
  // One can be taken off again.
  fireEvent.click(screen.getByTestId("input-ff-child-1-remove"));
  fireEvent.click(screen.getByTestId("button-ff-submit"));
  expect(api.register).toHaveBeenCalledWith({ data: expect.objectContaining({ attendeeType: "parent", admissionNumbers: ["NW/PRI/24/00001", "NW/SEC/23/00003"], partySize: 3 }) }, expect.anything());
});
