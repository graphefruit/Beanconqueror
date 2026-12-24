/** The Acaia connection mode that uses the Acaia Open Protocol. */
export const ACAIA_MODE_OPEN = 'V3';

/** Whether `mode` connects Acaia scales over the Acaia Open Protocol. */
export function isAcaiaOpenMode(mode: string | undefined): boolean {
  return mode === ACAIA_MODE_OPEN;
}

/**
 * The Acaia connection modes offered on this platform: iOS offers the open
 * protocol mode and both legacy modes; Android offers only the open protocol
 * mode and the single legacy mode it implements.
 */
export function acaiaModeOptions(
  isIos: boolean,
): readonly { readonly value: string; readonly label: string }[] {
  const open = {
    value: ACAIA_MODE_OPEN,
    label: 'SMART_SCALE_ACAIA_CONNECTION_MODE_V3',
  };
  const v1 = { value: 'V1', label: 'SMART_SCALE_ACAIA_CONNECTION_MODE_V1' };
  return isIos
    ? [
        open,
        {
          value: 'V2',
          label: 'SMART_SCALE_ACAIA_CONNECTION_MODE_V2_PREVIOUS',
        },
        v1,
      ]
    : [open, v1];
}

/**
 * The Acaia connection mode shown in the choice control: an existing Android
 * installation that stored the former default stays on the legacy path, which
 * Android offers under the old connection mode.
 */
export function effectiveAcaiaMode(
  mode: string | undefined,
  isIos: boolean,
): string {
  if (!mode || isAcaiaOpenMode(mode)) {
    return ACAIA_MODE_OPEN;
  }
  if (!isIos) {
    return 'V1';
  }
  return mode === 'V1' ? 'V1' : 'V2';
}
