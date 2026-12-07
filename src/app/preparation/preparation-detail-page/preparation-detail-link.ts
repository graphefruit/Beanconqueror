/** The list of the methods, in the stack of the profile tab. */
export const PREPARATIONS_PATH = '/home/profile/preparations';

/**
 * The detail page of the method `uuid`, for `routerLink` or
 * `NavController.navigateForward`.
 */
export function preparationDetailLink(uuid: string): string[] {
  return [PREPARATIONS_PATH, uuid];
}

/** The machine page of the method `uuid`. */
export function preparationMachineLink(uuid: string): string[] {
  return [...preparationDetailLink(uuid), 'machine'];
}
