import { BREW_FORM } from '../brew-modes';
import type { MachineLinkListener, MachineLinkOptions } from '../machine-link';

/** What a link asks a brew that has no machine, but for what a spec is about. */
export function asksBrew(
  differs: Partial<MachineLinkOptions>,
): MachineLinkOptions {
  return {
    connection: () => undefined,
    choice: () => undefined,
    mode: BREW_FORM,
    awaitsShot: () => false,
    records: () => true,
    hasWeighed: () => false,
    cup: () => 0,
    time: () => '0',
    nameOfGeneral: String,
    failed: () => 'failed',
    log: () => undefined,
    ...differs,
  };
}

/** What a brew was told by the link to its machine, in turn: [the kind, its values]. */
export type ToldOfMachine = (readonly [
  keyof MachineLinkListener,
  ...unknown[],
])[];

/** A brew that only notes down what the link to its machine tells it. */
export function notedInto(told: ToldOfMachine): MachineLinkListener {
  return {
    frame: (_machine, frame) => told.push(['frame', frame]),
    shotStarted: (isFirst) => told.push(['shotStarted', isFirst]),
    shotBegins: (wasToCome) => told.push(['shotBegins', wasToCome]),
    profile: (name) => told.push(['profile', name]),
    shotEnded: () => told.push(['shotEnded']),
    /** Ready at once, as on a scale that shows 0 g. */
    startsLate: () => {
      told.push(['startsLate']);
      return Promise.resolve(true);
    },
    unreachable: (type) => told.push(['unreachable', type]),
    reachable: () => told.push(['reachable']),
    lost: () => told.push(['lost']),
    stopTookNothing: () => told.push(['stopTookNothing']),
    busy: (key) => told.push(['busy', key]),
    notice: (key, tone) => told.push(['notice', key, tone]),
  };
}
