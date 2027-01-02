import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from '@angular/core';

import { ModalController } from '@ionic/angular';

import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import type { IVessel } from '../../../interfaces/vessel/iVessel';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { isArchived } from '../../../stores/core/archive-rules';
import type { DeepReadonly } from '../../../stores/core/read-only';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  recentVesselUuids,
  vesselChoices,
} from '../../../stores/vessels/vessel-choice-rules';
import {
  isUnnamedVessel,
  vesselGrams,
} from '../../../stores/vessels/vessel-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { PickSheetComponent } from '../../equipment/pick-sheet/pick-sheet.component';
import type { PickBlock, PickView } from '../../equipment/pick-sheet/pick-view';
import { VesselFormComponent } from '../vessel-form/vessel-form.component';
import { VesselWording } from '../vessel-wording';

/**
 * The vessel of a brew: those last used with its method, then all others in the sort of their
 * list, each with its empty weight, and "No vessel" last. Closes with the uuid, '' for none. A
 * vessel that is saved from here, a new one or the chosen one once edited, is chosen.
 */
@Component({
  selector: 'app-vessel-chooser',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PickSheetComponent],
  template: `
    <app-pick-sheet
      [view]="view"
      [picked]="chosen()"
      [add]="addNew"
      [act]="edit"
    />
  `,
})
export class VesselChooserComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly modalController = inject(ModalController);
  private readonly vessels = inject(VesselStore).entries;
  private readonly usage = inject(BrewUsageStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly words = inject(VesselWording);

  /** The vessel of the brew, '' for none. */
  public readonly chosen = input<string>('');
  /** The method of the brew, whose last vessels come first. */
  public readonly preparationId = input<string>('');

  private readonly current = computed(() =>
    this.vessels().find(({ config }) => config.uuid === this.chosen()),
  );
  protected readonly view = computed((): PickView => {
    const { t } = this.words;
    const { recent, all } = vesselChoices(
      this.vessels(),
      recentVesselUuids(
        this.usage.storedBrewsOf('method_of_preparation', this.preparationId()),
      ),
      this.chosen(),
      this.usage.byVessel(),
      this.settings().vessel_list_order,
    );
    const current = this.current();
    return {
      title: t('VESSEL.CHOOSE'),
      recent: recent.map((vessel) => this.blockOf(vessel)),
      blocks: all.map((vessel) => this.blockOf(vessel)),
      none: {
        rows: [{ key: '', name: t('VESSEL.NONE'), picture: 'none', notes: [] }],
      },
      archive: [],
      ...(current && {
        act: t('EDIT'),
        actSaid: t('VESSEL.CHOOSE_EDIT_SCREEN_READER', {
          vesselName: this.words.titleSaid(current),
        }),
      }),
      add: t('VESSEL.ADD'),
      search: t('VESSEL.SEARCH'),
      nothing: (query) => t('VESSEL.SEARCH_NONE', { query }),
    };
  });

  protected readonly addNew = async (): Promise<string | undefined> =>
    (await VesselFormComponent.open(this.modalController, {}))?.uuid;

  /** Edits the chosen vessel for all its brews, then keeps it chosen. */
  protected readonly edit = async (): Promise<void> => {
    const vessel = this.current();
    const done =
      vessel &&
      (await VesselFormComponent.open(this.modalController, { vessel }));
    if (done) {
      await closeSheet(this.host.nativeElement, done.uuid, CHOSEN_ROLE);
    }
  };

  private blockOf(vessel: DeepReadonly<IVessel>): PickBlock {
    const grams = vesselGrams(vessel);
    const archived = isArchived(vessel) ? this.words.t('TAB_ARCHIVE') : '';
    const said = isUnnamedVessel(vessel)
      ? this.words.titleSaid(vessel)
      : this.words.labelSaid(vessel);
    return {
      rows: [
        {
          key: vessel.config.uuid,
          name: this.words.title(vessel),
          picture: { icon: 'beanconqueror-nodo-water-jug' },
          notes: archived ? [archived] : [],
          ...(grams > 0 && {
            end: { value: { number: this.words.weight(grams), unit: 'g' } },
          }),
          said: archived ? `${said}, ${archived}` : said,
        },
      ],
    };
  }
}
