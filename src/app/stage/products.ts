import type { ServiceId } from '../catalog';

export type Scene = 'all' | ServiceId;
export const SCENES: Scene[] = ['all', 'software', 'hardware', 'procurement'];

export type ProductId = 'hmi' | 'sensor' | 'tubing' | 'plc' | 'silinder' | 'kamera';
type Vec3 = [x: number, y: number, z: number];

/**
 * Where each product is mounted in the inspection cell. The belt runs along +X with its surface
 * at y = 0, and the viewer stands on the +Z side. Angles are in degrees.
 */
export type Product = { id: ProductId; at: Vec3; yaw: number; pitch: number; scale: number };

/** Belt positions: under the camera, and in front of the cylinder. */
export const CAMERA_X = -1.4;
export const REJECT_X = 1.2;
export const FLOOR = -2.05;

export const PRODUCTS: Product[] = [
  { id: 'hmi', at: [2.1, 3.1, -3.8], yaw: 20, pitch: -4, scale: 0.9 },
  // Looks across the belt, towards the viewer
  { id: 'sensor', at: [CAMERA_X - 0.2, 0.36, -1.2], yaw: 50, pitch: 0, scale: 0.6 },
  { id: 'tubing', at: [3.9, 0.7, -2.1], yaw: 10, pitch: 0, scale: 0.5 },
  { id: 'plc', at: [-4.9, 2.6, -2.3], yaw: 0, pitch: 0, scale: 0.55 },
  // Pushes towards the viewer, its rod level with the middle of a part
  { id: 'silinder', at: [REJECT_X, 0.715, -1.91], yaw: -90, pitch: 0, scale: 0.55 },
  // Looks straight down
  { id: 'kamera', at: [CAMERA_X, 2.9, 0], yaw: 0, pitch: 90, scale: 0.45 },
];

/**
 * How a service is framed: the point looked at, the width of the view in world units, where the
 * viewer stands (degrees), and the products that stay fully lit.
 */
export type View = { target: Vec3; width: number; yaw: number; pitch: number; lit: ProductId[] };

export const VIEWS: Record<Scene, View> = {
  all: {
    target: [-0.3, 0.7, -0.9],
    width: 10.4,
    yaw: 30,
    pitch: 20,
    lit: ['hmi', 'sensor', 'tubing', 'plc', 'silinder', 'kamera'],
  },
  software: {
    target: [-0.7, 1.9, -1.9],
    width: 8.8,
    yaw: 20,
    pitch: 13,
    lit: ['hmi', 'plc', 'kamera'],
  },
  hardware: {
    target: [-0.7, 1.1, -1.2],
    width: 9,
    yaw: 36,
    pitch: 18,
    lit: ['sensor', 'plc', 'silinder', 'kamera', 'tubing'],
  },
  procurement: {
    target: [0.8, 0.8, -0.9],
    width: 7.8,
    yaw: 38,
    pitch: 24,
    lit: ['sensor', 'silinder', 'tubing', 'kamera'],
  },
};
