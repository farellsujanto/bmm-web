import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCables } from './cables';
import { IDLE, machineAt, type MachineState } from './machine';
import { createMaterialFactory, createStudio } from './materials';
import { PRODUCTS, type Product, type Scene } from './products';

/** World units across the layout box; a spot's percentages are converted through this. */
const STAGE_WIDTH = 10;
const FOV = 24;
/** Gap between z levels, enough to keep overlapping products from cutting into each other. */
const LEVEL_DEPTH = 2.2;
const DIMMED = 0.3;
const RAD = Math.PI / 180;
/** The piston rod in the cylinder model: axis height, radius, where it leaves the cap, stroke. */
const ROD = { y: -0.664, radius: 0.165, start: 1.77, stroke: 0.62 };

type Pose = { x: number; y: number; w: number; z: number; yaw: number; pitch: number; light: number };

type Actor = {
  product: Product;
  group: THREE.Group;
  /** Projected size at the resting pose, in model units. */
  size: THREE.Vector2;
  centre: THREE.Vector2;
  brightness: { value: number };
  materials: Map<string, THREE.MeshPhysicalMaterial>;
  now: Pose;
  /** Extra turn from dragging; springs back once released. */
  spin: { yaw: number; pitch: number; vYaw: number; vPitch: number };
  /** On-screen bounds in CSS pixels, for picking. */
  rect: { left: number; right: number; top: number; bottom: number };
};

export type Stage = { setScene: (scene: Scene) => void; dispose: () => void };

function poseFor(product: Product, scene: Scene): Pose {
  const spot = product.spots[scene];
  return {
    x: spot.x,
    y: spot.y,
    w: spot.w,
    z: spot.z,
    yaw: (spot.yaw ?? product.yaw) * RAD,
    pitch: (spot.pitch ?? product.pitch) * RAD,
    light: spot.dim ? DIMMED : 1,
  };
}

/** Rendered outline of the model at rest: spots are given as visible width, not model width. */
function measure(model: THREE.Object3D, product: Product) {
  const turn = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(product.pitch * RAD, product.yaw * RAD, (product.roll ?? 0) * RAD),
  );
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const position = o.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++)
      bounds.expandByPoint(
        point.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld).applyMatrix4(turn),
      );
  });
  const size = bounds.getSize(new THREE.Vector3());
  const centre = bounds.getCenter(new THREE.Vector3());
  return { size: new THREE.Vector2(size.x, size.y), centre: new THREE.Vector2(centre.x, centre.y) };
}

/**
 * Cuts the piston rod out of the cylinder's steel parts so it can slide. Returns its handle, with
 * enough extra shaft behind it to stay inside the barrel at full stroke. `material` carries no baked
 * occlusion: the shadow of the cap must not travel out with the rod.
 */
function freeRod(model: THREE.Object3D, steel: THREE.Mesh, material: THREE.Material) {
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
  const shaftGeometry = new THREE.CylinderGeometry(ROD.radius, ROD.radius, 1, 48, 1, true);
  const shaft = new THREE.Mesh(shaftGeometry, material);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.set(ROD.start - 0.47, ROD.y, 0);
  for (const mesh of [tip, shaft]) mesh.castShadow = mesh.receiveShadow = true;
  rod.add(tip, shaft);
  return {
    rod,
    dispose: () => {
      rodGeometry.dispose();
      shaftGeometry.dispose();
      material.dispose();
    },
  };
}

/** The HMI picture, with its lamp panel driven by the machine: one row per step. */
function createScreen(picture: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = 1300;
  canvas.height = 1010;
  const context = canvas.getContext('2d')!;
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  let shown = '';
  const show = (lamps: MachineState['lamps']) => {
    if (shown === lamps.join()) return;
    shown = lamps.join();
    lamps.forEach((lit, row) => {
      for (let column = 0; column < 6; column++) {
        const x = 850 + column * 66;
        const y = 120 + row * 78;
        context.fillStyle = '#0a0d10';
        context.fillRect(x - 20, y - 20, 40, 40);
        context.fillStyle = lit ? '#ffc21f' : '#31363c';
        context.beginPath();
        context.arc(x, y, 17, 0, Math.PI * 2);
        context.fill();
      }
    });
    texture.needsUpdate = true;
  };
  return { texture, show };
}

