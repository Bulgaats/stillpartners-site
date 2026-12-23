import Link from "next/link";
import localFont from "next/font/local";
import type { PublicLanguage } from "@/lib/i18n/public";

const cormorant = localFont({
  src: [
    { path: "../../app/fonts/CormorantGaramond-VariableFont_wght.ttf", style: "normal", weight: "300 700" },
    { path: "../../app/fonts/CormorantGaramond-Italic-VariableFont_wght.ttf", style: "italic", weight: "300 700" }
  ],
  display: "swap"
});

const cinzel = localFont({
  src: [{ path: "../../app/fonts/Cinzel-VariableFont_wght.ttf", style: "normal", weight: "400 700" }],
  display: "swap"
});

const montserrat = localFont({
  src: [{ path: "../../app/fonts/Montserrat-VariableFont_wght.ttf", style: "normal", weight: "200 700" }],
  display: "swap"
});

type ChristmasGreetingHeroProps = {
  lang: PublicLanguage;
  projectEnquiryLabel: string;
  joinContractorLabel: string;
};

const actionCopy = {
  en: { mongolianNote: null },
  mn: { mongolianNote: "Зул сарын баярын мэнд хүргэж, ирэх ондоо аз жаргал, амжилт хүсье." }
} as const;

/** Champagne-gold Still Partners mark, as on the approved greeting card. */
function GoldLogoMark() {
  return (
    <svg
      aria-label="Still Partners"
      className="h-[84px] w-[84px] drop-shadow-[0_10px_22px_rgba(17,37,50,0.22)] sm:h-[104px] sm:w-[104px]"
      role="img"
      viewBox="0 0 181.77 181.77"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="spGoldFoil" x1="0%" x2="100%" y1="0%" y2="100%">
          <stop offset="0%" stopColor="#FAF0D7" />
          <stop offset="32%" stopColor="#E2C17C" />
          <stop offset="68%" stopColor="#BA9044" />
          <stop offset="100%" stopColor="#E6C989" />
        </linearGradient>
        <linearGradient id="spBrandSlate" x1="0%" x2="100%" y1="0%" y2="100%">
          <stop offset="0%" stopColor="#183142" />
          <stop offset="55%" stopColor="#112532" />
          <stop offset="100%" stopColor="#0B1923" />
        </linearGradient>
      </defs>
      <rect fill="url(#spBrandSlate)" height="176.77" rx="16" stroke="url(#spGoldFoil)" strokeWidth="4.2" width="176.77" x="2.5" y="2.5" />
      <rect fill="none" height="162.77" rx="11" stroke="rgba(245, 228, 190, 0.28)" strokeWidth="1.2" width="162.77" x="9.5" y="9.5" />
      <path fill="url(#spGoldFoil)" d="M62.42,142.41H44.37c-.89,0-1.79,0-2.68,0a1.12,1.12,0,0,1-1.18-1.29c0-3,0-6,0-9a1,1,0,0,1,1-1.07c1-.06,2-.06,3-.06H79a14.76,14.76,0,0,0,4.63-.49,4.93,4.93,0,0,0,3.73-4.94,5,5,0,0,0-3.62-5.37,11,11,0,0,0-3.95-.44c-7.69,0-15.38,0-23.07,0a20.48,20.48,0,0,1-7.52-1.31,14.23,14.23,0,0,1-9.44-13.32,17.83,17.83,0,0,1,.63-5.62,13.82,13.82,0,0,1,7.92-9,17.61,17.61,0,0,1,7.12-1.59l18.06,0a6.5,6.5,0,0,1,1,.07.86.86,0,0,1,.79.9q0,4.68,0,9.36a1,1,0,0,1-1,1.06c-.89,0-1.78,0-2.67,0H57.91a8,8,0,0,0-3.28.46c-2.18.93-3.13,2.7-2.86,5.45a4.31,4.31,0,0,0,4,4.2,26.5,26.5,0,0,0,3.34.13c6.91,0,13.82,0,20.73,0a30.29,30.29,0,0,1,8.26.94c6,1.72,9.42,5.78,10,12a22.51,22.51,0,0,1-.22,7c-1.34,6-5.15,9.72-11.07,11.23a23.33,23.33,0,0,1-6,.72C74.68,142.38,68.55,142.41,62.42,142.41Z" />
      <path fill="url(#spGoldFoil)" d="M115.29,39.34H137.7c.78,0,1.56,0,2.34,0,1.34.08,1.81.53,1.94,1.8.05.55,0,1.11,0,1.67q0,23.25,0,46.49a12.91,12.91,0,0,1-.13,2.33,1.4,1.4,0,0,1-1.36,1.24c-.67,0-1.34.06-2,.06l-11.37,0c-.78,0-1.27-.33-1.29-1.16s0-1.78,0-2.68q0-14.71,0-29.43c0-4.08,0-4.12-4.08-4.12H91.3c-3,0-2.94,0-2.94-2.92,0-3.57,0-7.14,0-10.71,0-2.22.35-2.55,2.51-2.56,4.57,0,9.14,0,13.71,0Z" />
      <path fill="url(#spGoldFoil)" d="M118.83,79.1V92.82c0,3.77.38,3.48-3.33,3.49h-6.69c-1.34,0-2.68,0-4,0-1.16,0-1.39-.26-1.44-1.34,0-.89,0-1.78,0-2.67,0-4,0-8,0-12,0-2.61-.22-2.8-2.92-2.82-4.24,0-8.47,0-12.71,0-3.33,0-3.34,0-3.35-3.24,0-3.46,0-6.92,0-10.37,0-1.69.23-1.89,2-1.9,5.57,0,11.15,0,16.72,0,4.46,0,8.92,0,13.38,0,2.31,0,2.36.07,2.37,2.5C118.84,69.29,118.83,74.2,118.83,79.1Z" />
      <path fill="url(#spGoldFoil)" d="M88.42,84.24c2.22,0,4.44,0,6.66,0,1.12,0,1.39.28,1.42,1.37,0,1.88,0,3.77,0,5.66,0,2.55,0,5.1,0,7.65,0,1.09-.3,1.36-1.42,1.37-2.77,0-5.55,0-8.32,0-1.78,0-3.55,0-5.33,0a1,1,0,0,1-1.05-1c0-1.78,0-3.55,0-5.33,0-2.77,0-5.55,0-8.32,0-1.1.28-1.36,1.4-1.37C84,84.21,86.2,84.24,88.42,84.24Z" />
    </svg>
  );
}

