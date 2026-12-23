import * as THREE from 'three';

/** Deterministic noise, so every visit renders the same surface. */
function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function dataTexture(size: number, repeat: number, data: Uint8Array) {
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** The fine spark-eroded grain of moulded plastic, as a normal map. */
function grainTexture() {
  const size = 256;
  const next = random(11);
  const raw = Float32Array.from({ length: size * size }, next);
  const at = (h: Float32Array, x: number, y: number) =>
    h[((y + size) % size) * size + ((x + size) % size)];
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += at(raw, x + i, y + j);
      height[y * size + x] = sum / 9;
    }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(height, x - 1, y) - at(height, x + 1, y)) * 1.6;
      const dy = (at(height, x, y - 1) - at(height, x, y + 1)) * 1.6;
      const length = Math.hypot(dx, dy, 1);
      data.set(
        [dx / length, dy / length, 1 / length].map((v) => (v * 0.5 + 0.5) * 255).concat(255),
        (y * size + x) * 4,
      );
    }
  return dataTexture(size, 6, data);
}

/** Streaks along U: roughness of brushed aluminium. */
function brushedTexture() {
  const size = 512;
  const next = random(5);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const line = next();
    let drift = next();
    for (let x = 0; x < size; x++) {
      drift += (next() - 0.5) * 0.12;
      drift = Math.min(1, Math.max(0, drift));
      const v = 150 + 70 * line + 35 * drift;
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  return dataTexture(size, 0.7, data);
}

export type MaterialFactory = ReturnType<typeof createMaterialFactory>;

/** Materials by the names the Blender script gives them. */
export function createMaterialFactory(envMap: THREE.Texture, screen: THREE.Texture) {
  const grain = grainTexture();
  const brushed = brushedTexture();
  const plastic = (
    color: string,
    roughness: number,
    depth: number,
    more: THREE.MeshPhysicalMaterialParameters = {},
  ) => ({
    color,
    roughness,
    normalMap: grain,
    normalScale: new THREE.Vector2(depth, depth),
    ...more,
  });
  // Glass adds its reflections at full strength; `opacity` only holds back what is behind it.
  const glass = (
    color: string,
    opacity: number,
    more: THREE.MeshPhysicalMaterialParameters = {},
  ) => ({
    color,
    opacity,
    roughness: 0.06,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    ...more,
  });

  const library: Record<string, THREE.MeshPhysicalMaterialParameters> = {
    blackPlastic: plastic('#121315', 0.47, 0.18),
    blackSatin: plastic('#0e0f10', 0.34, 0.08),
    blackRubber: plastic('#121214', 0.5, 0.2),
    whitePlastic: plastic('#cdcdcb', 0.42, 0.1),
    orange: plastic('#e85408', 0.4, 0.08, { envMapIntensity: 0.75 }),
    aluminium: {
      color: '#dcdde0',
      metalness: 1,
      roughness: 0.52,
      envMapIntensity: 1.7,
      roughnessMap: brushed,
      bumpMap: brushed,
      bumpScale: 0.25,
      anisotropy: 0.6,
    },
    steel: { color: '#d3d0cb', metalness: 1, roughness: 0.17 },
    steelDark: { color: '#77756f', metalness: 1, roughness: 0.35 },
    gold: { color: '#e0a63f', metalness: 1, roughness: 0.25 },
    void: { color: '#040405', roughness: 0.85 },
    led: { color: '#5a1a02', emissive: '#ff4a08', emissiveIntensity: 0.95 },
    ledGreen: { color: '#1c4a24', emissive: '#27d653', emissiveIntensity: 0.7 },
    screen: {
      color: '#000',
      roughness: 0.09,
      emissive: '#fff',
      emissiveMap: screen,
      emissiveIntensity: 1,
      envMapIntensity: 0.12,
    },
    amberGlass: glass('#2b0c01', 0.8, { emissive: '#ff4a08', emissiveIntensity: 0 }),
    lensFront: glass('#000', 0.08, { specularColor: '#b9a4ff', roughness: 0.02 }),
    lensMid: glass('#7a3f9c', 0.55, { metalness: 1, roughness: 0.05 }),
    lensInner: glass('#1d6f86', 0.7, { metalness: 1, roughness: 0.04 }),
    tubeClear: glass('#2a2c2f', 0.42),
    tubeCore: { color: '#4b4e52', roughness: 0.3 },
    tubeWhite: { color: '#dcdddd', roughness: 0.24 },
    tubeBlack: { color: '#0d0e0f', roughness: 0.27 },
    tubeOrange: { color: '#e85408', roughness: 0.24, envMapIntensity: 0.8 },
  };

  /** One set per product: each has its own baked occlusion and its own brightness. */
  return (name: string, aoMap: THREE.Texture | null, brightness: { value: number }) => {
    const parameters = library[name];
    if (!parameters) throw new Error(`Unknown material: ${name}`);
    const material = new THREE.MeshPhysicalMaterial({ envMap, ...parameters });
    if (!parameters.transparent) material.aoMap = aoMap;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.brightness = brightness;
      shader.fragmentShader = `uniform float brightness;\n${shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        '#include <opaque_fragment>\ngl_FragColor.rgb *= brightness;',
      )}`;
    };
    return material;
  };
}

/** A dark photo studio: softboxes that draw long, clean highlights along every edge. */
export function createStudio(renderer: THREE.WebGLRenderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0.13, 0.13, 0.14);
  // Bright in the middle, falling off to the rim, like light through a diffuser: flat faces
  // then pick up a gradient instead of one even tone
  const falloff = document.createElement('canvas');
  falloff.width = falloff.height = 128;
  const context = falloff.getContext('2d')!;
  const gradient = context.createRadialGradient(64, 64, 8, 64, 64, 90);
  gradient.addColorStop(0, '#fff');
  gradient.addColorStop(0.55, '#999');
  gradient.addColorStop(1, '#111');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const diffuser = new THREE.CanvasTexture(falloff);
  const softbox = (
    intensity: number,
    [w, h]: [number, number],
    position: [number, number, number],
    tint = '#ffffff',
  ) => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: diffuser });
    material.color.set(tint).multiplyScalar(intensity);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  };
  softbox(11, [10, 6], [-1, 9, 3]); // overhead key
  softbox(12, [5, 10], [-9, 2, 3]); // left strip
  softbox(14, [2.4, 10], [9, 2, 1], '#fbfcff'); // right rim
  softbox(4, [9, 6], [3, 5, 9]); // front fill
  softbox(3, [10, 1.2], [0, 4, -9], '#dfe7ff'); // back edge
  softbox(0.5, [10, 10], [0, -9, 2], '#b9c4dc'); // floor bounce

  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(studio, 0.012);
  generator.dispose();
  diffuser.dispose();
  studio.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      o.material.dispose();
    }
  });
  return target.texture;
}
