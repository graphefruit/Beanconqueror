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

/**
 * Key 220 with value 0 over the socket (YOUmod from Power rev 156, which
 * takes it at once, never toggling), 245 (YOUmod weight stop, its fallback),
 * cmd 3 (YOUmod stop) or key 220 (the YOU button).
 */
export type SanremoStopRoute =
  'youmodWsStop' | 'youmodWeightStop' | 'youmodStop' | 'key220';

/**
 * A YOUmod from rev 156 stops over the socket; one with an older or not yet
 * reported revision (the tags pause during a shot) with cmd 3, which every
 * YOUmod knows. On the standard firmware keyTea is the tea dose. Key 220
 * toggles the program of its id there and could start P1 again for a slot
 * shot, so a slot shot stops with cmd 3 while YOUmod is not seen: it was
 * started with cmd 2 on the same machine.
 */
export function sanremoStopRoute(input: {
  readonly youmodDetected: boolean;
  /** Power rev 156 or newer reported on this connection. */
  readonly wifiStop: boolean;
  readonly reference: SanremoShotReference;
}): SanremoStopRoute {
  if (input.youmodDetected) {
    return input.wifiStop ? 'youmodWsStop' : 'youmodStop';
  }
  return input.reference.kind === 'slot' ? 'youmodStop' : 'key220';
}

/** The second stop: 245 after the socket, which goes another way into the machine. */
export function sanremoResendRoute(route: SanremoStopRoute): SanremoStopRoute {
  return route === 'youmodWsStop' ? 'youmodWeightStop' : route;
}

/**
 * The stop over the socket. Its id is the running program; a slot shot may
 * report none, and YOUmod stops any shot with P1.
 */
export function sanremoStopFrame(groupStatus: number): {
  key: 220;
  id: number;
  value: 0;
} {
  return {
    key: 220,
    id: groupStatus >= 1 && groupStatus <= 4 ? groupStatus : 1,
    value: 0,
  };
}
