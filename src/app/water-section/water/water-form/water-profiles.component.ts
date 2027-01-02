import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IonButton, IonContent, IonHeader, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { Water } from '../../../../classes/water/water';
import { HeaderComponent } from '../../../../components/header/header.component';
import { BarTitleComponent } from '../../../../components/list-head/bar-title.component';
import { ListHeadComponent } from '../../../../components/list-head/list-head.component';
import { largeTextOfApp } from '../../../../components/ui/cell-grid/large-text';
import { EmptyStateComponent } from '../../../../components/ui/empty-state/empty-state.component';
import { GroupHeadComponent } from '../../../../components/ui/group-head/group-head.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { WATER_TYPES } from '../../../../enums/water/waterTypes';
import {
  announceHits,
  hitsText,
} from '../../../../services/a11y/announce-hits';
import { nameMatches } from '../../../../stores/core/name-match';
import {
  WATER_FIELD_LABELS,
  waterAmount,
  WaterField,
  waterPartText,
  waterSubline,
} from '../../../../stores/waters/water-card-rules';
import {
  presetFields,
  WATER_PRESETS,
} from '../../../../stores/waters/water-presets';
import { waterPicture } from '../../../../stores/waters/water-rules';
import { WaterWording } from '../water-wording';

/** A profile to start a new water from. */
interface PresetRow {
  readonly type: WATER_TYPES;
  readonly group: 'tww' | 'more';
  /** Within its group, without the maker. */
  readonly name: string;
  readonly lines: readonly string[];
  /** Name and values in words: a screen reader would read the "·" between them. */
  readonly said: string;
  readonly icon: string;
  readonly image?: string;
}

/**
 * What a new water starts from, in the place of its form: custom water, then the profiles
 * in their groups, each with its pack and its values, and a search for them.
 */
@Component({
  selector: 'app-water-profiles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    BarTitleComponent,
    EmptyStateComponent,
    GroupHeadComponent,
    HeaderComponent,
    ListHeadComponent,
    ThumbComponent,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
  ],
  templateUrl: './water-profiles.component.html',
  styleUrl: './water-profiles.component.scss',
})
export class WaterProfilesComponent {
  private readonly words = inject(WaterWording);
  private readonly translate = inject(TranslateService);

  public readonly titleId = input.required<string>();
  /** Beside the list of the waters, below its title. */
  public readonly inPane = input(false);
  /** The profile chosen; null for a custom water. */
  public readonly picked = output<WATER_TYPES | null>();
  /** "×" was tapped. */
  public readonly closed = output();

  protected readonly large = largeTextOfApp();
  private readonly listHead = viewChild.required(ListHeadComponent);

  protected readonly query = signal('');
  protected readonly presetCount = WATER_PRESETS.length;
  private readonly presetRows = computed((): PresetRow[] =>
    WATER_PRESETS.map((preset) => {
      const fields = Object.assign(new Water(), presetFields(preset));
      const tds = { value: preset.tds, unit: 'TDS' };
      const name = this.words.t(
        preset.group === 'tww'
          ? `WATER_TYPE_SHORT_${preset.type}`
          : `WATER_TYPE_${preset.type}`,
      );
      return {
        type: preset.type,
        group: preset.group,
        name,
        lines: [
          waterSubline(fields, 0, this.words.shown())
            .map(waterPartText)
            .join(' · '),
          `${this.words.t(WATER_FIELD_LABELS.tds)} ${this.words.amount(tds)}`,
        ],
        said: this.words.t('WATER_FORM_PROFILE_SCREEN_READER', {
          profileName: name,
          generalHardness: this.said(fields, 'general_hardness'),
          totalAlkalinity: this.said(fields, 'total_alkalinity'),
          dissolvedSolids: this.words.amountSaid(tds),
        }),
        ...waterPicture(preset.type),
      };
    }),
  );
  /**
   * Third Wave Water, then the others, each with the profiles whose name
   * has a word starting with the search, and their number.
   */
  protected readonly presetGroups = computed(() => {
    const query = this.query();
    const found = this.presetRows().filter((row) =>
      nameMatches(this.words.t(`WATER_TYPE_${row.type}`), query),
    );
    return (['tww', 'more'] as const)
      .map((group) => {
        const rows = found.filter((row) => row.group === group);
        const title = this.words.t(
          group === 'tww'
            ? 'WATER_FORM_PROFILES_TWW'
            : 'WATER_FORM_PROFILES_MORE',
        );
        return {
          key: group,
          title,
          said: this.words.t('WATER_FORM_PROFILES_SAY', {
            group: title,
            count: rows.length,
          }),
          rows,
        };
      })
      .filter((group) => group.rows.length > 0);
  });

  /** Every profile has a hardness and an alkalinity. */
  private said(water: Water, field: WaterField): string {
    const amount = waterAmount(water, field);
    return amount ? this.words.amountSaid(amount) : '';
  }

  public constructor() {
    addIcons({ chevronForwardOutline, closeOutline });
    // That nothing is found is said by the empty state.
    announceHits(this.query, () => {
      const found = this.presetGroups().reduce(
        (sum, group) => sum + group.rows.length,
        0,
      );
      return this.query().trim() !== '' && found > 0
        ? hitsText(this.translate, found)
        : undefined;
    });
  }

  protected resetSearch(): void {
    this.query.set('');
    this.listHead().focusSearch();
  }
}
