/**
 * The Sanremo YOU custom firmware (YOUmod) keeps a profile as `profile_t`:
 * 256 bytes little-endian, a 16 byte header and up to 12 stages of 20 bytes,
 * unused stages zero. The flash and shared links hold the packed form, the
 * header and only the used stages. The name is not part of it.
 *
 * Values stay raw (bar × 10, ml/s × 10, 0.1 s, per mille), so a profile
 * survives a round trip byte for byte. Decoding keeps unknown modes and end
 * conditions as they are; the rules report them instead of turning them into
 * "none" and losing an end condition on import.
 */

export const SANREMO_PROFILE_SIZE = 256;
export const SANREMO_HEADER_SIZE = 16;
export const SANREMO_STAGE_SIZE = 20;
export const SANREMO_MAX_STAGES = 12;
export const SANREMO_PROFILE_MAGIC = 0x56;
export const SANREMO_EXITS_PER_STAGE = 3;

export const SANREMO_STAGE_MODE = {
  pressure: 0,
  flow: 1,
  duty: 2,
  pulse: 3,
} as const;

export const SANREMO_EXIT = {
  none: 0,
  /** 0.1 s in the stage. */
  time: 1,
  /** ml × 10 in the stage. */
  stageVolume: 2,
  /** bar × 10. */
  pressureAbove: 3,
  pressureBelow: 4,
  /** ml/s × 10. */
  flowAbove: 5,
  flowBelow: 6,
  /** ml × 10 since the start. */
  totalVolume: 7,
  /** g × 10; needs a scale that streams to the machine. */
  stageWeight: 8,
  totalWeight: 9,
  /** 0.1 s without a change of pressure, the end of a bloom. */
  equilibrium: 10,
} as const;

export interface SanremoProfileExit {
  readonly kind: number;
  readonly raw: number;
}

export interface SanremoProfileStage {
  /** 0 pressure, 1 flow, 2 duty (power), 3 pulse (pours with pauses). */
  readonly mode: number;
  /** 0 step, 1 linear; in a pulse stage the pause in 0.5 s, up to 120. */
  readonly shape: number;
  /** bar × 10, ml/s × 10 (flow and pulse) or per mille, after the mode. */
  readonly target: number;
  /** 0.1 s; in a pulse stage how long it pours (0 = 3 s). */
  readonly ramp: number;
  /** Pressure stage: max flow ml/s × 10 (0 none); otherwise max pressure bar × 10 (0 = ceiling, in a pulse stage 0.3 bar). */
  readonly limit: number;
  /** Up to three, the stage ends when any of them holds. */
  readonly exits: readonly SanremoProfileExit[];
  /** Stage 1: weight lead in 0.1 s; otherwise 0. */
  readonly opt8: number;
  /** Stage 1: final weight g × 10; later stages: own temperature °C × 10 (0 off). */
  readonly opt16: number;
}

export interface SanremoProfile {
  readonly magic: number;
  readonly armed: number;
  readonly kff: number;
  /** Pressure ceiling bar × 10. */
  readonly pmax: number;
  /** Stop volume in ml, 0 off. */
  readonly maxVolume: number;
  /** 0.1 s, 0 off. */
  readonly maxTime: number;
  readonly compliance: number;
  readonly kpP: number;
  readonly kiP: number;
  readonly kpF: number;
  readonly kiF: number;
  readonly stages: readonly SanremoProfileStage[];
}

export type SanremoDecodeError = 'TRUNCATED' | 'NOT_A_PROFILE';

export type SanremoDecodeResult =
  | { readonly ok: true; readonly profile: SanremoProfile }
  | { readonly ok: false; readonly error: SanremoDecodeError };

