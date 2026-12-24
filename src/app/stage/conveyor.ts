import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { isBad, smooth, type MachineState } from './machine';
import type { MaterialFactory } from './materials';
import { CAMERA_X, FLOOR, REJECT_X } from './products';

/** Distance between parts, and from the camera to the cylinder. */
const PITCH = REJECT_X - CAMERA_X;
const PART = 0.72;
const BELT = { left: -5.4, right: 16, width: 1.5, thickness: 0.16 };
/** Rejected parts slide down a chute into a bin. */
const EDGE = BELT.width / 2 + 0.12;
const CHUTE = { slope: 0.62, length: 1.3, width: 1.05 };
const BIN = { near: 3.2, far: 2, top: -1.1, width: 1.5 };
const LENS_Y = 1.98;
const SCAN_WIDTH = 1.05;
const SCAN_COLOR = '#2fe6f2';
/** Rod travel that puts the middle of a part just past the edge of the belt. */
export const STROKE = 1.5;
/** Face of the pusher when the rod is in. */
export const PUSHER_REST = -0.52;

export type Conveyor = { update: (state: MachineState) => void };

/** The belt with its parts, the frame everything is mounted on, and the light of the scan. */
export function createConveyor(
  scene: THREE.Scene,
  createMaterial: MaterialFactory,
  cleanups: (() => void)[],
): Conveyor {
  const full = { value: 1 };
  const track = <T extends { dispose: () => void }>(thing: T) => {
    cleanups.push(() => thing.dispose());
    return thing;
  };
  const material = (name: string) => track(createMaterial(name, null, full));
  const aluminium = material('aluminium');
  // Large flat faces: at the products' brightness they would burn out
  aluminium.color.set('#8d9096');
  aluminium.envMapIntensity = 1;
  const black = material('blackSatin');
  const steel = material('steel');
  const orange = material('orange');

  const add = (geometry: THREE.BufferGeometry, surface: THREE.Material, at: number[], parent: THREE.Object3D = scene) => {
    const mesh = new THREE.Mesh(track(geometry), surface);
    mesh.position.set(at[0], at[1], at[2]);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (size: [number, number, number], at: number[], surface: THREE.Material, parent?: THREE.Object3D) =>
    add(new RoundedBoxGeometry(...size, 2, Math.min(0.03, Math.min(...size) / 3)), surface, at, parent);
  /** An upright from the floor, on a foot. */
  const post = (x: number, z: number, top: number, width = 0.2) => {
    box([width, top - FLOOR, width], [x, (top + FLOOR) / 2, z], aluminium);
    box([width * 2, 0.07, width * 2], [x, FLOOR + 0.035, z], black);
  };

  // Light line and field of view, drawn onto whatever passes under the camera
  const light = {
    scanAt: { value: 0 },
    scanOn: { value: 0 },
    scanColor: { value: new THREE.Color(SCAN_COLOR) },
  };
  const scannable = <T extends THREE.MeshPhysicalMaterial>(surface: T) => {
    const compile = surface.onBeforeCompile;
    surface.onBeforeCompile = (shader, renderer) => {
      compile.call(surface, shader, renderer);
      Object.assign(shader.uniforms, light);
      shader.vertexShader = `varying vec3 vCell;\n${shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvCell = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      )}`;
      shader.fragmentShader = `varying vec3 vCell;
uniform float scanAt;
uniform float scanOn;
uniform vec3 scanColor;
${shader.fragmentShader.replace(
  '#include <opaque_fragment>',
  `#include <opaque_fragment>
vec2 field = abs(vCell.xz - vec2(${CAMERA_X.toFixed(3)}, 0.0));
if (max(field.x, field.y) < ${(SCAN_WIDTH / 2).toFixed(3)} && vCell.y > -0.02) {
  float off = abs(vCell.x - scanAt);
  gl_FragColor.rgb += scanColor * scanOn * (0.07 + 1.5 * exp(-off * off * 1800.0) + 0.3 * exp(-off * off * 90.0));
}`,
)}`;
    };
    surface.customProgramCacheKey = () => 'scannable';
    return surface;
  };

  // Belt: a repeating rib shows that it moves
  const ribs = document.createElement('canvas');
  ribs.width = 64;
  ribs.height = 4;
  const context = ribs.getContext('2d')!;
  context.fillStyle = '#4b4f55';
  context.fillRect(0, 0, 64, 4);
  context.fillStyle = '#24262a';
  context.fillRect(0, 0, 7, 4);
  const beltMap = track(new THREE.CanvasTexture(ribs));
  beltMap.colorSpace = THREE.SRGBColorSpace;
  beltMap.wrapS = beltMap.wrapT = THREE.RepeatWrapping;
  beltMap.anisotropy = 16;
  const length = BELT.right - BELT.left;
  const middle = (BELT.right + BELT.left) / 2;
  const ribPitch = PITCH / 10;
  beltMap.repeat.set(length / ribPitch, 1);
  const rubber = scannable(material('blackRubber'));
  rubber.normalMap = null;
  rubber.color.set('#ffffff');
  rubber.map = beltMap;
  const surface = add(new THREE.PlaneGeometry(length, BELT.width), rubber, [middle, 0, 0]);
  surface.rotation.x = -Math.PI / 2;
  surface.castShadow = false;
  box([length, BELT.thickness, BELT.width - 0.02], [middle, -BELT.thickness / 2 - 0.004, 0], black);
  for (const side of [-1, 1]) {
    box([length, 0.3, 0.1], [middle, -0.19, side * (BELT.width / 2 + 0.05)], aluminium);
    box([length, 0.035, 0.012], [middle, -0.19, side * (BELT.width / 2 + 0.102)], black);
    for (const x of [-4.7, -0.3, 4.4, 9]) post(x, side * 0.62, -0.3, 0.18);
  }
  for (const x of [-4.7, -0.3, 4.4, 9]) box([0.14, 0.14, 1.1], [x, -1.4, 0], aluminium);

  // Hood the parts come out of
  const hood = { x: -4.55, width: 1.7, height: 1.35, depth: 1.95 };
  const wall = 0.08;
  box([hood.width, wall, hood.depth], [hood.x, hood.height, 0], black);
  for (const side of [-1, 1])
    box([hood.width, hood.height, wall], [hood.x, hood.height / 2, side * (hood.depth / 2 - wall / 2)], black);
  box([wall, hood.height, hood.depth], [hood.x - hood.width / 2, hood.height / 2, 0], black);
  box([0.05, 0.07, hood.depth + 0.01], [hood.x + hood.width / 2, hood.height, 0], orange);

  // Camera gantry with its signal tower
  post(CAMERA_X, -1.75, 3.75);
  box([0.2, 0.2, 1.3], [CAMERA_X, 3.2, -1.1], aluminium);
  box([0.7, 0.7, 0.06], [CAMERA_X, 3.2, -0.53], black);
  const tower = new THREE.Group();
  tower.position.set(CAMERA_X + 0.45, 3.75, -1.75);
  scene.add(tower);
  box([0.7, 0.08, 0.26], [-0.2, 0, 0], black, tower);
  const lamp = (color: string, y: number) => {
    const glass = track(
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: 0.3 }),
    );
    add(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 32), glass, [0, y, 0], tower);
    return glass;
  };
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 16), steel, [0, 0.12, 0], tower);
  const okLamp = lamp('#0f8a35', 0.3);
  const badLamp = lamp('#b3140c', 0.52);
  add(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 32), black, [0, 0.645, 0], tower);

  // Sensor bracket, reflector and beam
  box([0.5, 0.05, 0.5], [CAMERA_X - 0.2, -0.1, -1.1], steel);
  box([0.24, 0.5, 0.04], [CAMERA_X - 0.2, 0.2, BELT.width / 2 + 0.13], black);
  box([0.18, 0.22, 0.02], [CAMERA_X - 0.2, 0.32, BELT.width / 2 + 0.105], orange);
  const beamMaterial = track(
    new THREE.MeshBasicMaterial({
      color: '#ff3b20',
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const beam = add(new THREE.CylinderGeometry(0.014, 0.014, 1, 8), beamMaterial, [CAMERA_X - 0.2, 0.36, 0]);
  beam.rotation.x = Math.PI / 2;
  beam.castShadow = beam.receiveShadow = false;

  // PLC back panel, HMI stand, cylinder table and tube stand
  box([3.3, 1.95, 0.08], [-4.9, 2.6, -2.92], aluminium);
  for (const x of [-6.1, -3.7]) post(x, -3.06, 3.5);
  post(2.1, -4.3, 3.6, 0.24);
  box([0.9, 0.7, 0.1], [2.1, 3.1, -4.2], black).rotation.y = 0.35;
  box([1.1, 0.1, 2.5], [REJECT_X, -0.09, -2.1], aluminium);
  for (const x of [-0.4, 0.4]) for (const z of [-3.2, -1.1]) post(REJECT_X + x, z, -0.14, 0.14);
  box([1.7, 0.08, 1], [3.9, -0.03, -2.1], aluminium);
  post(3.9, -2.1, -0.07);

  // Chute and bin
  const chute = new THREE.Group();
  chute.position.set(REJECT_X, -0.06, EDGE);
  chute.rotation.x = CHUTE.slope;
  scene.add(chute);
  box([CHUTE.width, 0.04, CHUTE.length], [0, -0.02, CHUTE.length / 2], aluminium, chute);
  for (const side of [-1, 1])
    box([0.04, 0.22, CHUTE.length], [side * (CHUTE.width / 2), 0.07, CHUTE.length / 2], orange, chute);
  const binHeight = BIN.top - FLOOR;
  const binDepth = BIN.near - BIN.far;
  const binY = FLOOR + binHeight / 2;
  for (const z of [BIN.near, BIN.far]) box([BIN.width, binHeight, 0.06], [REJECT_X, binY, z], orange);
  for (const side of [-1, 1])
    box([0.06, binHeight, binDepth], [REJECT_X + (side * BIN.width) / 2, binY, (BIN.near + BIN.far) / 2], orange);
  box([BIN.width, 0.06, binDepth], [REJECT_X, FLOOR + 0.03, (BIN.near + BIN.far) / 2], black);

  // Floor that only shows shadows
  const floor = new THREE.Mesh(
    track(new THREE.PlaneGeometry(60, 60)),
    track(new THREE.ShadowMaterial({ opacity: 0.4 })),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR;
  floor.receiveShadow = true;
  scene.add(floor);

  // Parts: a white housing with an orange cap. The bad ones lack the cap
  const bodyGeometry = track(new RoundedBoxGeometry(PART, PART, PART, 4, 0.06));
  const bandGeometry = track(new THREE.BoxGeometry(PART + 0.006, 0.08, PART + 0.006));
  const capGeometry = track(new THREE.CylinderGeometry(0.23, 0.25, 0.09, 48));
  const holeGeometry = track(new THREE.CircleGeometry(0.25, 48));
  const frameGeometry = track(new THREE.EdgesGeometry(track(new THREE.BoxGeometry(0.86, 0.86, 0.86))));
  const white = scannable(material('whitePlastic'));
  const partOrange = scannable(material('orange'));
  const hole = scannable(material('void'));
  const partBlack = scannable(material('blackSatin'));
  const frames = {
    ok: track(new THREE.LineBasicMaterial({ color: '#35ff70' })),
    reject: track(new THREE.LineBasicMaterial({ color: '#ff3b30' })),
  };
  const parts = Array.from({ length: 9 }, () => {
    const group = new THREE.Group();
    const mesh = (geometry: THREE.BufferGeometry, look: THREE.Material, y: number) => {
      const made = new THREE.Mesh(geometry, look);
      made.position.y = y;
      made.castShadow = made.receiveShadow = true;
      group.add(made);
      return made;
    };
    mesh(bodyGeometry, white, 0);
    mesh(bandGeometry, partBlack, -0.12);
    const cap = mesh(capGeometry, partOrange, PART / 2 + 0.04);
    const missing = mesh(holeGeometry, hole, PART / 2 + 0.003);
    missing.rotation.x = -Math.PI / 2;
    const frame = new THREE.LineSegments(frameGeometry, frames.ok);
    group.add(frame);
    scene.add(group);
    return { group, cap, missing, frame };
  });

  // The camera's field of view, and the fan of light that sweeps through it
  const additive = (opacity: number) =>
    track(
      new THREE.MeshBasicMaterial({
        color: SCAN_COLOR,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
  const viewMaterial = additive(0.07);
  const cone = add(new THREE.ConeGeometry(SCAN_WIDTH / Math.SQRT2, LENS_Y, 4, 1, true), viewMaterial, [
    CAMERA_X,
    LENS_Y / 2,
    0,
  ]);
  cone.rotation.y = Math.PI / 4;
  const fanGeometry = new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, 0, -1, SCAN_WIDTH / 2, 0, -1, -SCAN_WIDTH / 2], 3),
  );
  const fan = add(fanGeometry, additive(0.3), [CAMERA_X, LENS_Y, 0]);
  for (const mesh of [cone, fan]) mesh.castShadow = mesh.receiveShadow = false;

  /** Moves a rejected part: pushed along the belt, down the chute, into the bin. */
  const reject = (group: THREE.Group, rod: number, sincePush: number) => {
    const pushed = Math.max(0, PUSHER_REST + rod * STROKE + PART / 2);
    if (sincePush < 0) {
      group.position.z = pushed;
      return;
    }
    const start = PUSHER_REST + STROKE + PART / 2;
    // Gravity along the chute, starting with the speed the push gave it
    const slid = 0.9 * sincePush + 2.2 * sincePush * sincePush;
    const tilt = smooth(Math.min(1, slid / 0.45)) * CHUTE.slope;
    const on = Math.min(slid, CHUTE.length - 0.1);
    const fallen = Math.max(0, slid - on);
    group.position.z = start + on * Math.cos(CHUTE.slope) + Math.min(0.3, fallen * 0.4);
    group.position.y = PART / 2 - on * Math.sin(CHUTE.slope) - fallen;
    group.rotation.x = tilt;
    // Deep enough behind the bin's wall to be out of sight
    group.visible = group.position.y > FLOOR + 0.1;
  };

  return {
    update(state) {
      const { travel, part: current, verdict, scan, rod, sincePush } = state;
      // Belt and parts move as one: a whole number of ribs passes per pitch
      beltMap.offset.x = (-travel * PITCH) / ribPitch;

      parts.forEach(({ group, cap, missing, frame }, i) => {
        const number = current + 1 - i;
        const ahead = travel - number;
        const bad = isBad(number);
        group.position.set(CAMERA_X + ahead * PITCH, PART / 2, 0);
        group.rotation.x = 0;
        group.visible = ahead < 1.001 || !bad;
        cap.visible = !bad;
        missing.visible = bad;
        const judged = number < current || (number === current && verdict !== null);
        frame.visible = judged && ahead < 1.6;
        frame.material = bad ? frames.reject : frames.ok;
        if (bad && number === current - 1 && ahead > 0.999) reject(group, rod, sincePush);
      });

      const at = CAMERA_X + ((scan ?? 0) - 0.5) * SCAN_WIDTH;
      light.scanAt.value = at;
      light.scanOn.value = scan === null ? 0 : 1;
      cone.visible = fan.visible = scan !== null;
      const lean = Math.atan2(at - CAMERA_X, LENS_Y);
      fan.rotation.z = lean;
      fan.scale.y = LENS_Y / Math.cos(lean);

      // The part cuts the beam short while it stands in front of the sensor
      const blocked = Math.abs(((travel + 0.5) % 1) - 0.5 + 0.2 / PITCH) * PITCH < PART / 2;
      const [from, to] = [-0.9, blocked ? -PART / 2 : BELT.width / 2 + 0.1];
      beam.scale.y = to - from;
      beam.position.z = (from + to) / 2;

      okLamp.emissiveIntensity = verdict === 'ok' ? 1.8 : 0.1;
      badLamp.emissiveIntensity = verdict === 'reject' || rod > 0 ? 1.8 : 0.1;
    },
  };
}
