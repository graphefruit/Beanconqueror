/**
 * Which profile a Sanremo shot belongs to. Target, lag, stop and the brew
 * field follow this reference. When BeanConqueror starts a slot of the custom
 * firmware (cmd 2), the machine probably reports a wrong program or none, so
 * a slot started within 6 s before the shot wins over groupStatus (the YOUmod
 * app keeps it as long). Otherwise groupStatus 1–3 is P1–P3 and 4 manual;
 * 0, 5 (rinse) and 6 (paddle) name no program.
 */

export const SANREMO_STARTED_SLOT_MS = 6000;

export type SanremoShotReference =
  | { readonly kind: 'slot'; readonly slot: number }
  | { readonly kind: 'program'; readonly program: number }
  | { readonly kind: 'unknown' };

export function sanremoShotReference(input: {
  /** The last slot BeanConqueror started, with the time of the command. */
  readonly startedSlot?: { readonly slot: number; readonly at: number };
  readonly groupStatus: number;
  /** When the shot was seen starting. */
  readonly shotSeenAt: number;
}): SanremoShotReference {
  const started = input.startedSlot;
  if (
    started &&
    input.shotSeenAt >= started.at &&
    input.shotSeenAt - started.at <= SANREMO_STARTED_SLOT_MS
  ) {
    return { kind: 'slot', slot: started.slot };
  }
  return Number.isInteger(input.groupStatus) &&
    input.groupStatus >= 1 &&
    input.groupStatus <= 4
    ? { kind: 'program', program: input.groupStatus }
    : { kind: 'unknown' };
}

/** 245 (YOUmod weight stop), cmd 3 (YOUmod stop) or key 220 (the YOU button). */
export type SanremoStopRoute = 'youmodWeightStop' | 'youmodStop' | 'key220';

/**
 * YOUmod stops with 245, which never toggles, once it has reported itself on
 * this connection; on the standard firmware keyTea is the tea dose. A YOUmod
 * that ignored 245 stops with cmd 3 at once, not 3 s late. Key 220
 * toggles the program of its id and could start P1 again for a slot shot, so a
 * slot shot stops with cmd 3 while YOUmod is not seen (the tags pause during a
 * shot): it was started with cmd 2 on the same machine.
 */
export function sanremoStopRoute(input: {
  readonly youmodDetected: boolean;
  /** A 245 got through on this machine and the shot ran on: its YOUmod predates 245. */
  readonly weightStopIgnored: boolean;
  readonly reference: SanremoShotReference;
}): SanremoStopRoute {
  if (input.youmodDetected) {
    return input.weightStopIgnored ? 'youmodStop' : 'youmodWeightStop';
  }
  return input.reference.kind === 'slot' ? 'youmodStop' : 'key220';
}

/** The second stop: a YOUmod older than 245 takes only cmd 3. */
export function sanremoResendRoute(route: SanremoStopRoute): SanremoStopRoute {
  return route === 'youmodWeightStop' ? 'youmodStop' : route;
}