function Diamond({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" viewBox="0 0 16 16">
      <path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" fill="#C9A45C" fillOpacity="0.9" />
    </svg>
  );
}

const goldText =
  "bg-[linear-gradient(135deg,#8A5D16_0%,#CC9A42_30%,#A17021_54%,#DEB462_78%,#825313_100%)] bg-clip-text text-transparent";

/**
 * Light, elegant Christmas greeting for the public homepage, set as live text
 * in the style of the approved greeting card, with pine, eucalyptus and berry
 * decorations in the corners. Rendered only while the seasonal window is
 * active (see isChristmasGreetingActive).
 */
export function ChristmasGreetingHero({
  lang,
  projectEnquiryLabel,
  joinContractorLabel
}: ChristmasGreetingHeroProps) {
  const note = actionCopy[lang].mongolianNote;

  return (
    <section
      aria-labelledby="christmas-greeting-title"
      className="relative isolate overflow-hidden bg-[#f6f0e3] text-[#23323A]"
      data-seasonal="christmas-2026"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-20 bg-[radial-gradient(ellipse_68%_58%_at_50%_44%,#fdf9f1_0%,#f7f1e5_60%,#f1e8d6_100%)]"
      />

      {/* Festive corner decorations: pine, eucalyptus, berries */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-0 top-0 h-[150px] w-[150px] bg-[url('/assets/seasonal/corner-tl.webp')] bg-contain bg-left-top bg-no-repeat sm:h-[230px] sm:w-[230px] lg:h-[330px] lg:w-[330px]" />
        <div className="absolute right-0 top-0 h-[150px] w-[150px] bg-[url('/assets/seasonal/corner-tr.webp')] bg-contain bg-right-top bg-no-repeat sm:h-[230px] sm:w-[230px] lg:h-[330px] lg:w-[330px]" />
        <div className="absolute bottom-0 left-0 h-[150px] w-[150px] bg-[url('/assets/seasonal/corner-bl.webp')] bg-contain bg-bottom bg-left bg-no-repeat sm:h-[230px] sm:w-[230px] lg:h-[330px] lg:w-[330px]" />
        <div className="absolute bottom-0 right-0 h-[150px] w-[150px] bg-[url('/assets/seasonal/corner-br.webp')] bg-contain bg-bottom bg-right bg-no-repeat sm:h-[230px] sm:w-[230px] lg:h-[330px] lg:w-[330px]" />
      </div>

      {/* Fine champagne-gold frame with corner accents */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-3 border border-[#b68a3e]/55 sm:inset-5 lg:inset-7" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-[18px] border border-[#b68a3e]/25 sm:inset-[26px] lg:inset-[34px]" />

      <div className="relative mx-auto flex max-w-4xl flex-col items-center px-8 pb-16 pt-14 text-center sm:px-16 sm:pb-20 sm:pt-16 lg:pt-20">
        <GoldLogoMark />
        <p className={`${cinzel.className} mt-4 text-[15px] font-medium uppercase tracking-[0.42em] text-[#112532] sm:text-lg`}>
          Still Partners
        </p>
        <p className={`${montserrat.className} mt-1.5 text-[10px] font-medium uppercase tracking-[0.5em] text-[#9A7024] sm:text-xs`}>
          Thrive Together
        </p>

        <div className="mt-12 flex items-center gap-3 sm:mt-16 sm:gap-4">
          <span aria-hidden="true" className="h-px w-10 bg-gradient-to-r from-[#f7601f]/10 to-[#f7601f]/85 sm:w-16" />
          <p className={`${montserrat.className} text-[11px] font-semibold uppercase tracking-[0.38em] text-[#F7601F] sm:text-sm`}>
            Season&rsquo;s Greetings
          </p>
          <span aria-hidden="true" className="h-px w-10 bg-gradient-to-l from-[#f7601f]/10 to-[#f7601f]/85 sm:w-16" />
        </div>

        <h1
          className={`${cormorant.className} mt-4 text-[52px] font-medium leading-[1.02] tracking-tight text-[#112532] sm:text-7xl lg:text-[92px]`}
          id="christmas-greeting-title"
        >
          Merry Christmas
        </h1>
        <p className={`${cormorant.className} mt-2 text-[26px] italic leading-tight sm:text-4xl lg:text-[42px]`}>
          <span className={goldText}>&amp; a Prosperous New Year</span>
        </p>

        <div className="mt-5 flex items-center gap-3 sm:mt-6 sm:gap-4">
          <span aria-hidden="true" className="flex items-center gap-2">
            <span className="h-px w-14 bg-gradient-to-r from-[#b68a3e]/0 to-[#b68a3e]/90 sm:w-28" />
            <Diamond className="h-2.5 w-2.5" />
          </span>
          <p
            className={`${cinzel.className} bg-[linear-gradient(155deg,#855613_0%,#CC9D48_24%,#EAD08E_46%,#B47F2A_68%,#DFB562_86%,#7D4F11_100%)] bg-clip-text text-[44px] font-medium leading-none tracking-[0.18em] text-transparent sm:text-6xl lg:text-[68px]`}
          >
            2027
          </p>
          <span aria-hidden="true" className="flex items-center gap-2">
            <Diamond className="h-2.5 w-2.5" />
            <span className="h-px w-14 bg-gradient-to-l from-[#b68a3e]/0 to-[#b68a3e]/90 sm:w-28" />
          </span>
        </div>

        <div className={`${cormorant.className} mt-10 space-y-5 text-[20px] leading-[1.55] text-[#23323A] sm:mt-12 sm:text-[25px]`}>
          <p>
            Wishing you and your loved ones a peaceful Christmas
            <br className="hidden sm:block" /> and a safe, rewarding year ahead.
          </p>
          <p>
            Thank you for your valued partnership
            <br className="hidden sm:block" /> and continued trust throughout 2026.
          </p>
          {note ? <p className="text-[18px] text-[#4D5E67] sm:text-[21px]">{note}</p> : null}
        </div>

        <div className="mt-10 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
          <Link
            className="w-full rounded-md bg-[#c9622a] px-7 py-4 text-center text-sm font-black uppercase tracking-wide text-white shadow-panel transition hover:bg-[#b5551f] sm:w-auto"
            href="/become-client"
          >
            {projectEnquiryLabel}
          </Link>
          <Link
            className="w-full rounded-md border border-[#c9a45c] bg-white/70 px-7 py-4 text-center text-sm font-black uppercase tracking-wide text-[#1b2f4b] transition hover:bg-white sm:w-auto"
            href="/become-subcontractor"
          >
            {joinContractorLabel}
          </Link>
        </div>

        <div aria-hidden="true" className="mt-12 h-px w-40 bg-gradient-to-r from-[#b68a3e]/0 via-[#b68a3e]/80 to-[#b68a3e]/0" />
        <p className={`${montserrat.className} mt-5 text-[11px] font-semibold uppercase tracking-[0.34em] text-[#112532] sm:text-xs`}>
          Still Partners Pty Ltd
        </p>
        <a
          className={`${montserrat.className} mt-2 text-sm font-semibold tracking-[0.06em] text-[#E05318] underline-offset-4 hover:underline`}
          href="mailto:work@stillpartners.net"
        >
          work@stillpartners.net
        </a>
        <p className={`${montserrat.className} mt-1 text-xs tracking-[0.12em] text-[#4D5E67]`}>stillpartners.net</p>
      </div>
    </section>
  );
}
