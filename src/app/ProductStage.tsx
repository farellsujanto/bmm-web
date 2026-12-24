'use client';

import Image, { type StaticImageData } from 'next/image';
import { useEffect, useRef, useState } from 'react';
import type { ServiceId } from './catalog';
import type { Stage } from './stage/createStage';
import type { Scene } from './stage/products';
import all from './stage/stills/all.webp';
import hardware from './stage/stills/hardware.webp';
import procurement from './stage/stills/procurement.webp';
import software from './stage/stills/software.webp';

/** Imported, not linked from public/, so a new render gets a new URL and no cache keeps the old one. */
const STILLS: Record<Scene, StaticImageData> = { all, software, hardware, procurement };

/**
 * A working 3D inspection cell, framed for the chosen service. A still of the same view shows
 * first, and stays if WebGL is unavailable or the visitor saves data.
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
        if (!abort.signal.aborted) console.warn('3D stage unavailable, showing a still', error);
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
    <div className="stage-light relative -mt-17 min-h-0 flex-1 wide:absolute wide:inset-0 wide:mt-0">
      {/* The still stacks above the canvas even when faded out, so it must not catch the pointer */}
      <div className="pointer-events-none @container-size absolute inset-x-6 top-17 bottom-5 grid place-items-center wide:top-[11svh] wide:right-[calc(3vw+4.5rem)] wide:bottom-[5svh] wide:left-[38%]">
        <div ref={box} className="@container-size relative aspect-[6/5] w-[min(100cqw,120cqh)]">
          {/* Reaches past the box on every side, so the belt can run out of the picture */}
          <Image
            src={STILLS[live ? 'all' : scene]}
            alt="Sel inspeksi otomatis: kamera memindai part di konveyor, lalu silinder pneumatik mendorong part cacat ke bak"
            priority
            sizes="(min-width: 640px) 92vw, 160vw"
            className={`absolute top-[-10%] left-[-20%] h-auto w-[160%] max-w-none [mask-image:linear-gradient(to_right,transparent,#000_8%,#000_80%,transparent)] transition-opacity duration-700 ${live ? 'opacity-0' : ''}`}
          />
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
