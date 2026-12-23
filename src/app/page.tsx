import { EMAIL, PHONE_E164 } from './catalog';
import { Hero } from './Hero';

const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'BMM Parts',
  url: 'https://bmmparts.co.id',
  description:
    'Software, hardware, dan procurement otomasi industri di Indonesia: PLC, HMI, SCADA, panel kontrol, pneumatik, dan machine vision.',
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

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
      />
      <Hero />
    </>
  );
}
