import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';

import type { Position } from '@capacitor/geolocation';

import type { IBrewCoordinates } from '../../../interfaces/brew/iBrewCoordinates';
import { UILog } from '../../../services/uiLog';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormSources } from './brew-form-sources';

/** Where a brew is made, asked for as its form opens if the user has set that. */
@Injectable()
export class BrewPlace {
  private readonly settings = inject(BrewFormSources).settings;
  private readonly editor = inject(BrewEntryEditor);
  private readonly log = inject(UILog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly found = signal<IBrewCoordinates | undefined>(undefined);

  constructor() {
    const brew = inject(BrewEntryState);
    const uuid = computed(() => brew.entry().uuid);
    effect(() => {
      const place = this.found();
      if (place) {
        // Each brew of this form gets it, also one that is begun anew.
        uuid();
        untracked(() => this.editor.setPlace(place));
      }
    });
  }

  /** Nothing waits for the answer, and nobody is told where there is none. */
  public async find(): Promise<void> {
    if (!this.settings().track_brew_coordinates) {
      return;
    }
    if (!(await this.ask(true)) && !this.destroyRef.destroyed) {
      this.log.error('BREW - Try to get coordinates with low accuracy');
      await this.ask(false);
    }
  }

  private async ask(enableHighAccuracy: boolean): Promise<boolean> {
    try {
      // Loaded only here: on import the plugin watches every change of the page.
      const { Geolocation } = await import('@capacitor/geolocation');
      const position = await Geolocation.getCurrentPosition({
        maximumAge: 3000,
        timeout: 5000,
        enableHighAccuracy,
      });
      this.found.set(placeOf(position));
      // Without the values: the user can export the log and send it on.
      this.log.info('BREW - Coordinates found');
      return true;
    } catch (error) {
      this.log.error('BREW - No Coordinates found', error);
      return false;
    }
  }
}

/** In the format of a stored brew, without what else a phone may tell. */
function placeOf({ coords }: Position): IBrewCoordinates {
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracy: coords.accuracy,
    altitude: coords.altitude,
    altitudeAccuracy: coords.altitudeAccuracy,
    heading: coords.heading,
    speed: coords.speed,
  };
}
