import { EMAIL, PHONE_E164, SERVICES } from './catalog';
import { Hero } from './Hero';

const SITE_URL = 'https://bmmparts.co.id';
const ORGANIZATION_ID = `${SITE_URL}/#organization`;

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': ORGANIZATION_ID,
      name: 'BMM Parts',
      url: SITE_URL,
      description:
        'Software, hardware, dan procurement otomasi industri di Indonesia: PLC, HMI, SCADA, panel kontrol, pneumatik, dan machine vision.',
      image: `${SITE_URL}/produk/og.jpg`,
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
      makesOffer: SERVICES.map(({ name, scope }) => ({
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: `${name} otomasi industri`,
          description: scope,
          areaServed: { '@type': 'Country', name: 'Indonesia' },
        },
      })),
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: 'BMM Parts',
      url: SITE_URL,
      inLanguage: 'id',
      publisher: { '@id': ORGANIZATION_ID },
    },
  ],
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />
      <Hero />
    </>
  );
}
