import { ArrowRight } from "lucide-react";
import { asset } from "@/lib/asset";
import { BANNER } from "./shared";

// Shown on the homepage until the day after the fair (Saturday 5 December 2026, Lagos time).
const ENDS = new Date("2026-12-06T00:00:00+01:00").getTime();

/** The homepage's link to Fun Fair tickets: the event banner and a clear button. */
export function FunFairPromo() {
  if (Date.now() >= ENDS) return null;
  return (
    <section aria-label="Fun Fair and Carol Party tickets" className="bg-[#FFF6E0] px-4 py-8 sm:py-10" data-testid="section-funfair-promo">
      <a href={asset("/funfair")} className="group mx-auto block max-w-6xl overflow-hidden rounded-3xl shadow-xl ring-1 ring-[#0F4D2A]/10 transition hover:-translate-y-0.5 hover:shadow-2xl">
        <picture>
          <source media="(max-width: 767px)" srcSet={asset(BANNER.mobile)} width={1080} height={1350} />
          <img src={asset(BANNER.desktop)} width={1920} height={720} loading="lazy" decoding="async" alt="New World Emerald Fun Fair & Carol Party: Saturday 5th December, 9:00 AM, FOI Kubwa, Abuja. Christmas Carol and Parent Appreciation tickets now open." className="h-auto w-full" />
        </picture>
        <span className="flex items-center justify-center gap-2 bg-[#E63B2E] px-4 py-3 text-base font-extrabold text-white sm:text-lg" data-testid="link-funfair-home">
          Register &amp; get your Fun Fair &amp; Carol Party ticket <ArrowRight size={20} className="transition group-hover:translate-x-1" />
        </span>
      </a>
    </section>
  );
}
