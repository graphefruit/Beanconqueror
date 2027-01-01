import { inject } from '@angular/core';

import { NavController } from '@ionic/angular';

import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { ScreenLoader } from '../../../services/screenLoader/screen-loader.service';
import { isUnderWay } from '../../../stores/brews/field-use-rules';
import { sanremoProfilesPath } from '../../sanremo/sanremo-paths';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewEntryState } from '../brew-form/brew-entry-state';
import { BREW_SESSION } from '../brew-form/brew-form-session';
import { BrewLeaving } from '../brew-form/brew-leaving';
import type { MachineErrand } from '../machines/machine-face';
import type { OpenOver } from './machine';

type Errand = (sheet: HTMLElement) => unknown;

/**
 * What the sheet of a machine asks of the form that it lies over. To be called in the injection
 * context of that.
 */
export function machineErrands(
  over: OpenOver,
): (errand: MachineErrand, sheet: HTMLElement) => void {
  const brew = inject(BrewEntryState);
  const editor = inject(BrewEntryEditor);
  const leaving = inject(BrewLeaving);
  const { state } = inject(BREW_SESSION);
  const loader = inject(ScreenLoader);
  const navigation = inject(NavController);
  const method = () => brew.entry().draft.values.method_of_preparation;

  const errands: Partial<Record<MachineErrand, Errand>> = {
    stopAgain: () => editor.stopAgain(),
    // A page would open below the form.
    profiles: async (sheet) => {
      const path = sanremoProfilesPath(method());
      await closeSheet(sheet);
      await leaving.leaveFor(() => navigation.navigateForward(path));
    },
    temperatures: async () => {
      const loaded = await loader.load(
        () =>
          import('../../preparation/machine/sanremo/sanremo-temperatures.component'),
      );
      await (loaded &&
        over(loaded.SanremoTemperaturesComponent, {
          method: method(),
          mayWrite: () => !isUnderWay(state()),
        }));
    },
  };
  return (errand, sheet) => void errands[errand]?.(sheet);
}
