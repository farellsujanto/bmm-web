import * as THREE from 'three';
import { isBad, type MachineState } from './machine';

const WIDTH = 1300;
const HEIGHT = 1010;
const FONT = 'system-ui, sans-serif';
const GREEN = '#2bd95a';
const RED = '#ff4338';
const CYAN = '#2fe6f2';

/** The HMI picture: what the camera sees, its verdict, and the state of every station. */
export function createScreen() {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;

  const text = (value: string, x: number, y: number, size: number, color: string, weight = 600) => {
    context.font = `${weight} ${size}px ${FONT}`;
    context.fillStyle = color;
    context.fillText(value, x, y);
  };
  const panel = (x: number, y: number, w: number, h: number, color: string) => {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, w, h, 18);
    context.fill();
  };
  const disc = (x: number, y: number, radius: number, color: string) => {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  };

  let shown = '';
  const show = (state: MachineState) => {
    const { part, verdict, scan, rod } = state;
    const line = scan === null ? null : Math.round(scan * 16) / 16;
    const stations: [string, boolean][] = [
      ['Sensor', state.sensor > 0],
      ['Kamera', scan !== null],
      ['PLC', state.plc > 0],
      ['Silinder', rod > 0.05],
    ];
    const next = [part, verdict, line, ...stations.map(([, on]) => on)].join();
    if (shown === next) return;
    shown = next;

    context.fillStyle = '#080c12';
    context.fillRect(0, 0, WIDTH, HEIGHT);
    text('Inspeksi visual', 50, 88, 50, '#fff', 700);

    // Camera picture. It stays dark until the scan, which uncovers it
    const [x, y, size] = [50, 130, 700];
    panel(x, y, size, size, '#141c27');
    const seen = verdict ? 1 : (line ?? 0);
    if (seen > 0) {
      context.save();
      context.beginPath();
      context.rect(x, y, size * seen, size);
      context.clip();
      const middle = [x + size / 2, y + size / 2] as const;
      panel(middle[0] - 230, middle[1] - 230, 460, 460, '#c9ced4');
      disc(...middle, 160, isBad(part) ? '#20262e' : '#f36c21');
      disc(...middle, isBad(part) ? 125 : 60, isBad(part) ? '#0b0f14' : '#ff9a5c');
      context.restore();
    }
    if (line !== null) {
      context.fillStyle = CYAN;
      context.fillRect(x + size * line - 5, y, 10, size);
    }
    const color = verdict === 'ok' ? GREEN : RED;
    if (verdict) {
      context.strokeStyle = color;
      context.lineWidth = 14;
      context.strokeRect(x + 85, y + 85, size - 170, size - 170);
    }

    panel(800, 130, 450, 270, verdict ? color : '#141c27');
    context.textAlign = 'center';
    text(verdict ? (verdict === 'ok' ? 'OK' : 'NG') : '…', 1025, 325, 170, verdict ? '#06100a' : '#5b6878', 800);
    context.textAlign = 'left';

    stations.forEach(([name, on], row) => {
      const at = 490 + row * 104;
      disc(830, at - 17, 24, on ? '#ffc21f' : '#2a333f');
      text(name, 885, at, 50, on ? '#fff' : '#93a0b0');
    });

    text(
      verdict === 'reject' ? 'Tutup hilang, part ditolak' : verdict === 'ok' ? 'Part lolos' : 'Menunggu hasil',
      50,
      925,
      50,
      verdict ? color : '#93a0b0',
    );
    texture.needsUpdate = true;
  };
  return { texture, show };
}
