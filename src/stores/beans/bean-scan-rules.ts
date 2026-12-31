import { HttpErrorResponse } from '@angular/common/http';

import { TimeoutError } from 'rxjs';

import type { ServerBean } from '../../models/bean/serverBean';
import {
  appLinkFromNdefMessage,
  beanCodeLink,
  internalLinkFromNfcTagLink,
  isAppLink,
  type IBeanCodeLink,
} from '../../services/nfcService/nfc-tag-link';
import type { NfcState, NfcTag } from '../../services/ports/nfc-port';
import type { QuickActionType } from '../../services/quickAction/quick-action.service';
import { isSanremoProfileLink } from '../sanremo/own-profile-rules';

/** How the platform reads tags: Android along with the camera, iOS in a system sheet. */
export type NfcPlatform = 'android' | 'ios';

/** What the reader saw last on the page "Scan pack". */
export type NfcReaderEvent = 'idle' | 'reading' | 'foreign' | 'notRead';

/** The fixed NFC row at the foot of the page "Scan pack". */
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
      // The system sheet covers the page; "Read NFC" comes back with focus after it.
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

/** Errors of the code reader closer together than this belong to one streak. */
const READ_ERROR_GAP_MS = 2_000;
/** A streak of errors this long means the camera cannot read codes here. */
export const CANNOT_READ_AFTER_MS = 5_000;

/** A streak of errors of the code reader: when it began and its last error. */
export interface ReadErrors {
  readonly since: number;
  readonly last: number;
}

/** The streak after an error at `now`; a pause starts a new one. */
export function readErrorsAt(
  errors: ReadErrors | undefined,
  now: number,
): ReadErrors {
  return errors && now - errors.last <= READ_ERROR_GAP_MS
    ? { since: errors.since, last: now }
    : { since: now, last: now };
}

/**
 * Whether the camera cannot read codes on this device (Android without Google
 * Play services). Single failing frames, e.g. while the code reader is still
 * being downloaded, do not count.
 */
export function cannotReadCodes(errors: ReadErrors): boolean {
  return errors.last - errors.since >= CANNOT_READ_AFTER_MS;
}

/** What a link of a code, a tag or another app asks the app to do. */
export type AppCode =
  | { readonly kind: 'sanremoProfile' }
  | { readonly kind: 'roasterBean'; readonly id: string | null }
  | { readonly kind: 'sharedBean' }
  | { readonly kind: 'brews' }
  | { readonly kind: 'brew' }
  | { readonly kind: 'quickAction'; readonly action: QuickActionType }
  | { readonly kind: 'visualizer'; readonly code: string }
  /** A tin code; without `link` it names no action the app knows. */
  | { readonly kind: 'beanCode'; readonly link: IBeanCodeLink | undefined }
  | { readonly kind: 'unknown' };

/** Each link opens the form or page of the same quick action. */
const QUICK_ACTION_LINKS: readonly (readonly [string, QuickActionType])[] = [
  ['START_BREW', 'Brew'],
  ['NEW_BEAN', 'Bean'],
  ['NEW_PREPARATION', 'Preparation'],
  ['NEW_MILL', 'Mill'],
  ['OPEN_BREWS', 'Brews'],
];

/** Whether `url` is the app link of `intent`, e.g. beanconqueror://ADD_BREW/?… */
function matchesIntent(url: string, intent: string): boolean {
  return (
    url.split('?')[0].replace(/\/$/, '').toLowerCase() ===
    `beanconqueror://${intent}`.toLowerCase()
  );
}

function startsWithIntent(url: string, intent: string): boolean {
  return url
    .toLowerCase()
    .startsWith(`beanconqueror://${intent}`.toLowerCase());
}

/**
 * What a link asks for; camera, tag, "Enter code" and links from outside all
 * go through here. The order is the app's: a Sanremo profile can carry "?qr="
 * in its data, so it comes first.
 */
export function classifyCode(text: string): AppCode {
  const url = internalLinkFromNfcTagLink(text) ?? text;
  if (isSanremoProfileLink(url)) {
    return { kind: 'sanremoProfile' };
  }
  const params = new URLSearchParams(url.split('?')[1]);
  if (url.includes('?qr=')) {
    return { kind: 'roasterBean', id: params.get('qr') };
  }
  if (startsWithIntent(url, 'ADD_BEAN_ONLINE')) {
    return { kind: 'roasterBean', id: params.get('id') };
  }
  if (
    url.includes('?shareUserBean0=') ||
    startsWithIntent(url, 'ADD_USER_BEAN')
  ) {
    return { kind: 'sharedBean' };
  }
  if (matchesIntent(url, 'ADD_BREWS')) {
    return { kind: 'brews' };
  }
  if (matchesIntent(url, 'ADD_BREW')) {
    return { kind: 'brew' };
  }
  const quickAction = QUICK_ACTION_LINKS.find(([intent]) =>
    matchesIntent(url, intent),
  )?.[1];
  if (quickAction !== undefined) {
    return { kind: 'quickAction', action: quickAction };
  }
  if (startsWithIntent(url, 'VISUALIZER_SHARE')) {
    return { kind: 'visualizer', code: String(params.get('code')) };
  }
  if (url.includes('?visualizerShare=')) {
    return { kind: 'visualizer', code: String(params.get('visualizerShare')) };
  }
  // A shop's own pages (…/print/…, …/bean.html) are no code of the app.
  return isAppLink(url) ? ownPageCode(url, params) : { kind: 'unknown' };
}

