import { appLinkFromNdefMessage } from '../../services/nfcService/nfc-tag-link';
import type { NfcState, NfcTag } from '../../services/ports/nfc-port';

/** How the platform reads tags: Android along with the camera, iOS in a system sheet. */
export type NfcPlatform = 'android' | 'ios';

/** What the reader saw last on the page "Scan pack". */
export type NfcReaderEvent = 'idle' | 'reading' | 'foreign' | 'notRead';

/** The fixed NFC row at the foot of the page "Scan pack" (K12). */
export interface NfcRow {
  /** Translation key of the line. */
  readonly text: string;
  /** Translation key of a second line, Android's "Ready, reading along". */
  readonly detail: string | undefined;
  /** A failure interrupts the screen reader, a state waits for it. */
  readonly politeness: 'polite' | 'assertive';
  /** Shown in amber: switched off or not read. */
  readonly warn: boolean;
  readonly action: 'read' | 'settings' | undefined;
}

/** Name of the button that opens "Scan pack": NFC only where the device reads tags. */
export function scanButtonLabel(nfc: NfcState): string {
  return nfc === 'none' ? 'SCAN_PACK_CAMERA' : 'SCAN_PACK_CAMERA_NFC';
}

/** The NFC row; none on a device without NFC (iPad, Android without a chip). */
export function nfcRow(
  nfc: NfcState,
  platform: NfcPlatform,
  event: NfcReaderEvent,
): NfcRow | undefined {
  if (nfc === 'none') {
    return undefined;
  }
  if (nfc === 'off') {
    return row('SCAN_NFC_OFF', 'polite', true, 'settings');
  }
  const readButton = platform === 'ios' ? 'read' : undefined;
  switch (event) {
    case 'reading':
      return row('SCAN_NFC_READING', 'polite', false, undefined);
    case 'foreign':
      return row('SCAN_NFC_FOREIGN', 'assertive', true, readButton);
    case 'notRead':
      return row('SCAN_NFC_NOT_READ', 'assertive', true, readButton);
    default:
      return {
        ...row('SCAN_NFC_HOLD', 'polite', false, readButton),
        detail: platform === 'android' ? 'SCAN_NFC_READING_ALONG' : undefined,
      };
  }
}

function row(
  text: string,
  politeness: NfcRow['politeness'],
  warn: boolean,
  action: NfcRow['action'],
): NfcRow {
  return { text, detail: undefined, politeness, warn, action };
}

/** The polite hint after 10 s without a code: the ways out this device has. */
export function noCodeHint(
  nfc: NfcState,
  platform: NfcPlatform,
  torch: boolean,
): string {
  const light = torch ? '_LIGHT' : '';
  if (nfc === 'none') {
    return `SCAN_NO_CODE${light}`;
  }
  return `SCAN_NO_CODE${light}_NFC_${platform === 'ios' ? 'READ' : 'HOLD'}`;
}

/** What a tag held to the phone means: the app's link, a foreign tag, or one read too briefly. */
export function tagOutcome(
  tag: Pick<NfcTag, 'ndefMessage' | 'techTypes'>,
): { readonly link: string } | 'foreign' | 'notRead' {
  const link = appLinkFromNdefMessage(tag.ndefMessage ?? undefined);
  if (link) {
    return { link };
  }
  // An NDEF tag without its message left the field before Android read it.
  const ndef = tag.techTypes?.includes('android.nfc.tech.Ndef') ?? false;
  return !tag.ndefMessage && ndef ? 'notRead' : 'foreign';
}

const ROASTER_CODE = /^[0-9a-f]{8}$/i;
const SCANNABLE_LINK =
  /^(beanconqueror:\/\/|https:\/\/(www\.)?beanconqueror\.com[/?#])|[?&]qr=|bean\.html/i;

/**
 * The link behind a typed code: a link the scan takes, or the 8 characters of a
 * roaster's code (spaces allowed). Otherwise the translation key of the error.
 */
export function typedCodeLink(
  text: string,
): { readonly link: string } | { readonly error: string } {
  const typed = text.trim();
  if (typed === '') {
    return { error: 'SCAN_CODE_EMPTY' };
  }
  const code = typed.replace(/\s+/g, '');
  if (ROASTER_CODE.test(code)) {
    return { link: `https://beanconqueror.com/?qr=${code}` };
  }
  return SCANNABLE_LINK.test(typed)
    ? { link: typed }
    : { error: 'SCAN_CODE_UNKNOWN' };
}

// From the iPhone XS and XR (iPhone11,x) iOS reads tags without the app open.
const IPHONE_MODEL = /^iPhone(\d+),/;
const FIRST_BACKGROUND_READING_IPHONE = 11;

/**
 * The sentence after a tag was written: Android and the iPhone XS and later open
 * the app from the tag, older iPhones read it in "Scan pack" only.
 */
export function nfcWrittenHint(platform: NfcPlatform, model: string): string {
  const iphone = IPHONE_MODEL.exec(model);
  const background =
    platform === 'android' ||
    (iphone !== null && Number(iphone[1]) >= FIRST_BACKGROUND_READING_IPHONE);
  return background ? 'NFC_WRITTEN_OPENS_APP' : 'NFC_WRITTEN_OPEN_SCAN';
}

/** Why a tag was not written, in words; nothing when the user closed the sheet. */
export function nfcWriteProblem(error: string): string | undefined {
  if (error === 'cancelled') {
    return undefined;
  }
  if (error === 'timeout') {
    return 'NFC_WRITE_NO_TAG';
  }
  if (/disabled/i.test(error)) {
    return 'NFC_WRITE_OFF';
  }
  if (/capacity/i.test(error)) {
    return 'NFC_WRITE_TOO_SMALL';
  }
  return /read only/i.test(error) ? 'NFC_WRITE_READ_ONLY' : 'NFC_WRITE_FAILED';
}
