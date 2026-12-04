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