/** The roaster page and tin codes, known only on the app's own links. */
function ownPageCode(url: string, params: URLSearchParams): AppCode {
  if (url.includes('bean.html')) {
    return { kind: 'roasterBean', id: params.get('id') };
  }
  if (url.includes('int/')) {
    return { kind: 'beanCode', link: beanCodeLink(url) };
  }
  return { kind: 'unknown' };
}

/**
 * What tracking and the app log keep of a code: the link of the code of a
 * roaster, which is public; of any other one only its kind, as it can hold a
 * whole bean, a brew or the name of a person.
 */
export function reportedCode(link: string): string {
  const { kind } = classifyCode(link);
  return kind === 'roasterBean' ? link : kind;
}

/**
 * What is said once a code was recognised: that roaster data loads, the name
 * of the bean of a tin code or tag where it is known, otherwise only that a
 * code was found.
 */
export function codeFound(
  link: string,
  beanName: (code: string) => string | undefined,
): { readonly key: string; readonly name?: string } {
  const code = classifyCode(link);
  if (code.kind === 'roasterBean') {
    return { key: 'SCAN_CODE_FOUND_ROASTER' };
  }
  const name =
    code.kind === 'beanCode' && code.link
      ? beanName(code.link.code)
      : undefined;
  return name
    ? { key: 'SCAN_CODE_FOUND_BEAN', name }
    : { key: 'SCAN_CODE_FOUND' };
}

/** Why a roaster's bean did not load: no answer, not approved, or another error. */
export type BeanLoadProblem = 'offline' | 'notApproved' | 'failed';

export function beanLoadProblem(error: unknown): BeanLoadProblem {
  const noAnswer =
    error instanceof TimeoutError ||
    (error instanceof HttpErrorResponse && error.status === 0);
  return noAnswer ? 'offline' : 'failed';
}

/** The server answers an unknown or unapproved bean with an error in the body. */
export function loadedBeanProblem(
  bean: Pick<ServerBean, 'error'> | null,
): BeanLoadProblem | undefined {
  if (!bean) {
    return 'failed';
  }
  if (!bean.error) {
    return undefined;
  }
  return bean.error.errorCode === 'beannotapproved' ? 'notApproved' : 'failed';
}

/** What keeps "Scan pack" from going on with a code. */
export type ScanProblem =
  | { readonly kind: BeanLoadProblem }
  | { readonly kind: 'unknown'; readonly content: string }
  | { readonly kind: 'gone' };

export type ScanProblemAction =
  'retry' | 'later' | 'rescan' | 'openLink' | 'manual' | 'close';

/** Title, sentence, icon and the ways on of a problem, the first one leading. */
export interface ScanProblemView {
  readonly title: string;
  readonly text: string;
  /** What a foreign code holds, a web link without its scheme. */
  readonly content?: string;
  readonly icon: string;
  readonly actions: readonly ScanProblemAction[];
}

const WEB_LINK = /^https?:\/\//i;

export function scanProblemView(problem: ScanProblem): ScanProblemView {
  switch (problem.kind) {
    case 'offline':
      return {
        title: 'SCAN_OFFLINE_TITLE',
        text: 'SCAN_OFFLINE',
        icon: 'cloud-offline-outline',
        actions: ['retry', 'later'],
      };
    case 'notApproved':
      return {
        title: 'SCAN_NOT_APPROVED_TITLE',
        text: 'SCAN_NOT_APPROVED',
        icon: 'lock-closed-outline',
        actions: ['manual', 'close'],
      };
    case 'failed':
      return {
        title: 'SCAN_FAILED_TITLE',
        text: 'SCAN_FAILED',
        icon: 'alert-circle-outline',
        actions: ['retry', 'manual'],
      };
    case 'unknown': {
      const link = WEB_LINK.test(problem.content);
      return {
        title: 'SCAN_UNKNOWN_TITLE',
        text: link ? 'SCAN_UNKNOWN_LINK' : 'SCAN_UNKNOWN',
        content: link ? problem.content.replace(WEB_LINK, '') : problem.content,
        icon: 'qr-code-outline',
        actions: link ? ['rescan', 'openLink', 'manual'] : ['rescan', 'manual'],
      };
    }
    default:
      // "Reassign" waits for the successor rule of tin codes.
      return {
        title: 'BEAN_CODE_NOT_FOUND_TITLE',
        text: 'SCAN_GONE',
        icon: 'beanconqueror-nodo-coffee-bean',
        actions: ['close'],
      };
  }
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
  return classifyCode(typed).kind !== 'unknown'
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
