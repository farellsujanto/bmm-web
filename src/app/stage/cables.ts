import * as THREE from 'three';
import type { LineId, Span } from './machine';
import type { Scene } from './products';

type Shift = [x: number, y: number, z: number];

/** A socket on a product: position and outward direction, in the model's own units. */
type Port = {
  product: string;
  at: [number, number, number];
  out: [number, number, number];
  /** Radius of the cable where it enters. */
  radius: number;
  /** Length of the moulded plug to draw; air tubes push straight into their fitting. */
  plug?: number;
};

type Line = {
  /** The signal it carries; lines that only complete the plumbing have none. */
  id?: LineId;
  from: Port;
  /** `offstage`: runs out of the picture, to the plant's air supply. */
  to: Port | 'offstage';
  color: string;
  glow: string;
  /** Air fills a tube evenly; an electrical signal passes as a comet. */
  air?: boolean;
  /** How far it stands off its ports before turning, as a share of the distance spanned. */
  reach: [number, number];
  /** How far it hangs, as a share of the distance spanned. */
  sag: number;
  /** Shifts of the two bends, in world units, that lead it around products in its way. */
  detour?: Partial<Record<Scene, [Shift, Shift]>>;
};

const ORANGE = '#ff6a1c';
const CYAN = '#2fe6f2';
const AIR = '#8fd0ff';

const LINES: Line[] = [
  {
    id: 'sensor',
    from: { product: 'sensor', at: [-0.535, -1.746, -0.145], out: [0.221, -0.886, -0.407], radius: 0.09, plug: 0.16 },
    to: { product: 'plc', at: [-1.26, 1.29, 0.762], out: [0, 1, 0], radius: 0.05, plug: 0.24 },
    color: '#17181a',
    glow: ORANGE,
    reach: [0.4, 0.5],
    sag: 0.05,
    detour: {
      software: [[0, 0, 0], [0, -2.4, 0]],
      procurement: [[0, 0, -5], [0, 0, -6]],
    },
  },
  {
    id: 'photo',
    from: { product: 'sensor', at: [0.87, -0.4, -0.35], out: [0, -1, 0], radius: 0.09, plug: 0.12 },
    to: { product: 'plc', at: [-1.03, 1.29, 0.762], out: [0, 1, 0], radius: 0.05, plug: 0.24 },
    color: '#17181a',
    glow: ORANGE,
    reach: [0.3, 0.6],
    sag: 0,
    detour: {
      software: [[0, 0, 0], [0, -2.8, 0]],
      procurement: [[0, 0, -5], [0, 0, -6]],
    },
  },
  {
    id: 'camera',
    from: { product: 'kamera', at: [0.45, -0.3, -2], out: [0, 0, -1], radius: 0.075, plug: 0.35 },
    to: { product: 'plc', at: [-0.56, -0.927, 1], out: [0, 0, 1], radius: 0.05, plug: 0.22 },
    color: '#14506a',
    glow: CYAN,
    reach: [0.5, 0.5],
    sag: 0.1,
    detour: {
      software: [[-3, -0.5, -1.5], [0, -0.8, -0.8]],
      procurement: [[-4, 0, -2], [0, -1.2, -1]],
    },
  },
  {
    id: 'hmi',
    from: { product: 'plc', at: [-0.55, 1.29, 0.762], out: [0, 1, 0], radius: 0.05, plug: 0.24 },
    to: { product: 'hmi', at: [-1.43, 0.25, -0.1], out: [-1, 0, 0], radius: 0.06, plug: 0.2 },
    color: '#14506a',
    glow: CYAN,
    reach: [0.5, 0.4],
    sag: 0,
  },
  {
    id: 'valve',
    from: { product: 'plc', at: [1.22, -0.237, 0.96], out: [0, 0, 1], radius: 0.045, plug: 0.12 },
    to: { product: 'silinder', at: [-0.292, 1.12, 0.2], out: [0, 1, 0], radius: 0.05, plug: 0.26 },
    color: '#17181a',
    glow: ORANGE,
    reach: [0.4, 0.5],
    sag: 0,
    detour: {
      software: [[0.5, -1.6, -1], [-1, -4.3, 1]],
      procurement: [[0.4, 3.6, 0], [-1, -0.8, 2.2]],
    },
  },
  {
    id: 'airOut',
    from: { product: 'tubing', at: [-1.42, -1.075, 0.864], out: [-0.729, -0.365, 0.579], radius: 0.12 },
    to: { product: 'silinder', at: [0.338, 1.25, 0.12], out: [0, 1, 0], radius: 0.093 },
    color: '#e85408',
    glow: '#ff9a4d',
    air: true,
    reach: [0.4, 0.55],
    sag: 0,
    detour: { hardware: [[0.6, 0, 1.5], [0, 0, 0]] },
  },
  {
    id: 'airBack',
    from: { product: 'tubing', at: [-1.507, -0.617, 0.526], out: [-0.725, -0.367, 0.583], radius: 0.12 },
    to: { product: 'silinder', at: [-0.702, 1.22, 0], out: [0, 1, 0], radius: 0.093 },
    color: '#0d0e0f',
    glow: AIR,
    air: true,
    reach: [0.4, 0.5],
    sag: 0,
    detour: { hardware: [[1, 0.5, 3.5], [0, 0, 0.8]] },
  },
  {
    from: { product: 'tubing', at: [1.481, -0.28, 0.8], out: [0.74, 0, 0.673], radius: 0.12 },
    to: 'offstage',
    color: '#e85408',
    glow: AIR,
    reach: [0.2, 0.3],
    sag: 0,
  },
  {
    from: { product: 'tubing', at: [1.558, 0.18, 0.426], out: [0.788, 0, 0.616], radius: 0.12 },
    to: 'offstage',
    color: '#0d0e0f',
    glow: AIR,
    reach: [0.2, 0.3],
    sag: 0,
  },
];

