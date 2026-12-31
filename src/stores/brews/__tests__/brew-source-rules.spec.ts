import { brewSource, shownForeignText } from '../brew-source-rules';

const RIGHT_TO_LEFT = '\u202E';

describe('shownForeignText', () => {
  it('keeps a text that fits as it is', () => {
    expect(shownForeignText('xBloom Studio', 13)).toBe('xBloom Studio');
  });

  it('drops marks that turn the direction, controls and what nobody sees', () => {
    expect(
      shownForeignText(
        `Good${RIGHT_TO_LEFT} \u2066app\u2069\u0000\u200B \uD83D`,
        60,
      ),
    ).toBe('Good app');
  });

  it('puts line breaks and rows of spaces on one line', () => {
    expect(shownForeignText('  Two\n\n lines\t here ', 60)).toBe(
      'Two lines here',
    );
  });

  it('cuts at the end of a word and counts the sign of the cut', () => {
    expect(shownForeignText('Brewer of the long name', 14)).toBe(
      'Brewer of the…',
    );
    expect(shownForeignText('Brewer of the long name', 13)).toBe('Brewer of…');
  });

  it('cuts inside a word that leaves no room for a whole one', () => {
    expect(shownForeignText('x'.repeat(512), 24)).toBe(`${'x'.repeat(23)}…`);
    expect(shownForeignText(`A ${'x'.repeat(510)}`, 24)).toBe(
      `A ${'x'.repeat(21)}…`,
    );
  });

  it('never halves an emoji', () => {
    const family = '👨‍👩‍👧';
    expect(shownForeignText(`abc${family}defg`, 5)).toBe(`abc${family}…`);
    expect(shownForeignText(`abcd${family}efg`, 5)).toBe('abcd…');
  });

  it('is empty when there is nothing to see', () => {
    for (const text of [
      '',
      ' \n\t ',
      RIGHT_TO_LEFT,
      '\u200D',
      // Hangul filler, empty braille pattern: signs that are drawn as nothing.
      '\u3164',
      '\u2800',
      null,
      undefined,
      7,
      {},
    ]) {
      expect(shownForeignText(text, 24)).toBe('');
    }
  });
});

describe('brewSource', () => {
  const sent = (more: object) =>
    brewSource({ source: 'x', sourceName: 'xBloom', schema: 1, ...more });

  it('names the app, its device and where the link leads', () => {
    expect(
      sent({
        device: ' xBloom Studio ',
        sourceUrl: 'https://example.com/brews/1',
      }),
    ).toEqual({
      app: 'xBloom',
      device: 'xBloom Studio',
      link: { url: 'https://example.com/brews/1', host: 'example.com' },
    });
  });

  it('keeps the whole name, but never one that turns the line around', () => {
    const name = 'a '.repeat(255) + 'bc';
    expect(sent({ sourceName: name })?.app).toBe(name);
    expect(sent({ sourceName: `Good${RIGHT_TO_LEFT} app` })?.app).toBe(
      'Good app',
    );
  });

  it('has no link for an address that is unsafe, broken or hides its host', () => {
    for (const sourceUrl of [
      'http://example.com',
      'https://',
      'javascript:alert(1)//https://',
      'https://known.app@other.example/',
      'https://user:secret@example.com/',
      '',
      42,
      null,
    ]) {
      expect(sent({ sourceUrl })).toEqual({ app: 'xBloom' });
    }
  });

  it('shows letters of other alphabets in the host as what they are', () => {
    // The first letter is Cyrillic.
    expect(sent({ sourceUrl: 'https://\u0430pple.com/' })?.link?.host).toBe(
      'xn--pple-43d.com',
    );
  });

  it('is none for what a backup can hold instead', () => {
    for (const imported of [
      undefined,
      null,
      'xBloom',
      3,
      [],
      {},
      { sourceName: '  ' },
      { sourceName: 5 },
      { sourceName: '\u3164' },
    ]) {
      expect(brewSource(imported)).toBeUndefined();
    }
    expect(sent({ device: { label: 'x' } })).toEqual({ app: 'xBloom' });
  });
});
