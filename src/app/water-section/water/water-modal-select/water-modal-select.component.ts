import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { ModalController } from '@ionic/angular';

import type { IWater } from '../../../../interfaces/water/iWater';
import { addedBy } from '../../../../stores/core/added-entry';
import { listPicture } from '../../../../stores/core/list-picture';
import type { DeepReadonly } from '../../../../stores/core/read-only';
import { spokenName } from '../../../../stores/preparations/preparation-card-rules';
import {
  waterPartText,
  waterSubline,
  type WaterWords,
} from '../../../../stores/waters/water-card-rules';
import {
  waterLists,
  waterPicture,
} from '../../../../stores/waters/water-rules';
import { WaterStore } from '../../../../stores/waters/water.store';
import { PickSheetComponent } from '../../../equipment/pick-sheet/pick-sheet.component';
import type {
  PickBlock,
  PickView,
} from '../../../equipment/pick-sheet/pick-view';
import { WaterFormComponent } from '../water-form/water-form.component';
import { WaterWording } from '../water-wording';

/** The water of a brew: each with its hardness, by name as on the water page. */
@Component({
  selector: 'app-water-modal-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PickSheetComponent],
  template: `
    <app-pick-sheet
      [view]="view"
      [picked]="selectedValues()[0]"
      [add]="addNew"
    />
  `,
})
export class WaterModalSelectComponent {
  private readonly modalController = inject(ModalController);
  private readonly waters = inject(WaterStore).entries;
  private readonly words = inject(WaterWording);

  public static readonly COMPONENT_ID = 'water-modal-select';

  public readonly showFinished = input(false);
  public readonly selectedValues = input<readonly string[]>([]);

  protected readonly view = computed((): PickView => {
    const { t } = this.words;
    const { open, archive } = waterLists(this.waters());
    const [chosen] = this.selectedValues();
    // One that the brew has already stays in sight.
    const kept = this.showFinished()
      ? []
      : archive.filter(({ config }) => config.uuid === chosen);
    return {
      title: t('CHOOSE_WATER'),
      blocks: [
        ...open.map((water) => this.blockOf(water)),
        ...kept.map((water) => this.blockOf(water, t('TAB_ARCHIVE'))),
      ],
      archive: this.showFinished()
        ? archive.map((water) => this.blockOf(water))
        : [],
      add: t('ADD_WATER'),
      search: t('WATER_SEARCH'),
      nothing: (query) => t('WATER_SEARCH_NONE', { query }),
    };
  });

  protected readonly addNew = async (): Promise<string | undefined> => {
    const added = await addedBy(this.waters, () =>
      WaterFormComponent.open(this.modalController, {}),
    );
    return added?.config.uuid;
  };

  private blockOf(water: DeepReadonly<IWater>, ...notes: string[]): PickBlock {
    const { name, config, type } = water;
    const hardness = (words: WaterWords) =>
      waterSubline(water, 0, words).map(waterPartText);
    const shown = hardness(this.words.shown()).join(' · ');
    const said = hardness(this.words.said());
    return {
      rows: [
        {
          key: config.uuid,
          name,
          picture: listPicture(waterPicture(type), water),
          notes: [shown, ...notes].filter((note) => note !== ''),
          said: spokenName([name, ...said, ...notes]),
        },
      ],
    };
  }
}
