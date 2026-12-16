import {
  decodeSanremoProfile,
  packSanremoProfile,
  SANREMO_HEADER_SIZE,
  SANREMO_STAGE_SIZE,
  SanremoProfile,
} from './profile-codec';

/**
 * Profile links in the YOUmod format YMR1, base64url without padding:
 * "YMR1", flags, name (≤ 32 bytes), author (≤ 32), notes (≤ 512, u16 length),
 * dose g × 10, temperature °C × 10, the packed profile and a CRC-16/CCITT
 * over all of it. The data stays behind the # of the link, so it reaches no
 * server log and no tracking.
 */

export const SANREMO_PROFILE_LINK =
  'https://beanconqueror.com/app/sanremo-you-profile/#';

const MAGIC = [0x59, 0x4d, 0x52, 0x31];
const FLAGS = 0x01;
const NAME_BYTES = 32;
const AUTHOR_BYTES = 32;
const NOTES_BYTES = 512;
/** Magic, flags, three lengths, dose, temperature, header, one stage, checksum. */
const MIN_LENGTH =
  4 + 1 + 1 + 1 + 2 + 4 + SANREMO_HEADER_SIZE + SANREMO_STAGE_SIZE + 2;

export interface SanremoRecipe {
  readonly name: string;
  /** Optional and empty unless the person fills it in. */
  readonly author: string;
  readonly notes: string;
  readonly doseGrams: number | null;
  readonly brewTempC: number | null;
  readonly profile: SanremoProfile;
}

export type SanremoLinkError =
  'ENCODING' | 'MAGIC' | 'TRUNCATED' | 'CHECKSUM' | 'PROFILE';

export type SanremoLinkResult =
  | { readonly ok: true; readonly recipe: SanremoRecipe }
  | { readonly ok: false; readonly error: SanremoLinkError };

export function encodeYmr1(recipe: SanremoRecipe): string {
  const name = utf8Prefix(recipe.name, NAME_BYTES);
  const author = utf8Prefix(recipe.author, AUTHOR_BYTES);
  const notes = utf8Prefix(recipe.notes, NOTES_BYTES);
  const out: number[] = [...MAGIC, FLAGS];
  const u16 = (value: number) => out.push(value & 0xff, (value >> 8) & 0xff);
  out.push(name.length, ...name, author.length, ...author);
  u16(notes.length);
  out.push(...notes);
  u16(tenths(recipe.doseGrams, 600));
  u16(tenths(recipe.brewTempC, 1100));
  out.push(...packSanremoProfile(recipe.profile));
  u16(crc16Ccitt(out));
  return encodeBase64Url(Uint8Array.from(out));
}

/** Takes our link, a YOUmod link or the bare token. */
export function decodeYmr1(text: string): SanremoLinkResult {
  const bytes = decodeBase64(ymr1Token(text));
  if (!bytes) {
    return { ok: false, error: 'ENCODING' };
  }
  if (bytes.length < MIN_LENGTH) {
    return { ok: false, error: 'TRUNCATED' };
  }
  if (MAGIC.some((value, i) => bytes[i] !== value)) {
    return { ok: false, error: 'MAGIC' };
  }
  const end = bytes.length - 2;
  if (
    crc16Ccitt(bytes.subarray(0, end)) !==
    (bytes[end] | (bytes[end + 1] << 8))
  ) {
    return { ok: false, error: 'CHECKSUM' };
  }
  const fields = readFields(bytes.subarray(0, end));
  if (!fields) {
    return { ok: false, error: 'TRUNCATED' };
  }
  const decoded = decodeSanremoProfile(fields.profile);
  if ('error' in decoded) {
    return { ok: false, error: 'PROFILE' };
  }
  const utf8 = new TextDecoder();
  return {
    ok: true,
    recipe: {
      name: utf8.decode(fields.name),
      author: utf8.decode(fields.author),
      notes: utf8.decode(fields.notes),
      doseGrams: fields.dose10 > 0 ? fields.dose10 / 10 : null,
      brewTempC: fields.temp10 > 0 ? fields.temp10 / 10 : null,
      profile: decoded.profile,
    },
  };
}

/** The fields after magic and flags; null when a length points past the end. */
function readFields(body: Uint8Array) {
  let at = 5;
  const take = (length: number): Uint8Array | null => {
    if (at + length > body.length) {
      return null;
    }
    at += length;
    return body.subarray(at - length, at);
  };
  const u16 = () => {
    const pair = take(2);
    return pair ? pair[0] | (pair[1] << 8) : Infinity;
  };
  const name = take(take(1)?.[0] ?? Infinity);
  const author = take(take(1)?.[0] ?? Infinity);
  const notes = take(u16());
  const dose10 = u16();
  const temp10 = u16();
  return name && author && notes && Number.isFinite(dose10 + temp10)
    ? { name, author, notes, dose10, temp10, profile: body.subarray(at) }
    : null;
}

export function sanremoLinkErrorKey(error: SanremoLinkError): string {
  return 'PREPARATION_DEVICE.SANREMO_YOU_LINK_ERROR.' + error;
}

export function sanremoProfileLink(token: string): string {
  return SANREMO_PROFILE_LINK + token;
}

/**
 * The link people pass on: name, dose, temperature and stages. Author and
 * notes (from imported links, or a library profile's description) stay out,
 * as the share note says; old links that hold them still read.
 */
export function sharedSanremoLink(recipe: SanremoRecipe): string {
  return sanremoProfileLink(encodeYmr1({ ...recipe, author: '', notes: '' }));
}

/** The token after # or in `d=`, otherwise the trimmed text itself. */
export function ymr1Token(text: string): string {
  const trimmed = text.trim();
  const hash = trimmed.indexOf('#');
  if (hash >= 0) {
    return trimmed.slice(hash + 1);
  }
  const query = /[?&]d=([^&]+)/.exec(trimmed);
  return query ? query[1] : trimmed;
}

/** CRC-16/CCITT-FALSE: polynomial 0x1021, start 0xFFFF. */
export function crc16Ccitt(bytes: Iterable<number>): number {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

export function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((value) => (binary += String.fromCharCode(value)));
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Reads base64 and base64url, with or without padding; null for anything else. */
export function decodeBase64(text: string): Uint8Array | null {
  const plain = text.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(plain) || plain.length % 4 === 1) {
    return null;
  }
  const binary = atob(plain + '='.repeat((4 - (plain.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/** At most `max` bytes of UTF-8, never inside a character. */
function utf8Prefix(text: string, max: number): Uint8Array {
  const bytes = new TextEncoder().encode(text);
  let end = Math.min(max, bytes.length);
  // A continuation byte (10xxxxxx) at the cut means the character before it is incomplete.
  while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) {
    end--;
  }
  return bytes.subarray(0, end);
}

function tenths(value: number | null, max: number): number {
  return Math.max(0, Math.min(max, Math.round((value ?? 0) * 10)));
}
