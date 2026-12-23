import type { ServiceId } from '../catalog';

/**
 * Centre x, centre y and width, in percent of the stage. `dim` steps back into the dark.
 * `yaw` and `pitch`, in degrees, override the pose the product was photographed in.
 */
export type Spot = {
  x: number;
  y: number;
  w: number;
  z: number;
  dim?: boolean;
  yaw?: number;
  pitch?: number;
};
export type Scene = 'all' | ServiceId;

export type Product = {
  id: string;
  alt: string;
  width: number;
  height: number;
  /** Resting pose of the 3D model, matched to the photo it replaces. */
  yaw: number;
  pitch: number;
  roll?: number;
  spots: Record<Scene, Spot>;
};

export const PRODUCTS: Product[] = [
  {
    id: 'hmi',
    alt: 'Layar HMI industri',
    width: 1300,
    height: 1242,
    yaw: -42,
    pitch: 5,
    spots: {
      all: { x: 72, y: 27, w: 42, z: 1 },
      software: { x: 55, y: 42, w: 64, z: 3, yaw: -32 },
      hardware: { x: 80, y: 22, w: 30, z: 1, dim: true },
      procurement: { x: 50, y: 25, w: 28, z: 1 },
    },
  },
  {
    id: 'sensor',
    alt: 'Sensor fotoelektrik',
    width: 885,
    height: 1300,
    yaw: 0,
    pitch: 14,
    spots: {
      all: { x: 12, y: 21, w: 17, z: 1 },
      software: { x: 8, y: 14, w: 12, z: 1, dim: true },
      hardware: { x: 9, y: 20, w: 16, z: 1, yaw: 12 },
      procurement: { x: 17, y: 75, w: 20, z: 1, yaw: -8 },
    },
  },
  {
    id: 'tubing',
    alt: 'Selang pneumatik dengan push-in fitting',
    width: 1300,
    height: 935,
    yaw: 0,
    pitch: 16,
    spots: {
      all: { x: 90, y: 63, w: 22, z: 1 },
      software: { x: 94, y: 88, w: 15, z: 1, dim: true },
      hardware: { x: 90, y: 54, w: 20, z: 1 },
      procurement: { x: 84, y: 75, w: 29, z: 1, yaw: -10 },
    },
  },
  {
    id: 'plc',
    alt: 'PLC dengan modul I/O pada rel DIN',
    width: 1300,
    height: 1077,
    yaw: 34,
    pitch: 15,
    spots: {
      all: { x: 38, y: 47, w: 58, z: 2 },
      software: { x: 17, y: 80, w: 34, z: 4, yaw: 26 },
      hardware: { x: 45, y: 41, w: 76, z: 2, yaw: 28 },
      procurement: { x: 17, y: 25, w: 31, z: 1 },
    },
  },
  {
    id: 'silinder',
    alt: 'Silinder pneumatik dengan solenoid valve',
    width: 1300,
    height: 973,
    yaw: -33,
    pitch: 20,
    spots: {
      all: { x: 71, y: 79, w: 42, z: 3 },
      software: { x: 78, y: 91, w: 22, z: 1, dim: true },
      hardware: { x: 74, y: 80, w: 44, z: 3, yaw: -26 },
      procurement: { x: 84, y: 25, w: 31, z: 1 },
    },
  },
  {
    id: 'kamera',
    alt: 'Kamera machine vision',
    width: 1300,
    height: 920,
    yaw: -40,
    pitch: 14,
    spots: {
      all: { x: 22, y: 83, w: 31, z: 4 },
      software: { x: 52, y: 91, w: 24, z: 4 },
      hardware: { x: 20, y: 86, w: 30, z: 4, yaw: -48 },
      procurement: { x: 50, y: 75, w: 30, z: 1 },
    },
  },
];