/**
 * Renders the products on `canvas`, laid out against `box` (the 6:5 layout box inside it).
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
    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 200);
    const key = new THREE.DirectionalLight('#fff6ec', 1.5);
    key.position.set(-6, 11, 12);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 5;
    key.shadow.normalBias = 0.03;
    key.shadow.bias = -0.0004;
    Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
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

    const [picture, ...loaded] = await Promise.all([
      new THREE.ImageLoader().loadAsync('/models/hmi-screen.svg'),
      ...PRODUCTS.map((product) =>
        Promise.all([
          product,
          gltf.loadAsync(`/models/${product.id}.glb`),
          loadTexture(`/models/${product.id}-ao.webp`),
        ]),
      ),
    ]);
    signal.throwIfAborted();
    const screen = createScreen(picture);
    cleanups.push(() => screen.texture.dispose());
    const createMaterial = createMaterialFactory(envMap, screen.texture);
    let rod: THREE.Group | null = null;

    const actors: Actor[] = loaded.map(([product, { scene: model }, aoMap]) => {
      aoMap.channel = 1;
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
      group.rotation.order = 'XYZ';
      group.add(model);
      scene.add(group);
      const outline = measure(model, product);
      if (product.id === 'silinder' && steel) {
        const freed = freeRod(model, steel, createMaterial('steel', null, brightness));
        rod = freed.rod;
        cleanups.push(freed.dispose);
      }
      return {
        product,
        group,
        ...outline,
        brightness,
        materials,
        now: poseFor(product, initial),
        spin: { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0 },
        rect: { left: 0, right: 0, top: 0, bottom: 0 },
      };
    });

    const cables = createCables(
      scene,
      new Map(actors.map((actor) => [actor.product.id, actor])),
      envMap,
      cleanups,
    );

    /** Lights an indicator: `rest` is its steady glow, `signal` adds up to `peak`. */
    const indicate = (id: string, name: string, rest: number, peak: number, signal: number) => {
      const material = actors.find((a) => a.product.id === id)?.materials.get(name);
      if (material) material.emissiveIntensity = rest + peak * signal;
    };
    const showMachine = (state: MachineState) => {
      indicate('sensor', 'amberGlass', 0, 1.6, state.sensor);
      indicate('kamera', 'led', 0.95, 5, state.camera);
      indicate('plc', 'ledGreen', 0.7, 3, state.plc);
      if (rod) rod.position.x = state.rod * ROD.stroke;
      screen.show(state.lamps);
    };

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = new THREE.Vector2();
    const lean = new THREE.Vector2();
    const layout = { width: 1, height: 1, left: 0, top: 0, box: 1, distance: 1 };
    let current = initial;
    let dragged: { actor: Actor; id: number; x: number; y: number } | null = null;
    let last = 0;
    let machineTime = 0;
    let frame = 0;
    let onScreen = true;

    const resize = () => {
      const outer = canvas.getBoundingClientRect();
      const inner = box.getBoundingClientRect();
      if (!outer.width || !outer.height || !inner.width) return;
      layout.width = outer.width;
      layout.height = outer.height;
      layout.left = inner.left - outer.left;
      layout.top = inner.top - outer.top;
      layout.box = inner.width;
      // Aim the camera at the layout box, not the canvas centre, to view the products head-on
      const unit = inner.width / STAGE_WIDTH;
      const boxHeight = inner.height;
      layout.distance = boxHeight / unit / 2 / Math.tan((FOV / 2) * RAD);
      camera.position.z = layout.distance;
      camera.aspect = inner.width / boxHeight;
      camera.setViewOffset(
        inner.width,
        boxHeight,
        -layout.left,
        -layout.top,
        outer.width,
        outer.height,
      );
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(outer.width, outer.height, false);
      requestRender();
    };

    const place = (actor: Actor, time: number) => {
      const { now, group, spin, product } = actor;
      const still = reducedMotion.matches;
      const phase = PRODUCTS.indexOf(product) * 1.7;
      const z = (now.z - 1) * LEVEL_DEPTH;
      // Products on a nearer level shrink to keep the width and position the layout asks for
      const near = (layout.distance - z) / layout.distance;
      const x = (now.x / 100 - 0.5) * STAGE_WIDTH;
      const y = (0.5 - now.y / 100) * STAGE_WIDTH * (5 / 6);
      const scale = ((now.w / 100) * STAGE_WIDTH * near) / actor.size.x;
      const float = still ? 0 : Math.sin(time * 0.7 + phase) * 0.035;
      group.scale.setScalar(scale);
      group.position.set(
        x * near - actor.centre.x * scale,
        (y + float) * near - actor.centre.y * scale,
        z,
      );
      // Off-centre products turn with the line of sight, so all keep their photographed angle
      group.rotation.set(
        now.pitch + Math.atan(y / layout.distance) + spin.pitch + lean.y * 0.07,
        now.yaw -
          Math.atan(x / layout.distance) +
          spin.yaw +
          lean.x * 0.12 +
          (still ? 0 : Math.sin(time * 0.45 + phase) * 0.03),
        (product.roll ?? 0) * RAD,
      );
      actor.brightness.value = now.light;

      const width = (now.w / 100) * layout.box;
      const height = (width * actor.size.y) / actor.size.x;
      const cx = layout.left + (now.x / 100) * layout.box;
      const cy = layout.top + ((now.y / 100) * layout.box * 5) / 6;
      actor.rect = {
        left: cx - width / 2,
        right: cx + width / 2,
        top: cy - height / 2,
        bottom: cy + height / 2,
      };
    };

    const render = (ms: number) => {
      frame = 0;
      const time = ms / 1000;
      const dt = Math.min(0.05, time - last);
      last = time;
      const still = reducedMotion.matches;
      const ease = still ? 1 : 1 - Math.exp(-dt * 5);
      if (still) lean.set(0, 0);
      else lean.lerp(pointer, 1 - Math.exp(-dt * 3));
      for (const actor of actors) {
        const target = poseFor(actor.product, current);
        for (const k of Object.keys(target) as (keyof Pose)[])
          actor.now[k] += (target[k] - actor.now[k]) * ease;
        const { spin } = actor;
        if (dragged?.actor !== actor) {
          if (still) spin.yaw = spin.pitch = spin.vYaw = spin.vPitch = 0;
          // Critically damped spring back to the resting pose
          spin.vYaw += (-spin.yaw * 5 - spin.vYaw * 4.5) * dt;
          spin.vPitch += (-spin.pitch * 5 - spin.vPitch * 4.5) * dt;
          spin.yaw += spin.vYaw * dt;
          spin.pitch += spin.vPitch * dt;
        }
        place(actor, time);
        actor.group.updateMatrixWorld();
      }
      // Counts drawn time only, so the cycle resumes where it was after leaving the tab
      machineTime += dt;
      const state = still ? IDLE : machineAt(machineTime);
      showMachine(state);
      cables.update(dt, still, current, state.lines);
      renderer.render(scene, camera);
      if (!still) requestRender();
    };

    const requestRender = () => {
      if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(render);
    };

    const pick = (event: PointerEvent) => {
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      return actors
        .filter(({ rect: r }) => x > r.left && x < r.right && y > r.top && y < r.bottom)
        .sort((a, b) => b.now.z - a.now.z)[0];
    };

    const events = new AbortController();
    cleanups.push(() => events.abort());
    const on = { signal: events.signal };
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        const actor = pick(event);
        if (!actor || dragged) return;
        dragged = { actor, id: event.pointerId, x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
        canvas.style.cursor = 'grabbing';
      },
      on,
    );
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (dragged?.id === event.pointerId) {
          const { spin } = dragged.actor;
          spin.yaw += (event.clientX - dragged.x) * 0.009;
          spin.pitch = THREE.MathUtils.clamp(
            spin.pitch + (event.clientY - dragged.y) * 0.006,
            -0.8,
            0.8,
          );
          dragged.x = event.clientX;
          dragged.y = event.clientY;
          requestRender();
        } else if (!dragged) {
          canvas.style.cursor = pick(event) ? 'grab' : '';
        }
      },
      on,
    );
    const release = (event: PointerEvent) => {
      if (dragged?.id !== event.pointerId) return;
      // Unwind the short way after a full turn
      const { spin } = dragged.actor;
      spin.yaw = Math.atan2(Math.sin(spin.yaw), Math.cos(spin.yaw));
      spin.vYaw = spin.vPitch = 0;
      dragged = null;
      canvas.style.cursor = '';
      requestRender();
    };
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
