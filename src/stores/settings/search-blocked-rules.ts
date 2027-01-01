/** Why the Bluetooth search cannot run. */
export type SearchBlockedReason = 'bluetooth-off' | 'permission';

/** What a look at the phone found; `askable` only where a permission is missing. */
export interface SearchProblem {
  readonly reason: SearchBlockedReason;
  /** False once Android shows no question any more; what does not tell counts as askable. */
  readonly askable?: boolean;
}

/** A reason in the words of the app, with the one thing to do about it; all texts are keys. */
export interface SearchBlocked {
  readonly reason: SearchBlockedReason;
  /** The state of a device, after its name. */
  readonly word: string;
  readonly title: string;
  readonly text: string;
  /** Title and text as one announcement. */
  readonly said: string;
  readonly button: string;
  readonly action: 'search' | 'ask' | 'settings';
  /** The settings of the app may help too, beside the button. */
  readonly settingsToo: boolean;
}

/** iOS does not tell Bluetooth off from not allowed for the app. */
const OFF_OR_NOT_ALLOWED: Omit<SearchBlocked, 'reason'> = {
  word: 'SCALE_SEARCH.BLUETOOTH_OFF_OR_NOT_ALLOWED',
  title: 'SCALE_SEARCH.BLUETOOTH_OFF_OR_NOT_ALLOWED',
  text: 'BLUETOOTH_DEVICE_CHOOSER_HINT.TURN_ON_OR_ALLOW',
  said: 'BLUETOOTH_DEVICE_CHOOSER_HINT.BLUETOOTH_OFF_OR_NOT_ALLOWED_SCREEN_READER',
  button: 'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN',
  action: 'search',
  settingsToo: true,
};
const OFF: Omit<SearchBlocked, 'reason'> = {
  word: 'SCALE_SEARCH.BLUETOOTH_OFF',
  title: 'SCALE_SEARCH.BLUETOOTH_OFF',
  text: 'BLUETOOTH_DEVICE_CHOOSER_HINT.TURN_ON',
  said: 'BLUETOOTH_DEVICE_CHOOSER_HINT.BLUETOOTH_OFF_SCREEN_READER',
  button: 'BLUETOOTH_DEVICE_CHOOSER.SEARCH_AGAIN',
  action: 'search',
  settingsToo: false,
};
const NO_ACCESS = {
  word: 'SCALE_SEARCH.NO_ACCESS',
  title: 'PREPARATION_MACHINE_ERROR_PERMISSION_TITLE',
  text: 'PREPARATION_MACHINE_ERROR_PERMISSION_TEXT',
  said: 'BLUETOOTH_DEVICE_CHOOSER_HINT.NO_ACCESS_SCREEN_READER',
  settingsToo: false,
} as const;

/** `now` where it reads or offers something else than `before`, to announce it. */
export function toldAnew(
  before: SearchBlocked | undefined,
  now: SearchBlocked | undefined,
): SearchBlocked | undefined {
  return now?.said !== before?.said || now?.action !== before?.action
    ? now
    : undefined;
}

/** The same reason reads the same and offers the same wherever the app searches. */
export function searchBlocked(
  reason: SearchBlockedReason,
  platform: 'ios' | 'android',
  askable = true,
): SearchBlocked {
  if (platform === 'ios') {
    return { reason, ...OFF_OR_NOT_ALLOWED };
  }
  if (reason === 'bluetooth-off') {
    return { reason, ...OFF };
  }
  return askable
    ? {
        reason,
        ...NO_ACCESS,
        button: 'PREPARATION_MACHINE_ALLOW_ACCESS',
        action: 'ask',
      }
    : {
        reason,
        ...NO_ACCESS,
        button: 'SCAN_OPEN_SETTINGS',
        action: 'settings',
      };
}
