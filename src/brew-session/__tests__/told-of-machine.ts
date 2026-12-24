import type { MachineLinkListener } from '../machine-link';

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
      return Promise.resolve();
    },
    unreachable: (type) => told.push(['unreachable', type]),
    reachable: () => told.push(['reachable']),
    busy: (key) => told.push(['busy', key]),
    notice: (key, tone) => told.push(['notice', key, tone]),
  };
}
