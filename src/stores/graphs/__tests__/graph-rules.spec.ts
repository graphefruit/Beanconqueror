import { flowProfileFromFile, graphLists } from '../graph-rules';

describe('graphLists', () => {
  // Stored data may lack a name or have no boolean as `finished`.
  const graph = (name: string | undefined, finished: unknown) =>
    ({ name, finished }) as { name: string; finished: boolean };

  it('splits current and archived graphs, each by name in the order of the language', () => {
    const stored = [
      graph('Turbo', false),
      graph('Ölig', false),
      graph('blooming', true),
      graph('Allongé', false),
      graph('Lever', true),
    ];

    const lists = graphLists(stored);

    expect(lists.open.map((entry) => entry.name)).toEqual([
      'Allongé',
      'Ölig',
      'Turbo',
    ]);
    expect(lists.archive.map((entry) => entry.name)).toEqual([
      'blooming',
      'Lever',
    ]);
    expect(stored[0].name).toBe('Turbo');
  });

  it('keeps the stored order of equal names and counts a graph without `finished` as current', () => {
    const first = graph('Same', false);
    const second = graph('Same', undefined);

    const lists = graphLists([first, second]);

    expect(lists.open[0]).toBe(first);
    expect(lists.open[1]).toBe(second);
    expect(lists.archive).toEqual([]);
  });

  it('sorts a graph stored without a name first', () => {
    const lists = graphLists([graph('Turbo', false), graph(undefined, false)]);

    expect(lists.open.map((entry) => entry.name)).toEqual([undefined, 'Turbo']);
  });
});

describe('flowProfileFromFile', () => {
  it('takes the flow data of a brew', () => {
    for (const flow of [
      { weight: [] },
      { pressureFlow: [{}] },
      { temperatureFlow: [] },
    ]) {
      expect(flowProfileFromFile(flow)).toEqual({ flow } as never);
    }
  });

  it('takes a shared graph with its name and note', () => {
    const DATA = { pressureFlow: [] };

    expect(flowProfileFromFile({ NAME: 'Turbo', NOTE: 'Fast', DATA })).toEqual({
      flow: DATA,
      name: 'Turbo',
      note: 'Fast',
    } as never);
    expect(flowProfileFromFile({ NAME: '', DATA })).toEqual({
      flow: DATA,
      name: undefined,
      note: undefined,
    } as never);
  });

  it('takes nothing else', () => {
    for (const data of [
      undefined,
      null,
      'weight',
      {},
      { weight: null },
      { NAME: 'Turbo' },
      { NAME: 7, DATA: 'x' },
      { DATA: {} },
      { DATA: 'weight' },
    ]) {
      expect(flowProfileFromFile(data)).toBeUndefined();
    }
  });
});
