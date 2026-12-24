'use client';

import { useState } from 'react';
import {
  EMAIL,
  GENERAL_MESSAGE,
  PHONE_E164,
  SERVICES,
  whatsappUrl,
  type ServiceId,
} from './catalog';
import { ProductStage } from './ProductStage';
import { WhatsAppIcon } from './WhatsAppIcon';

export function Hero() {
  const [selected, setSelected] = useState<ServiceId | null>(null);
  const service = SERVICES.find((s) => s.id === selected);

  return (
    <main className="relative flex h-svh min-h-[20rem] flex-col overflow-hidden">
      <header className="relative z-10 flex items-center justify-between gap-3 px-5 py-3 wide:px-[4vw] wide:py-[2.5svh]">
        <p className="display text-lg whitespace-nowrap min-[380px]:text-xl font-extrabold tracking-tight wide:text-2xl">BMM Parts</p>
        <address className="flex gap-2 not-italic">
          <a
            href={`mailto:${EMAIL}`}
            className="flex min-h-11 items-center rounded-full border border-neutral-500 px-4 text-sm font-semibold wide:px-5 wide:text-base transition-colors hover:border-brand hover:bg-brand hover:text-ink"
          >
            Email
          </a>
          <a
            href={`tel:${PHONE_E164}`}
            className="flex min-h-11 items-center rounded-full border border-neutral-500 px-4 text-sm font-semibold wide:px-5 wide:text-base transition-colors hover:border-brand hover:bg-brand hover:text-ink"
          >
            Telepon
          </a>
        </address>
      </header>

      <ProductStage selected={selected} />

      <div className="relative z-10 px-5 pt-3 wide:my-auto wide:pt-0 wide:w-[36%] wide:pr-0 wide:pb-[4svh] wide:pl-[4vw]">
        <h1 className="text-[clamp(1.75rem,8.4vw,2.75rem)] leading-[1.02] font-extrabold tracking-[-0.025em] text-balance wide:text-[clamp(1.5rem,min(4.4vw,10svh),5rem)]">
          Otomasi pabrik, satu pintu
        </h1>
        <ul className="mt-4 border-b border-neutral-700 wide:mt-[3.5svh]">
          {SERVICES.map((s) => (
            <li key={s.id} className="border-t border-neutral-700">
              <button
                type="button"
                aria-pressed={s.id === selected}
                onClick={() => setSelected(s.id === selected ? null : s.id)}
                className={`block min-h-11 w-full short:min-h-10 cursor-pointer py-2.5 text-left transition-colors wide:py-[1.7svh] ${
                  selected && s.id !== selected ? 'text-neutral-400 hover:text-white' : ''
                }`}
              >
                <span
                  className={`block text-lg leading-tight font-bold wide:text-[clamp(1.125rem,1.7vw,1.625rem)] ${
                    s.id === selected ? 'text-brand' : ''
                  }`}
                >
                  {s.name}
                </span>
                <span className="block text-sm text-neutral-400 short:hidden wide:mt-0.5 wide:text-base">
                  {s.scope}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <a
        href={whatsappUrl(service?.message ?? GENERAL_MESSAGE)}
        target="_blank"
        rel="noopener noreferrer"
        className="relative z-20 mx-5 my-5 flex h-13 shrink-0 items-center justify-center gap-2.5 rounded-full bg-whatsapp font-bold text-ink transition-transform wide:fixed wide:right-[3vw] wide:bottom-[4svh] wide:m-0 wide:size-15 wide:text-white wide:shadow-lg wide:shadow-black/40 wide:hover:scale-108 wide:short:size-13"
      >
        <WhatsAppIcon className="size-6 wide:size-8 wide:short:size-7" />
        <span className="wide:sr-only">Hubungi via WhatsApp</span>
      </a>
    </main>
  );
}
