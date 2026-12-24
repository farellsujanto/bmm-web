import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCables } from './cables';
import { createConveyor, PUSHER_REST, STROKE } from './conveyor';
import { machineAt, STILL_TIME, type MachineState } from './machine';
import { createMaterialFactory, createStudio } from './materials';
import { PRODUCTS, VIEWS, type ProductId, type Scene, type View } from './products';
import { createScreen } from './screen';

const FOV = 24;
const DIMMED = 0.35;
const RAD = Math.PI / 180;
/** The piston rod in the cylinder model: axis height, radius, where it leaves the cap, its tip. */
const ROD = { y: -0.664, radius: 0.165, start: 1.77, tip: 2.32 };

type Actor = {
  id: ProductId;
  group: THREE.Group;
  brightness: { value: number };
  materials: Map<string, THREE.MeshPhysicalMaterial>;
};

export type Stage = { setScene: (scene: Scene) => void; dispose: () => void };

/** Drops every face with a corner that is not in `keep`, which has one entry per vertex. */
function keepFaces(geometry: THREE.BufferGeometry, keep: boolean[]) {
  const index = geometry.index!;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (face.every((v) => keep[v])) kept.push(...face);
  }
  geometry.setIndex(kept);
}

/** The sensor model holds three sensors. Keeps the square one, which looks across the belt. */
function keepSquareSensor(model: THREE.Object3D) {
  model.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  // The sensor's own box: its centre in the model, and its turn about the upright axis
  const centre = new THREE.Vector3(0.395, 0.02, 0.05);
  const upright = new THREE.Vector3(0, 1, 0);
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const position = o.geometry.getAttribute('position');
    const inside = Array.from({ length: position.count }, (_, i) => {
      point.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld).sub(centre);
      point.applyAxisAngle(upright, -40 * RAD);
      return point.x > -0.6 && point.x < 0.9 && Math.abs(point.y) < 0.85 && Math.abs(point.z) < 0.45;
    });
    keepFaces(o.geometry, inside);
  });
}

/** Centre line of a tube in the tubing model, run on through its fittings. `k` counts from the top. */
function tubeAxis(k: number) {
  // Same numbers as tubing() in scripts/build_hero_models.py, then moved to the model's centre
  const point = (x: number, y: number, z: number) =>
    new THREE.Vector3(x - 0.035, z - 0.46 * k + 0.806, 0.34 * k - y - 0.814);
  const spread = 1.12 * (1 - k * 0.06) + 0.1;
  const start = point(-spread + k * 0.02, -0.3, -0.28);
  const bend = point(-0.1 + k * 0.1, 0.62, 0.3);
  const end = point(spread + k * 0.02, -0.18, 0.3);
  const beyond = (tip: THREE.Vector3) => tip.clone().sub(bend).setLength(0.9).add(tip);
  return [
    beyond(start),
    ...new THREE.QuadraticBezierCurve3(start, bend, end).getPoints(24),
    beyond(end),
  ];
}

/** The tubing model holds four tubes. Keeps the lower two, which feed the cylinder. */
function keepConnectedTubes(model: THREE.Object3D) {
  model.updateMatrixWorld(true);
  const unused = tubeAxis(1);
  const used = tubeAxis(2);
  const point = new THREE.Vector3();
  const nearest = new THREE.Vector3();
  const segment = new THREE.Line3();
  const distance = (axis: THREE.Vector3[]) => {
    let least = Infinity;
    for (let i = 1; i < axis.length; i++) {
      segment.set(axis[i - 1], axis[i]).closestPointToPoint(point, true, nearest);
      least = Math.min(least, nearest.distanceToSquared(point));
    }
    return least;
  };
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const position = o.geometry.getAttribute('position');
    const index = o.geometry.index!;
    // Neighbouring fittings touch, so each connected piece goes as a whole, by majority
    const parent = Array.from({ length: position.count }, (_, i) => i);
    const root = (v: number) => {
      while (parent[v] !== v) v = parent[v] = parent[parent[v]];
      return v;
    };
    for (let i = 0; i < index.count; i += 3) {
      const first = root(index.getX(i));
      parent[root(index.getX(i + 1))] = first;
      parent[root(index.getX(i + 2))] = first;
    }
    const votes = new Float32Array(position.count);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
      votes[root(i)] += distance(used) < distance(unused) ? 1 : -1;
    }
    keepFaces(
      o.geometry,
      parent.map((_, i) => votes[root(i)] > 0),
    );
  });
}