/** Reads a full image or the packed form; refuses what is no profile instead of guessing. */
export function decodeSanremoProfile(
  bytes: ArrayLike<number>,
): SanremoDecodeResult {
  if (bytes.length < SANREMO_HEADER_SIZE) {
    return { ok: false, error: 'TRUNCATED' };
  }
  const u8 = (at: number) => bytes[at];
  const u16 = (at: number) => bytes[at] | (bytes[at + 1] << 8);
  const count = u8(1);
  if (
    u8(0) !== SANREMO_PROFILE_MAGIC ||
    count < 1 ||
    count > SANREMO_MAX_STAGES
  ) {
    return { ok: false, error: 'NOT_A_PROFILE' };
  }
  if (bytes.length < SANREMO_HEADER_SIZE + count * SANREMO_STAGE_SIZE) {
    return { ok: false, error: 'TRUNCATED' };
  }
  const stages: SanremoProfileStage[] = [];
  for (let s = 0; s < count; s++) {
    const o = SANREMO_HEADER_SIZE + s * SANREMO_STAGE_SIZE;
    const exits: SanremoProfileExit[] = [];
    for (let k = 0; k < SANREMO_EXITS_PER_STAGE; k++) {
      exits.push({ kind: u8(o + 8 + k), raw: u16(o + 12 + 2 * k) });
    }
    stages.push({
      mode: u8(o),
      shape: u8(o + 1),
      target: u16(o + 2),
      ramp: u16(o + 4),
      limit: u16(o + 6),
      exits,
      opt8: u8(o + 11),
      opt16: u16(o + 18),
    });
  }
  return {
    ok: true,
    profile: {
      magic: u8(0),
      armed: u8(2),
      kff: u8(3),
      pmax: u16(4),
      maxVolume: u16(6),
      maxTime: u16(8),
      compliance: u16(10),
      kpP: u8(12),
      kiP: u8(13),
      kpF: u8(14),
      kiF: u8(15),
      stages,
    },
  };
}

/** The full 256 byte image; throws a RangeError for anything that does not fit instead of cutting it. */
export function encodeSanremoProfile(profile: SanremoProfile): Uint8Array {
  if (profile.stages.length > SANREMO_MAX_STAGES) {
    throw new RangeError(`${profile.stages.length} stages`);
  }
  const bytes = new Uint8Array(SANREMO_PROFILE_SIZE);
  const p8 = (at: number, value: number) => {
    bytes[at] = checked(value, 0xff);
  };
  const p16 = (at: number, value: number) => {
    const v = checked(value, 0xffff);
    bytes[at] = v & 0xff;
    bytes[at + 1] = v >> 8;
  };
  p8(0, profile.magic);
  p8(1, profile.stages.length);
  p8(2, profile.armed);
  p8(3, profile.kff);
  p16(4, profile.pmax);
  p16(6, profile.maxVolume);
  p16(8, profile.maxTime);
  p16(10, profile.compliance);
  p8(12, profile.kpP);
  p8(13, profile.kiP);
  p8(14, profile.kpF);
  p8(15, profile.kiF);
  profile.stages.forEach((stage, s) => {
    if (stage.exits.length > SANREMO_EXITS_PER_STAGE) {
      throw new RangeError(`stage ${s + 1}: ${stage.exits.length} exits`);
    }
    const o = SANREMO_HEADER_SIZE + s * SANREMO_STAGE_SIZE;
    p8(o, stage.mode);
    p8(o + 1, stage.shape);
    p16(o + 2, stage.target);
    p16(o + 4, stage.ramp);
    p16(o + 6, stage.limit);
    stage.exits.forEach((exit, k) => {
      p8(o + 8 + k, exit.kind);
      p16(o + 12 + 2 * k, exit.raw);
    });
    p8(o + 11, stage.opt8);
    p16(o + 18, stage.opt16);
  });
  return bytes;
}

/** Header and the used stages, as the flash and shared links hold them. */
export function packSanremoProfile(profile: SanremoProfile): Uint8Array {
  return encodeSanremoProfile(profile).slice(
    0,
    SANREMO_HEADER_SIZE + profile.stages.length * SANREMO_STAGE_SIZE,
  );
}

function checked(value: number, max: number): number {
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new RangeError(`${value} does not fit 0..${max}`);
  }
  return value;
}
