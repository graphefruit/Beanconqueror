import {
  SEARCH_FACETS,
  SearchCandidate,
  searchCandidates,
  SearchFacet,
  SearchNames,
  SearchRow,
  searchSuggestions,
} from '../brew-search-rules';

const names = (entries: Record<string, string>) =>
  new Map(Object.entries(entries));

const NAMES: SearchNames = {
  bean: names({
    b1: 'Kiambu AA',
    b2: 'kiambu aa',
    b3: 'Kiaroma Espresso',
    b4: 'Nakia Washed',
    b5: 'José Natural',
    b6: 'Unused Kenia',
  }),
  method_of_preparation: names({ p1: 'Kalita Wave', p2: 'V60' }),
  mill: names({ m1: 'Kinu M47' }),
};

interface Row {
  at: number;
  bean: string;
  beans?: string[];
  method_of_preparation: string;
  mill: string;
}

function rows(count: number, values: Partial<Row>, at = 1): Row[] {
  return Array.from({ length: count }, () => ({
    at,
    bean: '',
    method_of_preparation: 'p2',
    mill: '',
    ...values,
  }));
}

describe('brew-search-rules', () => {
  const brews = [
    ...rows(118, { bean: 'b1' }, 50),
    ...rows(3, { bean: 'b2' }, 10),
    ...rows(41, { bean: 'b3' }, 60),
    ...rows(8, { bean: 'b4' }),
    ...rows(2, { bean: 'b5' }),
    ...rows(5, { method_of_preparation: 'p1', mill: 'm1' }),
    // A brew of several beans counts for each of them.
    ...rows(1, { bean: 'b3', beans: ['b3', 'b4'] }),
  ];
  const candidates = searchCandidates(brews, NAMES);

  it('counts the brews of a value and merges the same spelling', () => {
    const kiambu = candidates.find((one) => one.label === 'Kiambu AA');
    expect(kiambu).toEqual({
      facet: 'bean',
      label: 'Kiambu AA',
      uuids: ['b1', 'b2'],
      count: 121,
      last: 50,
    });
    expect(candidates.some((one) => one.label === 'kiambu aa')).toBeFalse();
    expect(candidates.find((one) => one.label === 'Nakia Washed')?.count).toBe(
      9,
    );
  });

  it('leaves out a value without a brew', () => {
    expect(candidates.some((one) => one.label === 'Unused Kenia')).toBeFalse();
  });

  it('ranks the start of a word first, then the brews, then the last use', () => {
    expect(
      searchSuggestions(candidates, 'kia').map((one) => one.label),
    ).toEqual(['Kiambu AA', 'Kiaroma Espresso', 'Nakia Washed']);
    // Both start with "k": the one with more brews first.
    expect(searchSuggestions(candidates, 'k').map((one) => one.label)).toEqual([
      'Kiambu AA',
      'Kiaroma Espresso',
      'Kalita Wave',
    ]);
  });

  it('finds inside a word only from three letters on', () => {
    expect(searchSuggestions(candidates, 'ki').map((one) => one.label)).toEqual(
      ['Kiambu AA', 'Kiaroma Espresso', 'Kinu M47'],
    );
    expect(
      searchSuggestions(candidates, 'ia').some(
        (one) => one.label === 'Nakia Washed',
      ),
    ).toBeFalse();
  });

  it('ranks by the last use when the brews are the same', () => {
    const same = searchCandidates(
      [...rows(2, { bean: 'b1' }, 5), ...rows(2, { bean: 'b3' }, 9)],
      NAMES,
    );
    expect(searchSuggestions(same, 'ki').map((one) => one.label)).toEqual([
      'Kiaroma Espresso',
      'Kiambu AA',
    ]);
  });

  it('marks the match in the label, also without accents', () => {
    const [jose] = searchSuggestions(candidates, 'jose');
    expect(jose.label).toBe('José Natural');
    expect(jose.match).toEqual({ start: 0, end: 4 });
    const [nakia] = searchSuggestions(candidates, 'akia');
    expect(nakia.match).toEqual({ start: 1, end: 5 });
  });

  it('folds plain names as a whole, the others character by character, to the same places', () => {
    // Every printable ASCII character, and letters whose lower case another
    // letter changes when folded as a whole (final sigma).
    const plain = Array.from({ length: 95 }, (_, index) =>
      String.fromCharCode(32 + index),
    ).join('');
    const folding = spyOn(String.prototype, 'normalize').and.callThrough();
    const ascii = searchCandidates(rows(1, { bean: 'x' }), {
      ...NAMES,
      bean: names({ x: `Q${plain}` }),
    });
    const [found] = searchSuggestions(ascii, `q${plain}`.slice(0, 40));
    expect(found.match).toEqual({ start: 0, end: 40 });
    for (const char of ['!', '0', 'I', 'Z']) {
      const start = `Q${plain}`.indexOf(char);
      const [inside] = searchSuggestions(
        ascii,
        `Q${plain}`.slice(start, start + 3).toLocaleLowerCase(),
      );
      expect(inside.match)
        .withContext(char)
        .toEqual({ start, end: start + 3 });
    }
    expect(folding).not.toHaveBeenCalled();

    const greek = searchCandidates(rows(1, { bean: 'x' }), {
      ...NAMES,
      bean: names({ x: 'ΟΔΟΣ Café' }),
    });
    // By character the final sigma folds like any other.
    expect(searchSuggestions(greek, 'οδοσ')[0].match).toEqual({
      start: 0,
      end: 4,
    });
    expect(searchSuggestions(greek, 'cafe')[0].match).toEqual({
      start: 5,
      end: 9,
    });
    expect(folding).toHaveBeenCalled();
  });

  it('suggests nothing for an empty search and at most three', () => {
    expect(searchSuggestions(candidates, '  ')).toEqual([]);
    expect(searchSuggestions(candidates, 'k').length).toBe(3);
    expect(searchSuggestions(candidates, 'k', 2).length).toBe(2);
  });

  it('keeps a value of each facet apart', () => {
    const facets = searchSuggestions(
      searchCandidates(
        [...rows(1, { bean: 'b1', mill: 'm1', method_of_preparation: 'p1' })],
        NAMES,
      ),
      'k',
    ).map((one) => one.facet);
    expect(facets.sort()).toEqual(['bean', 'method_of_preparation', 'mill']);
  });

  /** The candidates counted brew by brew, as the rule is written. */
  function candidatesOneByOne(
    brewRows: readonly SearchRow[],
    names: SearchNames,
  ): SearchCandidate[] {
    const uses: { facet: SearchFacet; uuid: string; at: number[] }[] = [];
    for (const row of brewRows) {
      const at = typeof row.at === 'number' ? row.at : 0;
      const values: [SearchFacet, unknown][] = [
        ...(row.beans ?? [row.bean]).map((bean): [SearchFacet, unknown] => [
          'bean',
          bean,
        ]),
        ['method_of_preparation', row.method_of_preparation],
        ['mill', row.mill],
      ];
      for (const [facet, uuid] of values) {
        if (typeof uuid === 'string' && names[facet].has(uuid)) {
          const use = uses.find(
            (one) => one.facet === facet && one.uuid === uuid,
          );
          if (use) {
            use.at.push(at);
          } else {
            uses.push({ facet, uuid, at: [at] });
          }
        }
      }
    }
    const spelling = (facet: SearchFacet, uuid: string) =>
      `${facet}:${(names[facet].get(uuid) ?? '')
        .trim()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLocaleLowerCase()}`;
    const groups: (typeof uses)[] = [];
    for (const use of uses) {
      const group = groups.find(
        (one) =>
          spelling(one[0].facet, one[0].uuid) === spelling(use.facet, use.uuid),
      );
      if (group) {
        group.push(use);
      } else {
        groups.push([use]);
      }
    }
    return groups.map((same) => {
      const most = same.reduce((best, use) =>
        use.at.length > best.at.length ? use : best,
      );
      const all = same.flatMap((use) => use.at);
      return {
        facet: most.facet,
        label: (names[most.facet].get(most.uuid) ?? '').trim(),
        uuids: same.map((use) => use.uuid).sort(),
        count: all.length,
        last: Math.max(...all),
      };
    });
  }

  /** Brews with every kind of value an old or damaged store holds. */
  function variedRows(count: number): SearchRow[] {
    const values: unknown[] = [
      'b1',
      'b2',
      'b3',
      'b4',
      'b5',
      'b6',
      'gone',
      '',
      null,
      undefined,
      7,
      'p1',
      'p2',
      'm1',
    ];
    const ats: unknown[] = [1, 50, 0, -3, NaN, '12', null, 1e12];
    let seed = 7;
    const next = (length: number) => {
      seed = (seed * 16_807) % 2_147_483_647;
      return seed % length;
    };
    return Array.from({ length: count }, () => {
      const several = next(5) === 0;
      return {
        at: ats[next(ats.length)],
        bean: values[next(values.length)],
        beans: several
          ? [0, 1, 2].map(() => values[next(values.length)] as string)
          : undefined,
        method_of_preparation: values[next(values.length)],
        mill: values[next(values.length)],
      };
    });
  }

  it('counts as brew by brew, in the same order, also for damaged values', () => {
    const varied: SearchNames = {
      ...NAMES,
      // The same spelling in another facet stays a candidate of its own.
      mill: names({ m1: 'Kinu M47', b1: 'Kiambu AA', p2: ' v60 ' }),
    };
    for (const count of [0, 1, 25, 400]) {
      const brewRows = variedRows(count);
      expect(searchCandidates(brewRows, varied))
        .withContext(`${count} brews`)
        .toEqual(candidatesOneByOne(brewRows, varied));
    }
  });

  it('looks up each value in the names once, not once per brew', () => {
    const lookups = Object.fromEntries(
      SEARCH_FACETS.map((facet) => [
        facet,
        spyOn(NAMES[facet], 'has').and.callThrough(),
      ]),
    );
    searchCandidates(rows(500, { bean: 'b1', mill: 'm1' }), NAMES);
    for (const facet of SEARCH_FACETS) {
      expect(lookups[facet].calls.count()).withContext(facet).toBeLessThan(5);
    }
  });

  it('ranks the candidates of 30,000 brews in a few milliseconds', () => {
    const many = Array.from({ length: 30_000 }, (_, index) => ({
      at: index,
      bean: `b${index % 300}`,
      method_of_preparation: `p${index % 20}`,
      mill: `m${index % 10}`,
    }));
    const manyNames: SearchNames = {
      bean: new Map(
        Array.from({ length: 300 }, (_, index) => [
          `b${index}`,
          `Bean ${index}`,
        ]),
      ),
      method_of_preparation: new Map(),
      mill: new Map(),
    };
    const started = performance.now();
    const built = searchCandidates(many, manyNames);
    searchSuggestions(built, 'bean 1');
    expect(performance.now() - started).toBeLessThan(100);
    expect(built.length).toBe(300);
  });
});
