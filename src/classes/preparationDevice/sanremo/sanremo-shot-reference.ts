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

export type SanremoStopRoute = 'youmodStop' | 'key220';

/**
 * The custom firmware stops with cmd 3, which never toggles. Key 220 toggles
 * the program of its id and could start P1 again for a slot shot, so a slot
 * shot always stops with cmd 3: it was started with cmd 2 on the same machine.
 */
export function sanremoStopRoute(input: {
  readonly youmodDetected: boolean;
  readonly reference: SanremoShotReference;
}): SanremoStopRoute {
  return input.youmodDetected || input.reference.kind === 'slot'
    ? 'youmodStop'
    : 'key220';
}