const RINGS = 72;
const SIDES = 12;
/** Spring that lets cables swing behind the products they hang from. */
const STIFFNESS = 70;
const DAMPING = 7;
const UP = new THREE.Vector3(0, 1, 0);

/** What a cable needs to know about the product at its end. */
type Holder = { group: THREE.Group; brightness: { value: number } };

export type Cables = {
  /** Call after the products have moved. With `still`, cables follow without swinging. */
  update: (dt: number, still: boolean, scene: Scene, spans: Record<LineId, Span>) => void;
};

function tubeGeometry() {
  const geometry = new THREE.BufferGeometry();
  const count = (RINGS + 1) * (SIDES + 1);
  const uv = new Float32Array(count * 2);
  const index: number[] = [];
  for (let i = 0; i <= RINGS; i++)
    for (let j = 0; j <= SIDES; j++) {
      const at = i * (SIDES + 1) + j;
      uv.set([i / RINGS, j / SIDES], at * 2);
      if (i < RINGS && j < SIDES)
        index.push(at, at + 1, at + SIDES + 1, at + 1, at + SIDES + 2, at + SIDES + 1);
    }
  for (const name of ['position', 'normal'])
    geometry.setAttribute(
      name,
      new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage),
    );
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

const tangent = new THREE.Vector3();
const side = new THREE.Vector3();
const over = new THREE.Vector3();
const centre = new THREE.Vector3();
const before = new THREE.Vector3();
const after = new THREE.Vector3();
const normal = new THREE.Vector3();

/** Bends the tube along a cubic Bezier, blending the radius from one port to the other. */
function bend(geometry: THREE.BufferGeometry, curve: THREE.CubicBezierCurve3, r0: number, r1: number) {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normals = geometry.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    curve.getPoint(t, centre);
    curve.getPoint(Math.max(0, t - 0.005), before);
    curve.getPoint(Math.min(1, t + 0.005), after);
    tangent.subVectors(after, before).normalize();
    // Carry the previous ring's orientation along, so the tube never twists
    if (i === 0) side.set(Math.abs(tangent.x) < 0.9 ? 1 : 0, Math.abs(tangent.x) < 0.9 ? 0 : 1, 0);
    side.addScaledVector(tangent, -side.dot(tangent)).normalize();
    over.crossVectors(tangent, side);
    const radius = r0 + (r1 - r0) * t;
    for (let j = 0; j <= SIDES; j++) {
      const angle = (j / SIDES) * Math.PI * 2;
      normal.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(over, Math.sin(angle));
      const at = i * (SIDES + 1) + j;
      normals.setXYZ(at, normal.x, normal.y, normal.z);
      position.setXYZ(
        at,
        centre.x + normal.x * radius,
        centre.y + normal.y * radius,
        centre.z + normal.z * radius,
      );
    }
  }
  position.needsUpdate = normals.needsUpdate = true;
}

