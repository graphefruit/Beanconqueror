import type { FormerFormSession } from '../../../brew-session/former-form';
import type { DrawnBrew } from '../brew-brewing-graph/drawn-brew';

/** What the graph of the old form marks as the weight at which its brew stops. */
export function markedStop(
  session: Pick<FormerFormSession, 'isAsStored' | 'mode' | 'parts'>,
): ReturnType<DrawnBrew['stop']> {
  const { machineLink, weightStops } = session.parts;
  return {
    // The stored run kept the stop of its machine, connected now or not.
    machineEnds: session.isAsStored()
      ? undefined
      : !!machineLink.part() &&
        (session.mode.shots === 'series' || weightStops.machineEndsShot()),
    programTarget: weightStops.programWeight,
    webhookTarget: weightStops.webhookWeight,
  };
}
