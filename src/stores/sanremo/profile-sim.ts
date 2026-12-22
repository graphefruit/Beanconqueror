import { encodeSanremoProfile, SanremoProfile } from './profile-codec';

/**
 * Preview curve of a profile: a port of the machine's own simulator
 * `lc_v2_sim` (YOUmod display, lib_common.h), so the preview matches the
 * curve on the machine. Integer arithmetic as on the device, checked against
 * its test data: pressure and flow in 0.01, puck conductance in 1/128 falling
 * from 768 to 41 as water passes, flow at most 8 ml/s. At most 300 steps:
 * 0.2 s each up to 60 s, longer ones up to 300 s. Nothing leaves the puck
 * before headspace and coffee are soaked. A ceiling of 3 bar or less is a
 * filter brew, whose bed stays open. The firmware divides towards zero
 * (`Math.trunc`) and shifts int32.
 */

export interface SanremoSimPoint {
  /** 0.1 s since the start. */
  readonly tenths: number;
  /** bar × 100. */
  readonly pressure: number;
  /** ml/s × 100. */
  readonly flow: number;
  /** ml × 100 pumped. */
  readonly volume: number;
  /** g × 100 out of the puck. */
  readonly weight: number;
  /** Stage index from 0. */
  readonly stage: number;
}

const MAX_STEPS = 300;
/** 60 s in 0.1 s, also for a profile without a time limit. */
const SHORT_TENTHS = 600;
const MAX_TENTHS = 3000;
const MAX_FLOW = 800;
/** bar × 100. */
const FILTER_CEILING = 300;
const CONDUCTANCE_FILTER = 1536;
const CONDUCTANCE_START = 768;
const CONDUCTANCE_END = 41;
/** What a pulse stage without own values pours for (0.1 s) and up to (bar × 100). */
const PULSE_POUR = 30;
const PULSE_PRESSURE = 30;
/** "Below" exits wait 0.4 s, so the start of a stage does not end it at once. */
const BELOW_EXIT_DELAY = 4;

interface Sim {
  p: number;
  q: number;
  g: number;
  volume: number;
  puck: number;
  stageVolume: number;
  stagePuck: number;
  stageTime: number;
  entry: number;
}

interface Stage {
  readonly mode: number;
  readonly linear: boolean;
  /** Pulse only, 0.1 s. */
  readonly pause: number;
  readonly target: number;
  readonly ramp: number;
  readonly limit: number;
  readonly exits: readonly (readonly [number, number])[];
}

type ExitTest = (sim: Sim, raw: number) => boolean;

const EXIT_TESTS: Readonly<Record<number, ExitTest>> = {
  1: (sim, raw) => sim.stageTime >= raw,
  2: (sim, raw) => sim.stageVolume >= raw * 10,
  3: (sim, raw) => sim.p >= raw * 10,
  4: (sim, raw) => sim.stageTime >= BELOW_EXIT_DELAY && sim.p <= raw * 10,
  5: (sim, raw) => sim.q >= raw * 10,
  6: (sim, raw) => sim.stageTime >= BELOW_EXIT_DELAY && sim.q <= raw * 10,
  7: (sim, raw) => sim.volume >= raw * 10,
  8: (sim, raw) => sim.stagePuck >= raw * 10,
  9: (sim, raw) => sim.puck >= raw * 10,
};

export function simulateSanremoProfile(
  profile: SanremoProfile,
): SanremoSimPoint[] {
  const pb = encodeSanremoProfile(profile);
  const { pmax, maxVolume, maxTime, finalWeight } = readHeader(pb);
  const step =
    maxTime > SHORT_TENTHS
      ? Math.trunc((maxTime + MAX_STEPS - 1) / MAX_STEPS)
      : 2;
  const filter = pmax <= FILTER_CEILING;
  const soaked = soakVolume(filter, finalWeight, maxVolume);
  const sim = startOf(filter);
  const out: SanremoSimPoint[] = [];
  let index = 0;
  let t10 = 0;
  while (t10 < maxTime && out.length < MAX_STEPS && index < pb[1]) {
    const stage = readStage(pb, index);
    if (sim.stageTime === 0) {
      sim.entry = stage.mode !== 0 ? sim.q : sim.p;
    }
    const command = commandAt(stage, sim);
    if (stage.mode === 0) {
      pressureStep(sim, command, stage.limit, pmax);
    } else {
      flowStep(sim, stage.mode, command, stage.limit, pmax);
    }
    flowThrough(sim, step, soaked, filter);
    t10 += step;
    sim.stageTime += step;
    out.push({
      tenths: t10,
      pressure: sim.p,
      flow: sim.q,
      volume: sim.volume,
      weight: sim.puck,
      stage: index,
    });
    if (
      (maxVolume > 0 && sim.volume >= maxVolume) ||
      (finalWeight > 0 && sim.puck >= finalWeight)
    ) {
      break;
    }
    if (stage.exits.some(([kind, raw]) => EXIT_TESTS[kind]?.(sim, raw))) {
      index++;
      sim.stageTime = 0;
      sim.stageVolume = 0;
      sim.stagePuck = 0;
    }
  }
  return out.length >= 2 ? out : [];
}

