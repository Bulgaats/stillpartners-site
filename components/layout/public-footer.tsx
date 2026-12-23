import Image from "next/image";
import Link from "next/link";
import { publicImages } from "@/lib/public-images";
import { getPublicI18n } from "@/lib/i18n/server";

export async function PublicFooter({ tone = "dark" }: { tone?: "dark" | "light" } = {}) {
  const { t } = await getPublicI18n();
  const light = tone === "light";

  return (
    <footer
      className={`relative isolate overflow-hidden ${
        light ? "border-t border-[#c9a45c]/40 bg-[#f3ecdf] text-[#1b2f4b]" : "bg-[#11181d] text-white"
      }`}
    >
      <Image
        alt=""
        aria-hidden="true"
        className={`absolute inset-0 -z-20 size-full object-cover ${light ? "opacity-[0.04]" : "opacity-10"}`}
        fill
        src={publicImages.contact.src}
        style={{ objectPosition: publicImages.contact.objectPosition }}
        unoptimized
      />
      {light ? null : (
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#11181d] via-[#11181d]/95 to-[#11181d]/90" />
      )}
      {light ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute bottom-0 left-0 h-[84px] w-[84px] bg-[url('/assets/seasonal/corner-bl.webp')] bg-contain bg-bottom bg-left bg-no-repeat sm:h-[180px] sm:w-[180px]" />
          <div className="absolute bottom-0 right-0 h-[84px] w-[84px] bg-[url('/assets/seasonal/corner-br.webp')] bg-contain bg-bottom bg-right bg-no-repeat sm:h-[180px] sm:w-[180px]" />
        </div>
      ) : null}
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-[1.1fr_0.9fr_0.8fr]">
        <div>
          <Image
            alt="Still Partners"
            className="h-auto w-56"
            height={164}
            src={light ? "/assets/logo/logo-full-light.svg?v=20260427-cache-reset" : "/assets/logo/logo-full-dark.svg?v=20260427-cache-reset"}
            width={820}
          />
          <p className={`mt-4 max-w-sm text-sm leading-6 ${light ? "text-gray-600" : "text-gray-300"}`}>
            {t.footer.description}
          </p>
        </div>
        <div>
          <h2 className={`text-sm font-black uppercase tracking-wide ${light ? "text-[#c9622a]" : "text-orange-400"}`}>
            {t.footer.publicSite}
          </h2>
          <div className={`mt-4 grid gap-2 text-sm ${light ? "text-gray-700" : "text-gray-300"}`}>
            <Link href="/about">{t.nav.about}</Link>
            <Link href="/become-client">{t.footer.projectEnquiry}</Link>
            <Link href="/become-subcontractor">{t.footer.joinContractor}</Link>
            <Link href="/contact">{t.nav.contact}</Link>
          </div>
        </div>
        <div>
          <h2 className={`text-sm font-black uppercase tracking-wide ${light ? "text-[#c9622a]" : "text-orange-400"}`}>
            {t.footer.contact}
          </h2>
          <div className={`mt-4 grid gap-2 text-sm ${light ? "text-gray-700" : "text-gray-300"}`}>
            <p>{t.footer.location}</p>
            <a className={`${light ? "text-[#c9622a]" : "text-orange-300"} underline-offset-4 hover:underline`} href="mailto:work@stillpartners.net">
              work@stillpartners.net
            </a>
          </div>
        </div>
      </div>
      <div className={`border-t px-4 py-4 ${light ? "border-[#c9a45c]/30 pb-20 sm:pb-4" : "border-white/10"}`}>
        <p className={`mx-auto max-w-6xl text-xs ${light ? "text-gray-500" : "text-gray-400"}`}>
          © {new Date().getFullYear()} {t.footer.copyright}
        </p>
      </div>
    </footer>
  );
}
