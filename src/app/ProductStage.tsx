'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import type { ServiceId } from './catalog';
import type { Stage } from './stage/createStage';
import { PRODUCTS, type Scene } from './stage/products';

/**
 * 3D products that rearrange themselves around the chosen service. Photos in the same
 * arrangement show first, and stay if WebGL is unavailable or the visitor saves data.
 */
export function ProductStage({ selected }: { selected: ServiceId | null }) {
  const scene: Scene = selected ?? 'all';
  const canvasHost = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const latestScene = useRef(scene);
  const [live, setLive] = useState(false);

  useEffect(() => {
    latestScene.current = scene;
    stage.current?.setScene(scene);
  }, [scene]);

  useEffect(() => {
    const host = canvasHost.current;
    const layout = box.current;
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (!host || !layout || connection?.saveData) return;

    // A canvas cannot get a second context after disposal, so each run makes its own
    const element = document.createElement('canvas');
    element.className = 'block size-full touch-pan-y';
    host.append(element);
    const abort = new AbortController();
    element.addEventListener('webglcontextlost', () => setLive(false), { signal: abort.signal });
    element.addEventListener('webglcontextrestored', () => setLive(true), { signal: abort.signal });

    import('./stage/createStage')
      .then(({ createStage }) => createStage(element, layout, latestScene.current, abort.signal))
      .then((created) => {
        if (abort.signal.aborted) return created.dispose();
        stage.current = created;
        created.setScene(latestScene.current);
        setLive(true);
      })
      .catch((error) => {
        if (!abort.signal.aborted) console.warn('3D stage unavailable, showing photos', error);
      });

    return () => {
      abort.abort();
      stage.current?.dispose();
      stage.current = null;
      element.remove();
      setLive(false);
    };
  }, []);

  return (
    <div className="stage-light relative min-h-0 flex-1 wide:absolute wide:inset-0">
      {/* The photos stack above the canvas even when faded out, so they must not catch the pointer */}
      <div className="pointer-events-none @container-size absolute inset-x-4 inset-y-1 grid place-items-center wide:top-[11svh] wide:right-[calc(3vw+4.5rem)] wide:bottom-[5svh] wide:left-[38%]">
        <div ref={box} className="@container-size relative aspect-[6/5] w-[min(100cqw,120cqh)]">
          {PRODUCTS.map((product) => {
            const spot = product.spots[scene];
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
                className={`absolute top-0 left-0 h-auto max-w-none transition-[transform,filter,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${live ? 'opacity-0' : ''}`}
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
      <div
        ref={canvasHost}
        aria-hidden
        className={`absolute inset-0 transition-opacity duration-700 ${live ? '' : 'pointer-events-none opacity-0'}`}
      />
    </div>
  );
}