/** In the units of the simulator. */
function readHeader(pb: Uint8Array) {
  const u16 = (at: number) => pb[at] | (pb[at + 1] << 8);
  return {
    pmax: clamp(u16(4) * 10, 200, 1200),
    maxVolume: u16(6) * 100,
    maxTime: Math.min(u16(8) || SHORT_TENTHS, MAX_TENTHS),
    finalWeight: u16(34) * 10,
  };
}

function startOf(filter: boolean): Sim {
  return {
    p: 0,
    q: 0,
    g: filter ? CONDUCTANCE_FILTER : CONDUCTANCE_START,
    volume: 0,
    puck: 0,
    stageVolume: 0,
    stagePuck: 0,
    stageTime: 0,
    entry: 0,
  };
}

/** ml × 100 that headspace and coffee take before the first drop, at most half the stop volume. */
function soakVolume(filter: boolean, finalWeight: number, maxVolume: number) {
  const small = finalWeight > 0 && finalWeight <= 2400;
  const volume = filter ? 3000 : small ? 2400 : 3200;
  return maxVolume > 0 ? Math.min(volume, Math.trunc(maxVolume / 2)) : volume;
}

function readStage(pb: Uint8Array, index: number): Stage {
  const qs = 16 + 20 * index;
  const u16 = (at: number) => pb[qs + at] | (pb[qs + at + 1] << 8);
  const mode = pb[qs];
  return {
    mode,
    linear: mode !== 3 && pb[qs + 1] !== 0,
    pause: pb[qs + 1] * 5,
    target: mode === 2 ? u16(2) : u16(2) * 10,
    ramp: u16(4),
    limit: u16(6) * 10,
    exits: [0, 1, 2].map((k) => [pb[qs + 8 + k], u16(12 + 2 * k)] as const),
  };
}

/** A linear stage ramps from its entry value; a step stage jumps; a pulse stage pours and pauses in turn. */
function commandAt(stage: Stage, sim: Sim): number {
  if (stage.mode === 3) {
    const pour = stage.ramp || PULSE_POUR;
    const pouring =
      stage.pause === 0 || sim.stageTime % (pour + stage.pause) < pour;
    return pouring ? stage.target : 0;
  }
  return stage.linear && stage.ramp > 0 && sim.stageTime < stage.ramp
    ? sim.entry +
        Math.trunc(((stage.target - sim.entry) * sim.stageTime) / stage.ramp)
    : stage.target;
}

function pressureStep(sim: Sim, command: number, limit: number, pmax: number) {
  const pc = Math.min(command, pmax);
  const flowLimit = limit > 0 && limit < MAX_FLOW ? limit : MAX_FLOW;
  sim.q = clamp(((sim.g * pc) >> 7) + ((pc - sim.p) << 2), 0, flowLimit);
  sim.p = clamp(
    Math.trunc((((sim.p << 2) + sim.q) << 7) / (512 + sim.g)),
    0,
    pmax,
  );
}

/** Flow (mode 1), duty (mode 2) or pulse (mode 3); duty mixes units against the entry flow, as the firmware does. */
function flowStep(
  sim: Sim,
  mode: number,
  command: number,
  limit: number,
  pmax: number,
) {
  const headroom = sim.p < 1200 ? 1200 - sim.p : 0;
  const qc = clamp(
    mode === 2 ? Math.trunc((((command * headroom) >> 10) * 2) / 3) : command,
    0,
    MAX_FLOW,
  );
  const own = mode === 3 ? limit || PULSE_PRESSURE : limit;
  const pressureLimit = own > 0 && own < pmax ? own : pmax;
  const next = Math.trunc((((sim.p << 2) + qc) << 7) / (512 + sim.g));
  if (next > pressureLimit) {
    sim.q = clamp(
      ((sim.g * pressureLimit) >> 7) + ((pressureLimit - sim.p) << 2),
      0,
      qc,
    );
    sim.p = pressureLimit;
  } else {
    sim.p = next;
    sim.q = qc;
  }
}

/** Water of one step; past soaking it leaves the puck, which closes as it passes. */
function flowThrough(sim: Sim, step: number, soaked: number, filter: boolean) {
  const dv = Math.trunc((sim.q * step) / 10);
  const before = sim.volume;
  sim.volume += dv;
  sim.stageVolume += dv;
  if (sim.volume > soaked) {
    let out = Math.trunc((((sim.g * sim.p) >> 7) * step) / 10);
    if (before < soaked && dv > 0) {
      out = Math.trunc((out * (sim.volume - soaked)) / dv);
    }
    sim.puck += out;
    sim.stagePuck += out;
  }
  if (!filter && sim.g > CONDUCTANCE_END && dv > 0) {
    const dg = ((sim.g - CONDUCTANCE_END) * dv + 512) >> 10;
    sim.g = Math.max(CONDUCTANCE_END, sim.g - (dg !== 0 ? dg : 1));
  }
}

function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}
