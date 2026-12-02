import {
  beanCodeLink,
  internalLinkFromNfcTagLink,
} from '../nfcService/nfc-tag-link';

export type ScannedCodeKind =
  'ROASTER_BEAN' | 'SHARED_BEAN' | 'BEAN_CODE' | 'UNKNOWN';

/**
 * What kind of code was scanned, for tracking: the content itself (shared
 * bean data, foreign links, Wi-Fi access) never leaves the device.
 */
export function scannedCodeKind(scanned: string | undefined): ScannedCodeKind {
  const code = scanned ?? '';
  const link = code.toLowerCase();
  if (
    link.includes('?qr=') ||
    link.startsWith('beanconqueror://add_bean_online')
  ) {
    return 'ROASTER_BEAN';
  }
  if (
    link.includes('?shareuserbean0=') ||
    link.startsWith('beanconqueror://add_user_bean')
  ) {
    return 'SHARED_BEAN';
  }
  if (beanCodeLink(internalLinkFromNfcTagLink(code) ?? code)) {
    return 'BEAN_CODE';
  }
  return 'UNKNOWN';
}
