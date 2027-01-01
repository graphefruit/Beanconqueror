import { computed, inject, Injector } from '@angular/core';

import { ModalController } from '@ionic/angular';

import {
  ChoiceSheetComponent,
  CHOSEN_ROLE,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import {
  openSheet,
  type SheetOptions,
  type SheetResult,
} from '../../../components/ui/sheet/open-sheet';
import { ScreenLoader } from '../../../services/screenLoader/screen-loader.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { BrewEntryEditor } from '../brew-form/brew-entry-editor';
import { BrewFormDevices } from '../brew-form/brew-form-devices';
import { machineSheetView } from '../brew-form/machine-sheet-view';
import { shownMachine } from '../brew-form/shown-machine';
import type { ChooseAtMachine, MachineParams } from '../machines/machine-face';
import {
  MachineSheetComponent,
  type MachineSheetHost,
} from '../machines/machine-sheet.component';
import { machineErrands } from './machine-errands';
import type { SheetOpener } from './sheet-opener';
import { endOnce } from './until-begun';

/**
 * What is chosen at the machine. Each change goes into the brew at once, as the row of the
 * machine, the plate and the bar show it behind the sheet.
 */
export const open: SheetOpener = async ({ above }) => {
  const shown = shownMachine();
  const { words } = inject(BrewFormDevices);
  const editor = inject(BrewEntryEditor);
  const loader = inject(ScreenLoader);
  const injector = inject(Injector);
  const view = computed(() => machineSheetView(shown(), words()));
  const sheet = sheetsOver(above);
  // What lies over it sets the machine as well, so it goes with the choice.
  const over: OpenOver = async <T>(...asked: Parameters<OpenOver>) => {
    const [component, props, options] = asked;
    const { end, stop } = endOnce(() => !view()?.choice, injector);
    const answer = await sheet<T>(component, props, { ...options, end });
    stop();
    return answer;
  };
  const ask = machineErrands(over);

  const load = shown().face?.sheet;
  const part = load && (await loader.load(load));
  if (!view() || (view().choice && !part)) {
    return;
  }
  const by: MachineSheetHost = {
    part,
    choose: chooseOver(over),
    change: (params) =>
      editor.setParams(params as MachineParams[keyof MachineParams]),
    ask,
  };
  await sheet(MachineSheetComponent, { view, by });
};

/** Opens a sheet of the form, also one over another. */
export type OpenOver = <T>(
  component: SheetOptions['component'],
  props: SheetOptions['props'],
  options?: Pick<SheetOptions, 'tall' | 'end'>,
) => Promise<SheetResult<T>>;

function sheetsOver(above: HTMLElement | undefined): OpenOver {
  const modals = inject(ModalController);
  const { tablet } = inject(TabletLayoutService);
  return (component, props, options) =>
    openSheet(modals, {
      component,
      props,
      tablet: tablet(),
      ...(above && { above }),
      ...options,
    });
}

/** Rows of 60 on a phone. */
const MOST_THAT_FIT = 10;

function chooseOver(over: OpenOver): ChooseAtMachine {
  return async <T>(choice: Parameters<ChooseAtMachine>[0]) => {
    // One that does not fit leaves something of the sheet below it in sight.
    const tall = choice.options.length > MOST_THAT_FIT;
    const { data, role } = await over<T>(
      ChoiceSheetComponent,
      { ...choice },
      { tall },
    );
    return role === CHOSEN_ROLE ? data : undefined;
  };
}
