/** The list of the grinders, in the stack of the profile tab. */
export const MILLS_PATH = '/home/profile/mills';

/** The detail page of the grinder `uuid`, for `NavController.navigateForward`. */
export function millDetailLink(uuid: string): string[] {
  return [MILLS_PATH, uuid];
}

/** The page of its Bluetooth grinder. */
export function grinderPageLink(uuid: string): string[] {
  return [MILLS_PATH, uuid, 'connection'];
}
