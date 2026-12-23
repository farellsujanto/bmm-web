/**
 * The machine cycle the products act out together, as a pure function of time:
 * a sensor sees a part, the PLC triggers the camera, the camera answers, the PLC updates the
 * HMI and switches the valve, air drives the cylinder out, and it returns.
 */

/** Seconds per cycle. */
const CYCLE = 9;
/** How much of a cable a passing signal lights up. */
const TRAIL = 0.35;

/** Lit stretch of a line, 0 at its `from` end. `tail` may lie past `head`: the signal runs back. */
export type Span = { tail: number; head: number };
export type LineId = 'sensor' | 'photo' | 'camera' | 'hmi' | 'valve' | 'airOut' | 'airBack';

export type MachineState = {
  lines: Record<LineId, Span>;
  /** Glow of the indicators, 0 to 1. */
  sensor: number;
  camera: number;
  plc: number;
  /** Piston rod, 0 retracted to 1 extended. */
  rod: number;
  /** Lamp rows lit on the HMI: sensor, camera, valve, cylinder. */
  lamps: [boolean, boolean, boolean, boolean];
};

const DARK: Span = { tail: 0, head: 0 };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const progress = (t: number, start: number, end: number) => clamp((t - start) / (end - start));
const smooth = (v: number) => v * v * (3 - 2 * v);
const between = (t: number, start: number, end: number) => t >= start && t < end;

/** Rises quickly at `start`, then fades. */
const flash = (t: number, start: number, length: number) =>
  between(t, start, start + length) ? Math.min(1, (t - start) * 12) * (1 - (t - start) / length) : 0;

/** A signal crossing the line between two moments. */
function signal(t: number, start: number, end: number, reverse = false): Span {
  if (!between(t, start, end)) return DARK;
  const lead = progress(t, start, end) * (1 + TRAIL);
  const head = clamp(lead);
  const tail = clamp(lead - TRAIL);
  return reverse ? { tail: 1 - tail, head: 1 - head } : { tail, head };
}

/** Air fills the line, holds, then drains the way it went. */
function pressure(t: number, start: number, end: number): Span {
  if (!between(t, start, end)) return DARK;
  return { tail: progress(t, end - 0.5, end), head: progress(t, start, start + 0.5) };
}

export const IDLE: MachineState = {
  lines: {
    sensor: DARK,
    photo: DARK,
    camera: DARK,
    hmi: DARK,
    valve: DARK,
    airOut: DARK,
    airBack: DARK,
  },
  sensor: 0,
  camera: 0,
  plc: 0,
  rod: 0,
  lamps: [false, false, false, false],
};

export function machineAt(seconds: number): MachineState {
  const t = seconds % CYCLE;
  return {
    lines: {
      photo: signal(t, 0.4, 1.3),
      sensor: signal(t, 0.4, 1.3),
      camera: t < 2.2 ? signal(t, 1.3, 2.1, true) : signal(t, 2.5, 3.3),
      hmi: t < 5 ? signal(t, 3.3, 4.1) : signal(t, 7.6, 8.4),
      valve: t < 5 ? signal(t, 3.3, 4.1) : signal(t, 5.6, 6.3),
      airOut: pressure(t, 4.1, 6.3),
      airBack: pressure(t, 6.3, 8.2),
    },
    sensor: flash(t, 0.2, 1.2),
    camera: flash(t, 2.1, 0.8),
    plc: Math.max(flash(t, 1.2, 0.6), flash(t, 3.2, 0.6), flash(t, 5.5, 0.6), flash(t, 7.5, 0.6)),
    rod: smooth(progress(t, 4.5, 5.4)) - smooth(progress(t, 6.7, 7.6)),
    lamps: [between(t, 0.2, 3.3), between(t, 2.1, 5.6), between(t, 4.1, 6.3), between(t, 5.4, 6.7)],
  };
}
