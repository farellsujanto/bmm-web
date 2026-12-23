import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import './globals.css';

const archivo = Archivo({
  subsets: ['latin'],
  variable: '--font-archivo',
});

const title = 'BMM Parts | Festo, SMC, Norgren, AirTAC, HIKRobot Indonesia';
const description =
  'BMM Parts memasok komponen pneumatik dan machine vision Festo, SMC, Norgren, AirTAC, dan HIKRobot di Indonesia. Hubungi kami via WhatsApp atau email.';

export const metadata: Metadata = {
  metadataBase: new URL('https://bmmparts.co.id'),
  title,
  description,
  alternates: { canonical: '/' },
  openGraph: {
    title,
    description,
    type: 'website',
    url: '/',
    siteName: 'BMM Parts',
    locale: 'id_ID',
    images: [{ url: '/hero/og-image.jpg', width: 1200, height: 630, alt: 'BMM Parts' }],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: ['/hero/og-image.jpg'],
  },
};

export const viewport: Viewport = {
  themeColor: '#000000',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className={`${archivo.variable} font-sans antialiased`}>{children}</body>
    </html>
  );
}
