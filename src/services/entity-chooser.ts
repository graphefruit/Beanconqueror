import { inject, Injector, Service, Type } from '@angular/core';

import { ModalController } from '@ionic/angular';

import type { Blend } from '../app/beans/bean-chooser/blend';
import { SelectResult } from '../app/equipment/selection-state';
import type { SheetKey } from '../components/ui/sheet-keys/sheet-keys.component';
import { openSheet } from '../components/ui/sheet/open-sheet';
import type { Sentence } from '../interfaces/i18n/sentence';
import { BrewSetup } from './brew-setup.service';
import { ScreenLoader } from './screenLoader/screen-loader.service';
import { TabletLayoutService } from './tabletLayout/tablet-layout.service';

/** What the choosers of a list have in common. */
interface Choosing {
  /** The chosen ones, by uuid. */
  readonly selectedValues: readonly string[];
  /** Archived ones are on offer as well. */
  readonly showFinished?: boolean;
}

/** What can be chosen, each with what its chooser is told: the inputs of that. */
export interface ChooserInputs {
  readonly bean: Choosing & {
    /** Several can be ticked. */
    readonly multiple?: boolean;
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
  readonly 'preparation-tool': Choosing & {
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
 * The choosers of beans and grinders close with the choice, those of a water, a method or a vessel
 * with a uuid alone, '' for none, and those from before with their own names.
 */
type Answer = string | EntityChoice | SelectResult;

/** Closes itself by this id, as those from before do. */
interface ClosesById {
  readonly COMPONENT_ID: string;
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
    ? { uuids: answer.selected_values }
    : answer;
}

/** Lets the user choose a bean, a method, a grinder … from its list. */
@Service()
export class EntityChooser {
  private readonly modalController = inject(ModalController);
  // What sets up a brew is made only once somebody adds something.
  private readonly injector = inject(Injector);
  private readonly loader = inject(ScreenLoader);
  private readonly tablet = inject(TabletLayoutService).tablet;

  private isChoosing = false;

  /**
   * As a sheet, whose code comes with the first tap. `above` is the bar of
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
      return await this.askInSheet(
        chooser,
        { ...inputs, ...this.adding(kind) },
        above,
        end,
      );
    } finally {
      this.isChoosing = false;
    }
  }

  /** With the chooser of beans of the form from before, which is there already: as a page of its own. */
  public async chooseOnPage(
    chooser: Chooser,
    inputs: ChooserInputs['bean'],
  ): Promise<EntityChoice | undefined> {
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

  /** The form of a new one for the choosers that do not open it themselves. */
  private adding(kind: ChooserKind): { readonly add?: () => Promise<void> } {
    return kind === 'mill' || kind === 'preparation'
      ? { add: () => this.injector.get(BrewSetup).add(kind) }
      : {};
  }

  private async askInSheet(
    chooser: Type<unknown> & Partial<ClosesById>,
    props: Record<string, unknown>,
    above?: HTMLElement,
    end?: AbortSignal,
  ): Promise<EntityChoice | undefined> {
    const { data } = await openSheet<Answer>(this.modalController, {
      component: chooser,
      props,
      id: chooser.COMPONENT_ID,
      tablet: this.tablet(),
      above,
      end,
    });
    return choiceOf(data);
  }
}
