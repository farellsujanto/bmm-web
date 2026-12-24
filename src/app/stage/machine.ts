/**
 * The inspection cell's cycle, as a pure function of time. The belt moves one pitch and stops.
 * At each stop the sensor sees a part, the PLC triggers the camera, the camera scans and answers,
 * and the HMI shows the verdict. A bad part is pushed off the belt at the next stop.
 */

/** Seconds per stop, including the belt's move to it. Every other part is bad. */
const STEP = 4.4;
/** How much of a cable a passing signal lights up. */
const TRAIL = 0.35;

const MOVED = 1.2;
const SCAN = { start: 2.3, end: 3.3 };
const VERDICT = 3.7;
const PUSH = { start: 1.4, out: 1.75, back: 2.25, end: 2.9 };

/** Lit stretch of a line, 0 at its `from` end. `tail` may lie past `head`: the signal runs back. */
export type Span = { tail: number; head: number };
export type LineId = 'sensor' | 'camera' | 'hmi' | 'valve' | 'airOut' | 'airBack';
export type Verdict = 'ok' | 'reject' | null;

export type MachineState = {
  lines: Record<LineId, Span>;
  /** Belt travel in pitches: part `n` is under the camera when this equals `n`. */
  travel: number;
  /** The part under the camera, or on its way there. */
  part: number;
  /** Glow of the indicators, 0 to 1. */
  sensor: number;
  camera: number;
  plc: number;
  /** How far the camera's light line has crossed the part, or null when it is off. */
  scan: number | null;
  /** Verdict on `part`, once the camera has answered. */
  verdict: Verdict;
  /** Piston rod, 0 retracted to 1 extended. */
  rod: number;
  /** Seconds since the rod reached full stroke during this stop; negative before that. */
  sincePush: number;
};

const DARK: Span = { tail: 0, head: 0 };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const progress = (t: number, start: number, end: number) => clamp((t - start) / (end - start));
export const smooth = (v: number) => v * v * (3 - 2 * v);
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
  return { tail: progress(t, end - 0.3, end), head: progress(t, start, start + 0.25) };
}

export const isBad = (part: number) => part % 2 === 0;

/** A moment that explains the machine in one picture: a part being scanned, a bad one ahead. */
export const STILL_TIME = STEP * 2 + (SCAN.start + SCAN.end) / 2;

export function machineAt(seconds: number): MachineState {
  const step = Math.floor(seconds / STEP);
  const t = seconds - step * STEP;
  const pushing = isBad(step - 1);
  const push = (span: Span) => (pushing ? span : DARK);
  return {
    lines: {
      sensor: signal(t, MOVED, 1.75),
      camera: t < SCAN.end ? signal(t, 1.8, SCAN.start, true) : signal(t, SCAN.end, VERDICT - 0.1),
      hmi: signal(t, VERDICT - 0.1, 4.2),
      valve: push(signal(t, 0.8, 1.25)),
      airOut: push(pressure(t, 1.2, PUSH.back)),
      airBack: push(pressure(t, PUSH.back, PUSH.end + 0.2)),
    },
    travel: step - 1 + smooth(progress(t, 0, MOVED)),
    part: step,
    sensor: flash(t, MOVED - 0.1, 0.9),
    camera: between(t, SCAN.start, SCAN.end) ? 1 : 0,
    plc: Math.max(
      flash(t, 0.7, 0.5),
      flash(t, 1.7, 0.5),
      flash(t, VERDICT - 0.15, 0.6),
    ),
    scan: between(t, SCAN.start, SCAN.end) ? progress(t, SCAN.start, SCAN.end) : null,
    verdict: t < VERDICT ? null : isBad(step) ? 'reject' : 'ok',
    rod: pushing
      ? smooth(progress(t, PUSH.start, PUSH.out)) - smooth(progress(t, PUSH.back, PUSH.end))
      : 0,
    sincePush: t - PUSH.out,
  };
}
