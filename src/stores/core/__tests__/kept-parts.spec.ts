import { keptParts } from '../kept-parts';

describe('keeping the parts that are the same', () => {
  const before = {
    cards: [
      { name: 'recipe', fields: [{ text: '18' }, { text: '93' }] },
      { name: 'rating', fields: [{ text: '' }] },
    ],
    title: 'New brew',
  };

  it('gives the one before where nothing has changed', () => {
    expect(keptParts(before, structuredClone(before))).toBe(before);
    expect(keptParts('18', '18')).toBe('18');
  });

  it('gives a new one of what has changed, and of all around it', () => {
    const now = structuredClone(before);
    now.cards[0].fields[1].text = '94';

    const kept = keptParts(before, now);

    expect(kept).toEqual(now);
    expect(kept).not.toBe(before);
    expect(kept.cards[0]).not.toBe(before.cards[0]);
    expect(kept.cards[0].fields[0]).toBe(before.cards[0].fields[0]);
    expect(kept.cards[1]).toBe(before.cards[1]);
  });

  it('takes what comes and what goes', () => {
    const [recipe, rating] = before.cards;

    expect(
      keptParts<readonly unknown[]>(
        [recipe, rating],
        [structuredClone(recipe)],
      ),
    ).toEqual([recipe]);
    expect(
      keptParts<readonly unknown[]>(
        [recipe],
        structuredClone([recipe, rating]),
      ),
    ).toEqual([recipe, rating]);
    expect(keptParts<object>({ hint: 'low' }, { note: 'gone' })).toEqual({
      note: 'gone',
    });
  });

  it('gives what comes first as it is', () => {
    expect(keptParts(undefined, before)).toBe(before);
  });

  it('takes apart no object that is more than data', () => {
    class Buffer {
      constructor(public length: number) {}
    }
    const now = { buffer: new Buffer(2) };

    expect(keptParts({ buffer: new Buffer(1) }, now).buffer).toBe(now.buffer);
  });
});
