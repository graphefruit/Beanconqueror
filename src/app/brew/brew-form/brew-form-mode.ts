import { InjectionToken } from '@angular/core';

import {
  BREW_FORM,
  STORED_BREW,
  type BrewMode,
} from '../../../brew-session/brew-modes';

/**
 * What differs between the form of a new brew and that of a stored one. The parts get data and
 * never ask which one they are in.
 */
export interface BrewFormMode {
  /** Of its session; it says as well whether the brew is a stored one. */
  readonly session: BrewMode;
  /** The key of its title. */
  readonly title: string;
  /** It saves itself some seconds after the shot, where the user has set that. */
  readonly savesItself: boolean;
  /** What was begun can wait for the next "+". */
  readonly keepsDraft: boolean;
}

export const NEW_BREW: BrewFormMode = {
  session: BREW_FORM,
  title: 'ADD_BREW',
  savesItself: true,
  keepsDraft: true,
};

export const EDITED_BREW: BrewFormMode = {
  session: STORED_BREW,
  title: 'BREW_FORM.EDIT',
  savesItself: false,
  keepsDraft: false,
};

export const BREW_FORM_MODE = new InjectionToken<BrewFormMode>(
  'new or stored brew',
);
