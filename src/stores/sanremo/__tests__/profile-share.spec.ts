import { encodeSanremoProfile } from '../profile-codec';
import {
  crc16Ccitt,
  decodeBase64,
  decodeYmr1,
  encodeBase64Url,
  encodeYmr1,
  SANREMO_PROFILE_LINK,
  sanremoProfileLink,
  sharedSanremoLink,
  ymr1Token,
} from '../profile-share';
import { sanremoTestProfile } from './sanremo-test-profiles';

const RECIPE = {
  name: 'Blooming 18 g',
  author: '',
  notes: 'Slow start, then 9 bar.',
  doseGrams: 18,
  brewTempC: 93.5,
  profile: sanremoTestProfile(),
};

describe('Sanremo profile links (YMR1)', () => {
  it('uses CRC-16/CCITT with polynomial 0x1021 and start value 0xFFFF', () => {
    const check = new TextEncoder().encode('123456789');
    expect(crc16Ccitt(check)).toBe(0x29b1);
  });

  it('encodes base64url without padding and reads both alphabets back', () => {
    const bytes = Uint8Array.from([251, 255, 191, 0]);

    expect(encodeBase64Url(bytes)).toBe('-_-_AA');
    expect(Array.from(decodeBase64('-_-_AA'))).toEqual(Array.from(bytes));
    expect(Array.from(decodeBase64('+/+/AA=='))).toEqual(Array.from(bytes));
    expect(decodeBase64('not base64!')).toBeNull();
  });

  it('writes the YMR1 layout with the packed profile and a checksum', () => {
    const token = encodeYmr1(RECIPE);
    const bytes = decodeBase64(token);
    const name = new TextEncoder().encode(RECIPE.name);
    const notes = new TextEncoder().encode(RECIPE.notes);
    const profileAt = 5 + 1 + name.length + 1 + 2 + notes.length + 4;

    expect(Array.from(bytes.slice(0, 6))).toEqual([
      0x59,
      0x4d,
      0x52,
      0x31,
      0x01,
      name.length,
    ]);
    expect(bytes[6 + name.length]).toBe(0);
    expect(bytes[profileAt - 4] | (bytes[profileAt - 3] << 8)).toBe(180);
    expect(bytes[profileAt - 2] | (bytes[profileAt - 1] << 8)).toBe(935);
    expect(Array.from(bytes.slice(profileAt, bytes.length - 2))).toEqual(
      Array.from(encodeSanremoProfile(RECIPE.profile).slice(0, 56)),
    );
    const crc = crc16Ccitt(bytes.slice(0, bytes.length - 2));
    expect(bytes[bytes.length - 2] | (bytes[bytes.length - 1] << 8)).toBe(crc);
  });

  it('reads back what it wrote', () => {
    expect(decodeYmr1(encodeYmr1(RECIPE))).toEqual({
      ok: true,
      recipe: RECIPE,
    });
  });

  it('shares name, dose, temperature and stages but no author or notes', () => {
    const own = { ...RECIPE, author: 'Anna Example' };

    expect(decodeYmr1(sharedSanremoLink(own))).toEqual({
      ok: true,
      recipe: { ...own, author: '', notes: '' },
    });
  });

  it('still reads author and notes from older links', () => {
    const own = { ...RECIPE, author: 'Anna Example' };

    expect(decodeYmr1(sanremoProfileLink(encodeYmr1(own)))).toEqual({
      ok: true,
      recipe: own,
    });
  });

  it('leaves dose and temperature empty when the link has none', () => {
    const token = encodeYmr1({
      ...RECIPE,
      doseGrams: null,
      brewTempC: null,
    });

    const decoded = decodeYmr1(token);

    expect(decoded.ok && decoded.recipe.doseGrams).toBeNull();
    expect(decoded.ok && decoded.recipe.brewTempC).toBeNull();
  });

  it('cuts name, author and notes at a character, not inside one', () => {
    const token = encodeYmr1({
      ...RECIPE,
      name: 'Kaffee mit Ä'.repeat(4),
      author: 'ö'.repeat(40),
      notes: 'x'.repeat(600),
    });

    const decoded = decodeYmr1(token);

    expect(decoded.ok && decoded.recipe.name).toBe(
      'Kaffee mit ÄKaffee mit ÄKaffee',
    );
    expect(decoded.ok && decoded.recipe.author).toBe('ö'.repeat(16));
    expect(decoded.ok && decoded.recipe.notes.length).toBe(512);
  });

  it('builds the BeanConqueror link with the data behind the #', () => {
    const token = encodeYmr1(RECIPE);

    expect(SANREMO_PROFILE_LINK).toBe(
      'https://beanconqueror.com/app/sanremo-you-profile/#',
    );
    expect(sanremoProfileLink(token)).toBe(SANREMO_PROFILE_LINK + token);
  });

  it('finds the token in our link, in YOUmod links and on its own', () => {
    const token = encodeYmr1(RECIPE);

    expect(ymr1Token(sanremoProfileLink(token))).toBe(token);
    expect(
      ymr1Token(' https://heytchap.github.io/YOUmod/recipe/#' + token + '\n'),
    ).toBe(token);
    expect(ymr1Token('youmod://recipe?d=' + token)).toBe(token);
    expect(ymr1Token(token)).toBe(token);
    expect(decodeYmr1(sanremoProfileLink(token)).ok).toBeTrue();
  });

  it('says why a link cannot be read', () => {
    const bytes = decodeBase64(encodeYmr1(RECIPE));
    const damaged = Uint8Array.from(bytes);
    damaged[10] ^= 0xff;
    const wrongMagic = Uint8Array.from(bytes);
    wrongMagic[0] = 0x58;

    expect(decodeYmr1('%%%')).toEqual({ ok: false, error: 'ENCODING' });
    expect(decodeYmr1(encodeBase64Url(bytes.slice(0, 20)))).toEqual({
      ok: false,
      error: 'TRUNCATED',
    });
    expect(decodeYmr1(encodeBase64Url(damaged))).toEqual({
      ok: false,
      error: 'CHECKSUM',
    });
    expect(decodeYmr1(encodeBase64Url(wrongMagic))).toEqual({
      ok: false,
      error: 'MAGIC',
    });
  });

  it('reports a link whose lengths do not add up', () => {
    const bytes = decodeBase64(encodeYmr1(RECIPE));
    const body = Uint8Array.from(bytes.slice(0, bytes.length - 2));
    body[5] = 250;
    const crc = crc16Ccitt(body);
    const forged = Uint8Array.from([...body, crc & 0xff, crc >> 8]);

    expect(decodeYmr1(encodeBase64Url(forged))).toEqual({
      ok: false,
      error: 'TRUNCATED',
    });
  });

  it('reports a link whose profile is broken', () => {
    const bytes = decodeBase64(encodeYmr1(RECIPE));
    const profileAt = bytes.length - 2 - 56;
    const body = Uint8Array.from(bytes.slice(0, bytes.length - 2));
    body[profileAt] = 0x55;
    const crc = crc16Ccitt(body);
    const forged = Uint8Array.from([...body, crc & 0xff, crc >> 8]);

    expect(decodeYmr1(encodeBase64Url(forged))).toEqual({
      ok: false,
      error: 'PROFILE',
    });
  });
});
