import * as THREE from 'three';
import type { LineId, Span } from './machine';
import type { ProductId } from './products';

type Vec3 = [x: number, y: number, z: number];

/** A socket on a product: position and outward direction, in the model's own units. */
type Port = {
  product: ProductId;
  at: Vec3;
  out: Vec3;
  /** Radius of the cable where it enters. */
  radius: number;
  /** Length of the moulded plug to draw; air tubes push straight into their fitting. */
  plug?: number;
};

type Line = {
  /** The signal it carries; lines that only complete the plumbing have none. */
  id?: LineId;
  from: Port;
  /** A bare point runs out of the picture, to the plant's air supply. */
  to: Port | Vec3;
  /** Points in the cell that the cable is led through. */
  via: Vec3[];
  color: string;
  glow: string;
  /** Air fills a tube evenly; an electrical signal passes as a comet. */
  air?: boolean;
};

const ORANGE = '#ff6a1c';
const CYAN = '#2fe6f2';
const AIR = '#8fd0ff';
/** How far a cable runs straight out of its socket before it may turn. */
const LEAD = 0.3;

const LINES: Line[] = [
  {
    id: 'sensor',
    from: { product: 'sensor', at: [0.87, -0.4, -0.35], out: [0, -1, 0], radius: 0.09, plug: 0.12 },
    to: { product: 'plc', at: [-0.56, -0.927, 1], out: [0, 0, 1], radius: 0.07, plug: 0.22 },
    via: [[-2.5, -0.35, -1.75], [-4.8, 0.8, -1.6]],
    color: '#17181a',
    glow: ORANGE,
  },
  {
    id: 'camera',
    from: { product: 'kamera', at: [0.45, -0.3, -2], out: [0, 0, -1], radius: 0.075, plug: 0.35 },
    to: { product: 'plc', at: [-1.03, 1.29, 0.762], out: [0, 1, 0], radius: 0.06, plug: 0.24 },
    via: [[-2.4, 4.6, -0.8], [-4.6, 4.4, -1.7]],
    color: '#14506a',
    glow: CYAN,
  },
  {
    id: 'hmi',
    from: { product: 'plc', at: [-0.55, 1.29, 0.762], out: [0, 1, 0], radius: 0.06, plug: 0.24 },
    to: { product: 'hmi', at: [-1.43, 0.25, -0.1], out: [-1, 0, 0], radius: 0.04, plug: 0.2 },
    via: [[-3.6, 4.1, -2.4], [-0.9, 3.8, -3]],
    color: '#14506a',
    glow: CYAN,
  },
  {
    id: 'valve',
    from: { product: 'plc', at: [1.22, -0.237, 0.96], out: [0, 0, 1], radius: 0.06, plug: 0.12 },
    to: { product: 'silinder', at: [-0.292, 1.12, 0.2], out: [0, 1, 0], radius: 0.06, plug: 0.26 },
    via: [[-3, 1.8, -2], [-0.6, 1.9, -2.6]],
    color: '#17181a',
    glow: ORANGE,
  },
  {
    id: 'airOut',
    from: { product: 'tubing', at: [-1.42, -1.075, 0.864], out: [-0.729, -0.365, 0.579], radius: 0.12 },
    to: { product: 'silinder', at: [0.338, 1.25, 0.12], out: [0, 1, 0], radius: 0.12 },
    via: [[2.1, 1.1, -1.3]],
    color: '#e85408',
    glow: '#ff9a4d',
    air: true,
  },
  {
    id: 'airBack',
    from: { product: 'tubing', at: [-1.507, -0.617, 0.526], out: [-0.725, -0.367, 0.583], radius: 0.12 },
    to: { product: 'silinder', at: [-0.702, 1.22, 0], out: [0, 1, 0], radius: 0.12 },
    via: [[2.1, 1.6, -2.1]],
    color: '#0d0e0f',
    glow: AIR,
    air: true,
  },
  {
    from: { product: 'tubing', at: [1.481, -0.28, 0.8], out: [0.74, 0, 0.673], radius: 0.12 },
    to: [16, -0.6, -2.5],
    via: [[7, 0.2, -1.8]],
    color: '#e85408',
    glow: AIR,
  },
  {
    from: { product: 'tubing', at: [1.558, 0.18, 0.426], out: [0.788, 0, 0.616], radius: 0.12 },
    to: [16, -0.3, -2.9],
    via: [[7, 0.5, -2.2]],
    color: '#0d0e0f',
    glow: AIR,
  },
];

const UP = new THREE.Vector3(0, 1, 0);

/** What a cable needs to know about the product at its end. */
type Holder = { group: THREE.Group; brightness: { value: number } };

export type Cables = { update: (spans: Record<LineId, Span>) => void };

function cableMaterial(line: Line, envMap: THREE.Texture) {
  const uniforms = {
    brightness: { value: 1 },
    span: { value: new THREE.Vector2() },
    glow: { value: new THREE.Color(line.glow) },
  };
  const material = new THREE.MeshPhysicalMaterial({
    envMap,
    color: line.color,
    roughness: line.air || !line.id ? 0.25 : 0.42,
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

/** Wires the mounted products together. Their groups must already be in place. */
export function createCables(
  scene: THREE.Scene,
  holders: Map<ProductId, Holder>,
  envMap: THREE.Texture,
  cleanups: (() => void)[],
): Cables {
  /** Where a cable enters the port, and where it may first turn. */
  const connect = (port: Port) => {
    const holder = holders.get(port.product);
    if (!holder) throw new Error(`Cable to unknown product: ${port.product}`);
    addPlug(port, holder, envMap, cleanups);
    const { matrixWorld } = holder.group;
    const end = new THREE.Vector3(...port.at).applyMatrix4(matrixWorld);
    const out = new THREE.Vector3(...port.out).transformDirection(matrixWorld);
    return { holder, end, turn: end.clone().addScaledVector(out, LEAD) };
  };

  const cables = LINES.map((line) => {
    const from = connect(line.from);
    const to = Array.isArray(line.to) ? null : connect(line.to);
    const curve = new THREE.CatmullRomCurve3([
      from.end,
      from.turn,
      ...line.via.map((point) => new THREE.Vector3(...point)),
      ...(to ? [to.turn, to.end] : [new THREE.Vector3(...(line.to as Vec3))]),
    ]);
    const radius = line.from.radius * from.holder.group.scale.x;
    const geometry = new THREE.TubeGeometry(curve, 120, radius, 14);
    const { material, uniforms } = cableMaterial(line, envMap);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    cleanups.push(() => {
      geometry.dispose();
      material.dispose();
    });
    return { line, uniforms, from: from.holder, to: to?.holder ?? from.holder };
  });

  return {
    update(spans) {
      for (const { line, uniforms, from, to } of cables) {
        const span = line.id && spans[line.id];
        uniforms.span.value.set(span ? span.tail : 0, span ? span.head : 0);
        uniforms.brightness.value = Math.min(from.brightness.value, to.brightness.value);
      }
    },
  };
}
