import { inject, InjectionToken } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { NavController } from '@ionic/angular';

/** The right column beside the list of the methods, which shows the pages of a machine itself. */
export interface MachinePlace {
  /** The page shown on top, as the path of its route. */
  readonly path: () => readonly string[];
  /** Goes to a page: on top of those shown, or back to it where it is one of them. */
  open(path: readonly string[]): void;
  /** Goes back by one page. */
  back(): void;
  /** Shows the method again. */
  close(): void;
}

export const MACHINE_PLACE = new InjectionToken<MachinePlace>('MACHINE_PLACE');

/** How a page of a machine reads its path and leads on. */
export interface MachineWay {
  /** Beside the list, whose title is the heading of the page. */
  readonly inPane: boolean;
  readonly uuid: string | undefined;
  readonly group: string;
  readonly profile: string;
  forward(path: string[]): Promise<void>;
  /** To this page, also when the one shown was opened from elsewhere; without one by a step. */
  back(path?: string | string[]): Promise<void>;
  /** From the first page, up to what is above all of them. */
  leave(path: string | string[]): Promise<void>;
}

/** What a path says: /home/profile/preparations, the uuid, and what of its machine. */
function namedIn([, uuid, , , ...rest]: readonly string[]) {
  return rest[0] === 'library'
    ? { uuid, group: rest[1] ?? '', profile: '' }
    : { uuid, group: '', profile: rest[0] ?? '' };
}

/**
 * The way through the pages of a machine, which are routes of their own on a phone and lie in
 * the right column on a wide tablet. To be called in an injection context.
 */
export function machineWay(): MachineWay {
  const place = inject(MACHINE_PLACE, { optional: true });
  if (place) {
    return {
      inPane: true,
      ...namedIn(place.path()),
      forward: (path) => Promise.resolve(place.open(path)),
      back: (path) =>
        Promise.resolve(path ? place.open([path].flat()) : place.back()),
      leave: () => Promise.resolve(place.close()),
    };
  }
  const navigation = inject(NavController);
  const params = inject(ActivatedRoute, { optional: true })?.snapshot.paramMap;
  return {
    inPane: false,
    uuid: params?.get('uuid') ?? undefined,
    group: params?.get('group') ?? '',
    profile: params?.get('profile') ?? '',
    forward: async (path) => void (await navigation.navigateForward(path)),
    back: async (path) =>
      path ? void (await navigation.navigateBack(path)) : navigation.back(),
    leave: async (path) => void (await navigation.navigateBack(path)),
  };
}
