export const EMAIL = 'info@bmmparts.co.id';
export const PHONE_E164 = '+6285117705110';

export type ServiceId = 'software' | 'hardware' | 'procurement';

export const SERVICES: { id: ServiceId; name: string; scope: string; message: string }[] = [
  {
    id: 'software',
    name: 'Software',
    scope: 'Program PLC, HMI, SCADA, dan machine vision',
    message: 'Halo BMM Parts, saya ingin diskusi software otomasi untuk: ',
  },
  {
    id: 'hardware',
    name: 'Hardware',
    scope: 'Panel kontrol, PLC, drive, pneumatik, dan kamera',
    message: 'Halo BMM Parts, saya butuh hardware otomasi untuk: ',
  },
  {
    id: 'procurement',
    name: 'Procurement',
    scope: 'Festo, SMC, Norgren, AirTAC, dan HIKRobot',
    message: 'Halo BMM Parts, mohon info harga dan stok untuk part number: ',
  },
];

export const GENERAL_MESSAGE = 'Halo BMM Parts, saya ingin diskusi kebutuhan otomasi pabrik: ';

export function whatsappUrl(message: string) {
  return `https://wa.me/${PHONE_E164.slice(1)}?text=${encodeURIComponent(message)}`;
}
