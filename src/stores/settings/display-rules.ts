/**
 * Whether the app moves less. The system's "reduce motion" always applies;
 * the app's own setting can only add to it, so a user who needs it in one
 * app does not have to turn it on for the whole device.
 */
export function shouldReduceMotion(
  systemPrefers: boolean,
  setting: boolean | undefined,
): boolean {
  return systemPrefers || setting === true;
}

/**
 * Text size, as a share of the default, from which the tab bar shows only its
 * icons. The tab labels stop growing at 14px so that four of them fit a small
 * phone; from Android's "larger" step (130 %) and iOS's xxL (21pt) on, the
 * labels would stay smaller than the text the user asked for.
 */
export const TAB_ICONS_ONLY_MIN_TEXT_SCALE = 1.3;

export function tabBarIconsOnly(textScale: number): boolean {
  return textScale >= TAB_ICONS_ONLY_MIN_TEXT_SCALE;
}

/** What the start reads about the hardware; nothing that identifies the device. */
export interface DeviceHardware {
  readonly platform: 'ios' | 'android' | 'web';
  readonly osVersion: string;
  /** navigator.hardwareConcurrency; undefined where the browser hides it. */
  readonly cores?: number;
  /** navigator.deviceMemory in GB, which Chrome caps at 8; Safari hides it. */
  readonly memoryGb?: number;
}

/**
 * Whether the device draws a blur behind overlays without dropping frames.
 * The Pixel 2 XL (Android 11, 4 GB) dropped frames and must stay slow. On iOS
 * the memory is hidden, so the system version stands in for the hardware:
 * iOS 17 left out the iPhone 8 and X generation.
 */
export function fastDevice(hardware: DeviceHardware): boolean {
  const cores = hardware.cores ?? 0;
  const memoryGb = hardware.memoryGb ?? 0;
  const osMajor = parseInt(hardware.osVersion, 10);
  switch (hardware.platform) {
    case 'ios':
      return osMajor >= 17;
    case 'android':
      return osMajor >= 12 && cores >= 8 && memoryGb >= 8;
    default:
      return cores >= 8 && memoryGb >= 8;
  }
}

/** The blur behind sheets and dialogs: fast devices only, never with less motion. */
export function overlayBlur(fast: boolean, reduceMotion: boolean): boolean {
  return fast && !reduceMotion;
}
