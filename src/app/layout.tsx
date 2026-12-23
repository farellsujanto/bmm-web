import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import './globals.css';

const archivo = Archivo({
  subsets: ['latin'],
  variable: '--font-archivo',
  axes: ['wdth'],
});

const title = 'BMM Parts | Supplier Festo, SMC, Norgren, AirTAC, HIKRobot';
const description =
  'Supplier pneumatik dan kamera industri di Indonesia, plus jasa program PLC, HMI, SCADA, dan panel kontrol. Kirim part number via WhatsApp untuk cek harga dan stok.';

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