/**
 * Cuts the piston rod out of the cylinder's steel parts so it can slide, and fits a pusher plate.
 * `stroke` and `plate` (its thickness) are in model units; the shaft is long enough to stay inside
 * the barrel at full stroke. `material` carries no baked
 * occlusion: the shadow of the cap must not travel out with the rod.
 */
function freeRod(
  model: THREE.Object3D,
  steel: THREE.Mesh,
  material: THREE.Material,
  stroke: number,
  plate: number,
) {
  model.updateMatrixWorld(true);
  const position = steel.geometry.getAttribute('position');
  const point = new THREE.Vector3();
  const onRod = Array.from({ length: position.count }, (_, i) => {
    point.fromBufferAttribute(position, i).applyMatrix4(steel.matrixWorld);
    return point.x > ROD.start && Math.hypot(point.y - ROD.y, point.z) < ROD.radius + 0.01;
  });
  const fixed: number[] = [];
  const moving: number[] = [];
  const index = steel.geometry.index!;
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    (face.every((v) => onRod[v]) ? moving : fixed).push(...face);
  }
  const rodGeometry = steel.geometry.clone().setIndex(moving);
  steel.geometry.setIndex(fixed);

  const rod = new THREE.Group();
  model.add(rod);
  const tip = new THREE.Mesh(rodGeometry, material);
  steel.matrixWorld.decompose(tip.position, tip.quaternion, tip.scale);
  const shaftGeometry = new THREE.CylinderGeometry(ROD.radius, ROD.radius, stroke + 0.1, 48, 1, true);
  const shaft = new THREE.Mesh(shaftGeometry, material);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.set(ROD.start + 0.03 - (stroke + 0.1) / 2, ROD.y, 0);
  const plateGeometry = new THREE.BoxGeometry(plate, 0.9, 1.1);
  const pusher = new THREE.Mesh(plateGeometry, material);
  pusher.position.set(ROD.tip + plate / 2, ROD.y, 0);
  for (const mesh of [tip, shaft, pusher]) mesh.castShadow = mesh.receiveShadow = true;
  rod.add(tip, shaft, pusher);
  return {
    rod,
    dispose: () => {
      rodGeometry.dispose();
      shaftGeometry.dispose();
      plateGeometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Renders the inspection cell on `canvas`, framed by `box` (the 6:5 layout box inside it).
 * Rejects when WebGL or a model is unavailable, so the caller can keep showing the photos.
 */
export async function createStage(
  canvas: HTMLCanvasElement,
  box: HTMLElement,
  initial: Scene,
  signal: AbortSignal,
): Promise<Stage> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const cleanups: (() => void)[] = [() => renderer.dispose()];
  const dispose = () => {
    while (cleanups.length) cleanups.pop()!();
  };

  try {
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 120);
    const key = new THREE.DirectionalLight('#fff6ec', 1.5);
    key.position.set(-6, 11, 12);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 5;
    key.shadow.normalBias = 0.03;
    key.shadow.bias = -0.0004;
    Object.assign(key.shadow.camera, { left: -9, right: 11, top: 8, bottom: -9, near: 1, far: 45 });
    scene.add(key);

    const envMap = createStudio(renderer);
    cleanups.push(() => envMap.dispose());

    const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const textures = new THREE.TextureLoader();
    const loadTexture = async (url: string) => {
      const texture = await textures.loadAsync(url);
      texture.flipY = false; // glTF puts the UV origin at the top left
      texture.anisotropy = 8;
      cleanups.push(() => texture.dispose());
      return texture;
    };

    const loaded = await Promise.all(
      PRODUCTS.map((product) =>
        Promise.all([
          product,
          gltf.loadAsync(`/models/${product.id}.glb`),
          loadTexture(`/models/${product.id}-ao.webp`),
        ]),
      ),
    );
    signal.throwIfAborted();
    const screen = createScreen();
    cleanups.push(() => screen.texture.dispose());
    const createMaterial = createMaterialFactory(envMap, screen.texture);
    let rod: THREE.Group | null = null;

    const actors: Actor[] = loaded.map(([product, { scene: model }, aoMap]) => {
      aoMap.channel = 1;
      if (product.id === 'sensor') keepSquareSensor(model);
      if (product.id === 'tubing') keepConnectedTubes(model);
      const brightness = { value: 1 };
      const materials: Actor['materials'] = new Map();
      let steel: THREE.Mesh | null = null;
      model.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const name = (o.material as THREE.Material).name;
        const material = createMaterial(name, aoMap, brightness);
        o.material = material;
        materials.set(name, material);
        if (name === 'steel') steel = o;
        o.castShadow = o.receiveShadow = !material.transparent;
        cleanups.push(() => {
          o.geometry.dispose();
          material.dispose();
        });
      });
      const group = new THREE.Group();
      group.position.set(...product.at);
      group.rotation.set(product.pitch * RAD, product.yaw * RAD, 0, 'YXZ');
      group.scale.setScalar(product.scale);
      group.add(model);
      scene.add(group);
      if (product.id === 'silinder' && steel) {
        const plate = (PUSHER_REST - product.at[2]) / product.scale - ROD.tip;
        const bare = createMaterial('steel', null, brightness);
        const freed = freeRod(model, steel, bare, STROKE / product.scale, plate);
        rod = freed.rod;
        cleanups.push(freed.dispose);
      }
      group.updateMatrixWorld(true);
      return { id: product.id, group, brightness, materials };
    });

    const holders = new Map(actors.map((actor) => [actor.id, actor]));
    const cables = createCables(scene, holders, envMap, cleanups);
    const conveyor = createConveyor(scene, createMaterial, cleanups);
    const rodStroke = STROKE / holders.get('silinder')!.group.scale.x;

    /** Lights an indicator: `rest` is its steady glow, `signal` adds up to `peak`. */
    const indicate = (id: ProductId, name: string, rest: number, peak: number, signal: number) => {
      const material = holders.get(id)?.materials.get(name);
      if (material) material.emissiveIntensity = rest + peak * signal;
    };
    const showMachine = (state: MachineState) => {
      indicate('sensor', 'amberGlass', 0, 1.6, state.sensor);
      indicate('kamera', 'led', 0.95, 5, state.camera);
      indicate('plc', 'ledGreen', 0.7, 3, state.plc);
      if (rod) rod.position.x = state.rod * rodStroke;
      screen.show(state);
      conveyor.update(state);
      cables.update(state.lines);
    };

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = new THREE.Vector2();
    const lean = new THREE.Vector2();
    let current = initial;
    /** Eases towards the framing of the current scene. */
    const now: Omit<View, 'lit'> = structuredClone(VIEWS[initial]);
    /** Extra orbit from dragging; springs back once released. */
    const spin = { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0 };
    let dragged: { id: number; x: number; y: number } | null = null;
    let aspect = 1;
    let last = 0;
    let machineTime = STILL_TIME;
    let frame = 0;
    let onScreen = true;

    const resize = () => {
      const outer = canvas.getBoundingClientRect();
      const inner = box.getBoundingClientRect();
      if (!outer.width || !outer.height || !inner.width) return;
      // Aim the camera at the layout box, not the canvas centre
      aspect = camera.aspect = inner.width / inner.height;
      camera.setViewOffset(
        inner.width,
        inner.height,
        outer.left - inner.left,
        outer.top - inner.top,
        outer.width,
        outer.height,
      );
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(outer.width, outer.height, false);
      requestRender();
    };

    const target = new THREE.Vector3();
    const aim = () => {
      const yaw = now.yaw * RAD - spin.yaw - lean.x * 0.08;
      const pitch = THREE.MathUtils.clamp(now.pitch * RAD + spin.pitch + lean.y * 0.04, 0.05, 1.2);
      const distance = now.width / aspect / 2 / Math.tan((FOV / 2) * RAD);
      target.set(...now.target);
      camera.position
        .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
        .multiplyScalar(distance)
        .add(target);
      camera.lookAt(target);
    };

    const render = (ms: number) => {
      frame = 0;
      const time = ms / 1000;
      const dt = Math.min(0.05, Math.max(0, time - last));
      last = time;
      const still = reducedMotion.matches;
      const ease = still ? 1 : 1 - Math.exp(-dt * 4);
      if (still) lean.set(0, 0);
      else lean.lerp(pointer, 1 - Math.exp(-dt * 3));

      const view = VIEWS[current];
      for (const k of ['width', 'yaw', 'pitch'] as const) now[k] += (view[k] - now[k]) * ease;
      view.target.forEach((v, i) => (now.target[i] += (v - now.target[i]) * ease));
      for (const { id, brightness } of actors)
        brightness.value += ((view.lit.includes(id) ? 1 : DIMMED) - brightness.value) * ease;

      if (!dragged) {
        if (still) spin.yaw = spin.pitch = spin.vYaw = spin.vPitch = 0;
        // Critically damped spring back to the resting view
        spin.vYaw += (-spin.yaw * 5 - spin.vYaw * 4.5) * dt;
        spin.vPitch += (-spin.pitch * 5 - spin.vPitch * 4.5) * dt;
        spin.yaw += spin.vYaw * dt;
        spin.pitch += spin.vPitch * dt;
      }
      aim();
      // Counts drawn time only, so the cycle resumes where it was after leaving the tab
      if (!still) machineTime += dt;
      showMachine(machineAt(still ? STILL_TIME : machineTime));
      renderer.render(scene, camera);
      if (!still) requestRender();
    };

    const requestRender = () => {
      if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(render);
    };

    const events = new AbortController();
    cleanups.push(() => events.abort());
    const on = { signal: events.signal };
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (dragged) return;
        dragged = { id: event.pointerId, x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
        canvas.style.cursor = 'grabbing';
      },
      on,
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (dragged?.id !== event.pointerId) return;
        const { clamp } = THREE.MathUtils;
        // Far enough to look around the cell, not behind its panels
        spin.yaw = clamp(spin.yaw + (event.clientX - dragged.x) * 0.005, -0.7, 0.9);
        spin.pitch = clamp(spin.pitch + (event.clientY - dragged.y) * 0.004, -0.25, 0.5);
        dragged.x = event.clientX;
        dragged.y = event.clientY;
        requestRender();
      },
      on,
    );
    const release = (event: PointerEvent) => {
      if (dragged?.id !== event.pointerId) return;
      spin.vYaw = spin.vPitch = 0;
      dragged = null;
      canvas.style.cursor = 'grab';
      requestRender();
    };
    canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerup', release, on);
    canvas.addEventListener('pointercancel', release, on);
    window.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType === 'mouse')
          pointer.set((event.clientX / innerWidth) * 2 - 1, (event.clientY / innerHeight) * 2 - 1);
      },
      on,
    );
    document.addEventListener('visibilitychange', requestRender, on);
    reducedMotion.addEventListener('change', requestRender, on);

    const resizes = new ResizeObserver(resize);
    resizes.observe(canvas);
    resizes.observe(box);
    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      requestRender();
    });
    visibility.observe(canvas);
    cleanups.push(() => {
      resizes.disconnect();
      visibility.disconnect();
      cancelAnimationFrame(frame);
    });

    resize();
    aim();
    await renderer.compileAsync(scene, camera);
    signal.throwIfAborted();

    return {
      setScene(next) {
        current = next;
        requestRender();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
