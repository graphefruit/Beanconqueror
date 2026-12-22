/**
 * The states a list shows together, as the boxes under "Show" of its sheet
 * tick them: the beans in stock, frozen and archived; the open and the
 * archived brews. At least one state shows; with entries of several states
 * the list groups them, each under a head with its count.
 */

/** The head over the first row of a state, while the list shows several. */
export interface StateHead<S extends string> {
  readonly state: S;
  readonly count: number;
}

/**
 * The states of `chosen` that the list offers, in the order of `order`;
 * `start` when none is left, as the list never shows nothing.
 */
export function shownStates<S extends string>(
  chosen: readonly S[],
  offered: readonly S[],
  order: readonly S[],
  start: readonly S[],
): S[] {
  const kept = order.filter(
    (state) => chosen.includes(state) && offered.includes(state),
  );
  return kept.length > 0 ? kept : [...start];
}

/** Whether `states` are those the list shows by itself; none ticked is the start. */
export function isStartStates<S extends string>(
  states: readonly S[],
  start: readonly S[],
): boolean {
  return (
    states.length === 0 ||
    (states.length === start.length &&
      states.every((state) => start.includes(state)))
  );
}

/** The states without `state`; the start when it was the last one. */
export function withoutState<S extends string>(
  states: readonly S[],
  state: string,
  start: readonly S[],
): S[] {
  const rest = states.filter((one) => one !== state);
  return rest.length > 0 ? rest : [...start];
}

/**
 * The rows of each state in the order of `order`. With rows of more than one
 * state the first row of each carries the head of its state, which counts
 * the rows below it; the rows of one state alone are returned as they are,
 * so a long list is not copied.
 */
export function underStateHeads<
  S extends string,
  R extends { readonly head?: StateHead<S> },
>(groups: Readonly<Record<S, R[]>>, order: readonly S[]): R[] {
  const filled = order.filter((state) => groups[state].length > 0);
  if (filled.length < 2) {
    return filled.length === 1 ? groups[filled[0]] : [];
  }
  const rows: R[] = [];
  for (const state of filled) {
    const group = groups[state];
    rows.push({ ...group[0], head: { state, count: group.length } });
    // One by one: a long list spread into push can overrun the stack.
    for (let at = 1; at < group.length; at++) {
      rows.push(group[at]);
    }
  }
  return rows;
}

/**
 * The words of the head of each state of `rows`: its name, said with the
 * count it shows ("Frozen, 3 beans"); a state without a head counts 0.
 */
export function stateHeadWords<S extends string>(
  rows: readonly { readonly key: string; readonly head?: StateHead<S> }[],
  states: readonly S[],
  name: (state: S) => string,
  counted: (count: number) => string,
): Record<S, { readonly label: string; readonly say: string }> {
  const counts = new Map<S, number>();
  for (const row of rows) {
    if (row.head) {
      counts.set(row.head.state, row.head.count);
    }
  }
  return Object.fromEntries(
    states.map((state) => {
      const label = name(state);
      return [
        state,
        { label, say: `${label}, ${counted(counts.get(state) ?? 0)}` },
      ];
    }),
  ) as Record<S, { readonly label: string; readonly say: string }>;
}