function cableMaterial(line: Line, envMap: THREE.Texture) {
  const uniforms = {
    brightness: { value: 1 },
    span: { value: new THREE.Vector2() },
    glow: { value: new THREE.Color(line.glow) },
  };
  const material = new THREE.MeshPhysicalMaterial({
    envMap,
    color: line.color,
    roughness: line.to === 'offstage' || line.air ? 0.25 : 0.42,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying float vAlong;\n${shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvAlong = uv.x;',
    )}`;
    // Position within the lit stretch: 0 at its tail, 1 at its head, in either direction
    shader.fragmentShader = `varying float vAlong;
uniform float brightness;
uniform vec2 span;
uniform vec3 glow;
${shader.fragmentShader.replace(
  '#include <opaque_fragment>',
  `#include <opaque_fragment>
float stretch = span.y - span.x;
if (abs(stretch) > 0.0001) {
  float lit = (vAlong - span.x) / stretch;
  if (lit >= 0.0 && lit <= 1.0) gl_FragColor.rgb += glow * ${line.air ? '0.38' : '1.6 * lit * lit'};
}
gl_FragColor.rgb *= brightness;`,
)}`;
  };
  // The two kinds compile to different shaders, which three cannot tell from the parameters
  material.customProgramCacheKey = () => (line.air ? 'cable-air' : 'cable-signal');
  return { material, uniforms };
}

function addPlug(port: Port, holder: Holder, envMap: THREE.Texture, cleanups: (() => void)[]) {
  if (!port.plug) return;
  const r = port.radius;
  const length = port.plug;
  const profile = [
    [0, -0.03],
    [r * 1.9, -0.03],
    [r * 1.9, length * 0.55],
    [r * 1.75, length * 0.62],
    [r * 1.35, length * 0.68],
    [r * 1.2, length],
    [r * 0.9, length],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = new THREE.LatheGeometry(profile, 32);
  const material = new THREE.MeshPhysicalMaterial({ envMap, color: '#1b1c1f', roughness: 0.4 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.brightness = holder.brightness;
    shader.fragmentShader = `uniform float brightness;\n${shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      '#include <opaque_fragment>\ngl_FragColor.rgb *= brightness;',
    )}`;
  };
  material.customProgramCacheKey = () => 'cable-plug';
  const plug = new THREE.Mesh(geometry, material);
  plug.position.set(...port.at);
  plug.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...port.out).normalize());
  plug.castShadow = plug.receiveShadow = true;
  holder.group.add(plug);
  cleanups.push(() => {
    geometry.dispose();
    material.dispose();
  });
}

/** Wires the products together. Both ends stay in their ports however the products move. */
export function createCables(
  scene: THREE.Scene,
  holders: Map<string, Holder>,
  envMap: THREE.Texture,
  cleanups: (() => void)[],
): Cables {
  const holderOf = (port: Port) => {
    const holder = holders.get(port.product);
    if (!holder) throw new Error(`Cable to unknown product: ${port.product}`);
    return holder;
  };

  const cables = LINES.map((line) => {
    const from = holderOf(line.from);
    const to = line.to === 'offstage' ? null : { port: line.to, holder: holderOf(line.to) };
    addPlug(line.from, from, envMap, cleanups);
    if (to) addPlug(to.port, to.holder, envMap, cleanups);
    const geometry = tubeGeometry();
    const { material, uniforms } = cableMaterial(line, envMap);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; // its bounds change every frame
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    cleanups.push(() => {
      geometry.dispose();
      material.dispose();
    });
    return {
      line,
      from,
      to,
      geometry,
      uniforms,
      curve: new THREE.CubicBezierCurve3(),
      /** The two bends of the cable, each on its own spring. */
      bends: [0, 1].map(() => ({ at: new THREE.Vector3(), speed: new THREE.Vector3() })),
      settled: false,
    };
  });

  const out0 = new THREE.Vector3();
  const out1 = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const shift = new THREE.Vector3();

  return {
    update(dt, still, view, spans) {
      for (const cable of cables) {
        const { line, from, to, curve, uniforms } = cable;
        curve.v0.set(...line.from.at).applyMatrix4(from.group.matrixWorld);
        out0.set(...line.from.out).transformDirection(from.group.matrixWorld);
        const r0 = line.from.radius * from.group.scale.x;
        let r1 = r0;
        if (to) {
          curve.v3.set(...to.port.at).applyMatrix4(to.holder.group.matrixWorld);
          out1.set(...to.port.out).transformDirection(to.holder.group.matrixWorld);
          r1 = to.port.radius * to.holder.group.scale.x;
        } else {
          curve.v3.copy(curve.v0).add(goal.set(9, 0.6, -1));
          out1.set(-1, 0, 0);
        }
        const length = curve.v0.distanceTo(curve.v3);
        [curve.v1, curve.v2].forEach((control, i) => {
          goal
            .copy(i ? curve.v3 : curve.v0)
            .addScaledVector(i ? out1 : out0, line.reach[i] * length)
            .addScaledVector(UP, -line.sag * length);
          const detour = line.detour?.[view];
          if (detour) goal.add(shift.set(...detour[i]));
          const { at, speed } = cable.bends[i];
          if (still || !cable.settled) {
            at.copy(goal);
            speed.set(0, 0, 0);
          } else {
            speed.addScaledVector(goal.sub(at), STIFFNESS * dt).multiplyScalar(Math.exp(-DAMPING * dt));
            at.addScaledVector(speed, dt);
          }
          control.copy(at);
        });
        cable.settled = true;
        bend(cable.geometry, curve, r0, r1);

        const span = line.id && spans[line.id];
        uniforms.span.value.set(span ? span.tail : 0, span ? span.head : 0);
        uniforms.brightness.value = to
          ? Math.min(from.brightness.value, to.holder.brightness.value)
          : from.brightness.value;
      }
    },
  };
}
