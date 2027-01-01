import { inject, Service, Type } from '@angular/core';

import { ModalController } from '@ionic/angular';

import type { Blend } from '../app/beans/bean-chooser/blend';
import { SelectResult } from '../app/equipment/selection-state';
import type { SheetKey } from '../components/ui/sheet-keys/sheet-keys.component';
import { openSheet } from '../components/ui/sheet/open-sheet';
import type { Sentence } from '../interfaces/i18n/sentence';
import { ScreenLoader } from './screenLoader/screen-loader.service';
import { TabletLayoutService } from './tabletLayout/tablet-layout.service';

/** What the choosers of a list have in common. */
interface Choosing {
  /** The chosen ones, by uuid. */
  readonly selectedValues: readonly string[];
  /** Several can be ticked. */
  readonly multiple?: boolean;
  /** Archived ones are on offer as well. */
  readonly showFinished?: boolean;
}

/** What can be chosen, each with what its chooser is told: the inputs of that. */
export interface ChooserInputs {
  readonly bean: Choosing & {
    /** Those that are not on offer, such as the other beans of a blend. */
    readonly excluded?: readonly string[];
    /** Its heading; none for "Choose bean". */
    readonly title?: string;
    /** A sentence below that. */
    readonly lead?: Sentence;
    /** The beans of a brew, to which each tap adds one. */
    readonly blend?: Blend;
    /** The last grind size of the chosen one. */
    readonly last?: string;
    /** What else can be done, at the foot of the sheet. */
    readonly keys?: readonly SheetKey[];
  };
  readonly mill: Choosing & {
    /** A grinder with two active burrs or more has a row for each of them. */
    readonly withBurrs?: boolean;
    readonly selectedBurr?: string;
    /** The burrs of a stored brew stay on offer, also archived ones. */
    readonly keepsBurr?: boolean;
    /** The method whose grinders come first. */
    readonly preparationId?: string;
  };
  readonly water: Choosing;
  readonly preparation: Choosing;
  readonly 'preparation-tool': Omit<Choosing, 'multiple'> & {
    /** The method whose tools are on offer, or else the methods. */
    readonly preparationId?: string;
    readonly preparationIds?: readonly string[];
  };
  readonly vessel: {
    /** The vessel of the brew, '' for none. */
    readonly chosen: string;
    /** The method whose last vessels come first. */
    readonly preparationId?: string;
  };
}

export type ChooserKind = keyof ChooserInputs;

export interface EntityChoice {
  /** By uuid; none for "No vessel", or where the last tick was taken away. */
  readonly uuids: readonly string[];
  /** The burrs of the row, where a grinder has a choice of them. */
  readonly burr?: string;
  /** The key at the foot that was pressed; the chosen ones are as they were. */
  readonly pressed?: string;
}

/**
 * The chooser of beans closes with the choice, that of vessels with a uuid alone, '' for none, and
 * those from before with their own names.
 */
type Answer =
  string | EntityChoice | (SelectResult & { readonly selected_burr?: string });

/** Closes itself by this id, as those from before do. */
interface ClosesById {
  readonly COMPONENT_ID: string;
  /** Has the head of a sheet, so it is never a page. */
  readonly IS_SHEET?: boolean;
}
export type Chooser = Type<unknown> & ClosesById;

const CHOOSERS: Record<
  ChooserKind,
  () => Promise<Type<unknown> & Partial<ClosesById>>
> = {
  bean: () =>
    import('../app/beans/bean-chooser/bean-chooser.component').then(
      (file) => file.BeanChooserComponent,
    ),
  mill: () =>
    import('../app/mill/mill-modal-select/mill-modal-select.component').then(
      (file) => file.MillModalSelectComponent,
    ),
  water: () =>
    import('../app/water-section/water/water-modal-select/water-modal-select.component').then(
      (file) => file.WaterModalSelectComponent,
    ),
  preparation: () =>
    import('../app/preparation/preparation-modal-select/preparation-modal-select.component').then(
      (file) => file.PreparationModalSelectComponent,
    ),
  'preparation-tool': () =>
    import('../app/preparation/preparation-tool-modal-select/preparation-tool-modal-select.component').then(
      (file) => file.PreparationToolModalSelectComponent,
    ),
  vessel: () =>
    import('../app/vessel/vessel-chooser/vessel-chooser.component').then(
      (file) => file.VesselChooserComponent,
    ),
};

function choiceOf(answer?: Answer): EntityChoice | undefined {
  if (typeof answer === 'string') {
    return { uuids: answer ? [answer] : [] };
  }
  if (!answer) {
    return undefined;
  }
  return 'selected_values' in answer
    ? { uuids: answer.selected_values, burr: answer.selected_burr }
    : answer;
}

/** Lets the user choose a bean, a method, a grinder … from its list. */
@Service()
export class EntityChooser {
  private readonly modalController = inject(ModalController);
  private readonly loader = inject(ScreenLoader);
  private readonly tablet = inject(TabletLayoutService).tablet;

  private isChoosing = false;

  /**
   * In the form of a brew: as a sheet, whose code comes with the first tap. `above` is the bar of
   * a brew that runs, which stays in use. Gives what was chosen; undefined when the sheet was
   * closed without a choice, or could not be loaded, which the user is told. A second tap before
   * the sheet covers what was tapped opens no second one. `end` closes it without a choice.
   */
  public async choose<K extends ChooserKind>(
    kind: K,
    inputs: ChooserInputs[K],
    above?: HTMLElement,
    end?: AbortSignal,
  ): Promise<EntityChoice | undefined> {
    if (this.isChoosing) {
      return undefined;
    }
    this.isChoosing = true;
    try {
      const chooser = await this.loader.load(CHOOSERS[kind]);
      if (!chooser) {
        return undefined;
      }
      return await this.askInSheet(chooser, inputs, above);
    } finally {
      this.isChoosing = false;
    }
  }

  /** Elsewhere, with a chooser that is there already: as a page of its own, unless it is a sheet. */
  public async chooseOnPage(
    chooser: Chooser,
    inputs: ChooserInputs[ChooserKind],
  ): Promise<EntityChoice | undefined> {
    if (chooser.IS_SHEET) {
      return this.askInSheet(chooser, inputs);
    }
    const modal = await this.modalController.create({
      component: chooser,
      componentProps: { ...inputs },
      id: chooser.COMPONENT_ID,
      showBackdrop: true,
    });
    await modal.present();
    const { data } = await modal.onWillDismiss<Answer>();
    return choiceOf(data);
  }

  private async askInSheet(
    chooser: Type<unknown> & Partial<ClosesById>,
    inputs: ChooserInputs[ChooserKind],
    above?: HTMLElement,
  ): Promise<EntityChoice | undefined> {
    const { data } = await openSheet<Answer>(this.modalController, {
      component: chooser,
      props: { ...inputs },
      id: chooser.COMPONENT_ID,
      tablet: this.tablet(),
      above,
    });
    return choiceOf(data);
  }
}
