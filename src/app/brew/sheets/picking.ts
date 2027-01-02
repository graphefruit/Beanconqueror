import { inject, type Signal } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { BrewSetup } from '../../../services/brew-setup.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { addedBy } from '../../../stores/core/added-entry';
import type { SetupStep } from '../../../stores/home/home-rules';
import { PickSheetComponent } from '../../equipment/pick-sheet/pick-sheet.component';
import type { PickView } from '../../equipment/pick-sheet/pick-view';
import { untilBegun } from './until-begun';

export interface Picking {
  readonly view: Signal<PickView>;
  readonly picked: string;
  /** What its form is called, and what there is by now. */
  readonly step: SetupStep;
  readonly stored: () => readonly {
    readonly config: { readonly uuid: string };
  }[];
  /** The key of one that was added. */
  readonly keyOf: (uuid: string) => string;
  /** Does what the view offers with what is chosen. */
  readonly act?: () => Promise<void>;
  /** The bar of a brew that runs, which stays in use. */
  readonly above?: HTMLElement;
}

/**
 * Lets somebody choose from a list; resolves to the key of the row, undefined where the sheet was
 * closed without another one, or as the brew has begun. To be called in the injection context of the form.
 */
export async function pick({
  view,
  picked,
  step,
  stored,
  keyOf,
  act,
  above,
}: Picking): Promise<string | undefined> {
  const setup = inject(BrewSetup);
  const { end, stop } = untilBegun();
  const add = async () => {
    const added = await addedBy(stored, () => setup.add(step));
    return added && keyOf(added.config.uuid);
  };
  const { data, role } = await openSheet<string>(inject(ModalController), {
    component: PickSheetComponent,
    props: { view, picked, add, act },
    tablet: inject(TabletLayoutService).tablet(),
    focus: 'title',
    end,
    ...(above && { above }),
  });
  stop();
  // What the brew has already is no choice.
  return role === CHOSEN_ROLE && data !== picked ? data : undefined;
}
