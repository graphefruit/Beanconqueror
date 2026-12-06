/** Rules about the shots of the barista mode, as pure functions of store data. */

/**
 * The shots of the shot list, newest first, as a sorted copy: the stored
 * order stays for every other reader. Shots of the same time keep their
 * stored order.
 */
export function shotsNewestFirst<
  S extends { readonly config: { readonly unix_timestamp: number } },
>(shots: readonly S[]): S[] {
  return [...shots].sort(
    (a, b) => b.config.unix_timestamp - a.config.unix_timestamp,
  );
}

/** Whether a recorded flow profile holds anything worth a file. */
export function hasFlowData(flow: {
  readonly weight: readonly unknown[];
  readonly pressureFlow: readonly unknown[];
  readonly temperatureFlow: readonly unknown[];
}): boolean {
  return (
    flow.weight.length > 0 ||
    flow.pressureFlow.length > 0 ||
    flow.temperatureFlow.length > 0
  );
}

/**
 * Whether the weight stopped the shot: the same frame the lag learns from
 * (`calculateNextResidualLagTime`). Without it the shot was stopped by hand
 * or ended by its program.
 */
export function stoppedByWeight(flow: {
  readonly brewbyweight?: readonly { readonly calc_exceeds_weight: boolean }[];
}): boolean {
  return (
    flow.brewbyweight?.some((frame) => frame.calc_exceeds_weight === true) ??
    false
  );
}

/**
 * Whether one of the shots still points to the flow profile file: a shot
 * stored twice under the same uuid shares its file with its copy.
 */
export function flowProfileInUse(
  shots: readonly { readonly flow_profile: string }[],
  path: string,
): boolean {
  return shots.some((shot) => shot.flow_profile === path);
}
