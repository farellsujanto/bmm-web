import Image from 'next/image';
import type { ServiceId } from './catalog';

/** Centre x, centre y and width, in percent of the stage. `dim` steps back into the dark. */
type Spot = { x: number; y: number; w: number; z: number; dim?: boolean };
type Scene = 'all' | ServiceId;

const PRODUCTS: {
  id: string;
  alt: string;
  width: number;
  height: number;
  spots: Record<Scene, Spot>;
}[] = [
  {
    id: 'hmi',
    alt: 'Layar HMI industri',
    width: 1300,
    height: 1242,
    spots: {
      all: { x: 72, y: 27, w: 42, z: 1 },
      software: { x: 54, y: 45, w: 72, z: 3 },
      hardware: { x: 80, y: 22, w: 30, z: 1, dim: true },
      procurement: { x: 50, y: 25, w: 28, z: 1 },
    },
  },
  {
    id: 'sensor',
    alt: 'Sensor fotoelektrik',
    width: 885,
    height: 1300,
    spots: {
      all: { x: 12, y: 21, w: 17, z: 1 },
      software: { x: 8, y: 14, w: 12, z: 1, dim: true },
      hardware: { x: 9, y: 20, w: 16, z: 1 },
      procurement: { x: 17, y: 75, w: 20, z: 1 },
    },
  },
  {
    id: 'tubing',
    alt: 'Selang pneumatik dengan push-in fitting',
    width: 1300,
    height: 935,
    spots: {
      all: { x: 90, y: 63, w: 22, z: 1 },
      software: { x: 94, y: 88, w: 15, z: 1, dim: true },
      hardware: { x: 90, y: 54, w: 20, z: 1 },
      procurement: { x: 84, y: 75, w: 29, z: 1 },
    },
  },
  {
    id: 'plc',
    alt: 'PLC dengan modul I/O pada rel DIN',
    width: 1300,
    height: 1077,
    spots: {
      all: { x: 38, y: 47, w: 58, z: 2 },
      software: { x: 17, y: 80, w: 34, z: 4 },
      hardware: { x: 45, y: 41, w: 76, z: 2 },
      procurement: { x: 17, y: 25, w: 31, z: 1 },
    },
  },
  {
    id: 'silinder',
    alt: 'Silinder pneumatik dengan solenoid valve',
    width: 1300,
    height: 973,
    spots: {
      all: { x: 71, y: 79, w: 42, z: 3 },
      software: { x: 78, y: 91, w: 22, z: 1, dim: true },
      hardware: { x: 74, y: 80, w: 44, z: 3 },
      procurement: { x: 84, y: 25, w: 31, z: 1 },
    },
  },
  {
    id: 'kamera',
    alt: 'Kamera machine vision',
    width: 1300,
    height: 920,
    spots: {
      all: { x: 22, y: 83, w: 31, z: 4 },
      software: { x: 52, y: 91, w: 24, z: 4 },
      hardware: { x: 20, y: 86, w: 30, z: 4 },
      procurement: { x: 50, y: 75, w: 30, z: 1 },
    },
  },
];

/** Product photos that rearrange themselves around the chosen service. */
export function ProductStage({ selected }: { selected: ServiceId | null }) {
  return (
    <div className="stage-light relative min-h-0 flex-1 wide:absolute wide:inset-0">
      <div className="@container-size absolute inset-x-4 inset-y-1 grid place-items-center wide:top-[11svh] wide:right-[calc(3vw+4.5rem)] wide:bottom-[5svh] wide:left-[38%]">
        <div className="@container-size relative aspect-[6/5] w-[min(100cqw,120cqh)]">
          {PRODUCTS.map((product) => {
            const spot = product.spots[selected ?? 'all'];
            const largest = Math.max(...Object.values(product.spots).map((s) => s.w));
            return (
              <Image
                key={product.id}
                src={`/produk/${product.id}.webp`}
                alt={product.alt}
                width={product.width}
                height={product.height}
                priority
                sizes={`(min-width: 640px) ${Math.round(largest * 0.57)}vw, ${largest}vw`}
                className="absolute top-0 left-0 h-auto max-w-none transition-[transform,filter] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  width: `${largest}%`,
                  zIndex: spot.z,
                  filter: spot.dim ? 'brightness(0.4)' : 'brightness(1)',
                  transform: `translate(${spot.x}cqw, ${spot.y}cqh) translate(-50%, -50%) scale(${spot.w / largest})`,
                }}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
