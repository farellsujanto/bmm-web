import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import './globals.css';

const archivo = Archivo({
  subsets: ['latin'],
  variable: '--font-archivo',
  axes: ['wdth'],
});

const title = 'BMM Parts | Software, Hardware, dan Procurement Otomasi Industri';
const description =
  'Otomasi pabrik satu pintu: program PLC, HMI, dan SCADA, panel kontrol dan pneumatik, serta pengadaan Festo, SMC, Norgren, AirTAC, dan HIKRobot.';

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
    images: [{ url: '/produk/og.jpg', width: 1200, height: 630, alt: 'BMM Parts' }],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: ['/produk/og.jpg'],
  },
};

export const viewport: Viewport = {
  themeColor: '#090a0c',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className={`${archivo.variable} font-sans antialiased`}>{children}</body>
    </html>
  );
}
