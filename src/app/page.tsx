import Image from 'next/image';

const EMAIL = 'info@bmmparts.co.id';
const PHONE_DISPLAY = '+62 851-1770-5110';
const PHONE_E164 = '+6285117705110';
const WHATSAPP_URL = `https://wa.me/${PHONE_E164.slice(1)}?text=${encodeURIComponent(
  'Halo BMM Parts, saya ingin menanyakan harga dan stok untuk part number: ',
)}`;

const BRANDS = ['Festo', 'SMC', 'Norgren', 'AirTAC', 'HIKRobot'];

const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'BMM Parts',
  url: 'https://bmmparts.co.id',
  description: 
    'Pemasok komponen pneumatik dan machine vision Festo, SMC, Norgren, AirTAC, dan HIKRobot di Indonesia.',
  email: EMAIL,
  telephone: PHONE_E164,
  address: { '@type': 'PostalAddress', addressCountry: 'ID' },
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'sales',
    email: EMAIL,
    telephone: PHONE_E164,
    availableLanguage: ['Indonesian', 'English'],
  },
};

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white';

export default function Home() {
  return (
    <main className="relative isolate flex min-h-svh flex-col overflow-hidden bg-black text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
      />

      {/* Portrait screens: picture on top, copy below. Wide screens: full-bleed, copy in the dark left side. */}
      <div className="absolute inset-x-0 top-0 -z-10 h-[46svh] wide:h-full">
        <Image
          src="/hero/hero-tubing.webp"
          alt="Tiga selang pneumatik terhubung ke valve dan silinder"
          fill
          priority
          sizes="(max-aspect-ratio: 5/4) 180vw, 100vw"
          className="object-cover object-[82%_50%] wide:object-right"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent via-35% to-black wide:bg-gradient-to-r wide:from-black/60 wide:via-black/20 wide:via-45% wide:to-transparent" />
      </div>

      <header className="px-5 pt-6 wide:px-[5vw] wide:pt-10">
        <p className="text-xl font-bold tracking-tight wide:text-2xl">BMM Parts</p>
      </header>

      <div className="mt-auto px-5 pt-6 pb-4 wide:my-auto wide:px-[5vw] wide:pt-6 wide:pb-[20svh]">
        <h1 className="max-w-[17ch] text-[clamp(1.875rem,8.6vw,4rem)] wide:text-[clamp(1.875rem,min(3.9vw,8svh),4.5rem)] leading-[1.02] font-bold tracking-[-0.03em] text-balance">
          Komponen pneumatik dan machine vision untuk pabrik Anda
        </h1>

        <ul
          aria-label="Merek yang kami jual"
          className="mt-4 flex flex-wrap gap-x-3.5 gap-y-1 text-[0.9375rem] font-semibold wide:mt-5 wide:gap-x-6 wide:text-xl"
        >
          {BRANDS.map((brand) => (
            <li key={brand}>{brand}</li>
          ))}
        </ul>

        <p className="mt-3 max-w-[46ch] text-[0.9375rem] leading-relaxed wide:mt-4 text-neutral-200 wide:max-w-[40ch] wide:text-lg">
          BMM Parts memasok silinder, solenoid valve, air preparation, fitting, tubing, dan kamera
          industri untuk pabrik di Indonesia. Kirim part number Anda, kami bantu dengan
          harga dan ketersediaannya.
        </p>

        <div className="mt-5 flex flex-col gap-x-8 gap-y-1 wide:mt-7 wide:flex-row wide:items-center">
          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex min-h-13 items-center justify-center rounded-md bg-red-600 px-6 font-semibold whitespace-nowrap transition-colors hover:bg-red-700 ${focusRing}`}
          >
            WhatsApp {PHONE_DISPLAY}
          </a>
          <a
            href={`mailto:${EMAIL}`}
            className={`inline-flex min-h-11 items-center justify-center font-medium underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white ${focusRing}`}
          >
            {EMAIL}
          </a>
        </div>
      </div>
    </main>
  );
}
