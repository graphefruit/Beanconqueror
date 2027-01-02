import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import moment from 'moment';

import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_SEGMENT } from '../../../enums/preparations/preparationSegment';
import type { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { appText } from '../../../services/i18n/app-language';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { lastUseOf } from '../../../stores/brews/brew-usage-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { addedBy } from '../../../stores/core/added-entry';
import { AppClock } from '../../../stores/core/app-clock';
import { listPicture } from '../../../stores/core/list-picture';
import type { DeepReadonly } from '../../../stores/core/read-only';
import {
  preparationLastUsed,
  spokenName,
} from '../../../stores/preparations/preparation-card-rules';
import { inListOrder } from '../../../stores/preparations/preparation-list-rules';
import {
  preparationPicture,
  preparationView,
} from '../../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { PickSheetComponent } from '../../equipment/pick-sheet/pick-sheet.component';
import type { PickBlock, PickView } from '../../equipment/pick-sheet/pick-view';

/**
 * The method of a brew: each with its last use and its machine, in the order of the method
 * list, whose first a new brew starts with.
 */
@Component({
  selector: 'preparation-modal-select',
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
export class PreparationModalSelectComponent {
  private readonly methods = inject(PreparationStore).entries;
  private readonly usage = inject(BrewUsageStore).byPreparation;
  private readonly settings = inject(SettingsStore).settings;
  private readonly today = inject(AppClock).today;
  private readonly helper = inject(UIPreparationHelper);
  private readonly t = appText();

  public static readonly COMPONENT_ID = 'preparation-modal-select';

  public readonly selectedValues = input<readonly string[]>([]);
  public readonly showFinished = input(false);

  protected readonly view = computed((): PickView => {
    const methods = this.methods();
    const { OPEN, ARCHIVED } = this.settings().preparation_sort;
    const [chosen] = this.selectedValues();
    const { ARCHIVE } = PREPARATION_SEGMENT;
    const archive = preparationView(ARCHIVE, methods, '', ARCHIVED);
    // One that the brew has already stays in sight.
    const kept = this.showFinished()
      ? []
      : archive.filter(({ config }) => config.uuid === chosen);
    return {
      title: this.t('CHOOSE_PREPARATION'),
      blocks: [
        ...inListOrder(methods, this.usage(), OPEN)
          .filter((method) => !archive.includes(method))
          .map((method) => this.blockOf(method)),
        ...kept.map((method) => this.blockOf(method, this.t('TAB_ARCHIVE'))),
      ],
      archive: this.showFinished()
        ? archive.map((method) => this.blockOf(method))
        : [],
      add: this.t('ADD_PREPARATION'),
      search: this.t('PREPARATION_LIST_SEARCH'),
      nothing: (query) => this.t('PREPARATION_LIST_NO_HITS', { query }),
    };
  });

  protected readonly addNew = async (): Promise<string | undefined> => {
    const added = await addedBy(this.methods, () =>
      this.helper.addPreparation(),
    );
    return added?.config.uuid;
  };

  private blockOf(
    method: DeepReadonly<IPreparation>,
    ...notes: string[]
  ): PickBlock {
    const { uuid } = method.config;
    const format = this.settings().date_format;
    const when = preparationLastUsed(
      lastUseOf(this.usage().get(uuid)),
      this.t,
      { date: format, withYear: format },
      moment(this.today()),
    );
    const type = method.connectedPreparationDevice?.type;
    const machine =
      type && type !== PreparationDeviceType.NONE
        ? this.t(`PREPARATION_DEVICE.TYPE.${type}`)
        : '';
    const used = when
      ? this.t('EQUIPMENT_CHOICE_LAST_USE', { when })
      : this.t('EQUIPMENT_CHOICE_NEVER_USED');
    const { name } = method;
    const connected =
      machine && this.t('PREPARATION_CONNECTED_TO', { name, device: machine });
    return {
      rows: [
        {
          key: uuid,
          name,
          said: spokenName([connected || name, used, ...notes]),
          picture: listPicture(preparationPicture(method.type), method),
          notes: [
            used,
            ...(machine
              ? [this.t('EQUIPMENT_CHOICE_MACHINE', { machine })]
              : []),
            ...notes,
          ],
        },
      ],
    };
  }
}
