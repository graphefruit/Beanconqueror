import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../components/ui/value-row/value-row.component';
import { IMill } from '../../../interfaces/mill/iMill';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { UIImage } from '../../../services/uiImage';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { AppClock } from '../../../stores/core/app-clock';
import { isArchived } from '../../../stores/core/archive-rules';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  burrUses,
  installedBurr,
  showsBurrChoice,
} from '../../../stores/mills/burr-rules';
import { grindScaleOf, shownGrind } from '../../../stores/mills/grind-scale';
import { mergedInto } from '../../../stores/mills/merge-rules';
import {
  lastUsedText,
  millCardFacts,
  millIllustration,
  millLead,
} from '../../../stores/mills/mill-card-rules';
import {
  DetailBurr,
  detailBurrs,
} from '../../../stores/mills/mill-detail-rules';
import { scaleSummary } from '../../../stores/mills/mill-form-rules';
import { MillStore, toLegacyMill } from '../../../stores/mills/mill.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { SectionTitleComponent } from '../../settings/group/section-title.component';
import { MillFormFocus } from '../mill-form/mill-form.component';
import { MillGrindStatsComponent } from './mill-grind-stats.component';

/** A row that opens the form at its field. */
interface FieldRow {
  readonly focus: MillFormFocus;
  readonly label: string;
  readonly value: string;
  readonly said: string;
}

/**
 * What the grinder detail shows below its head: the first
 * photo or the drawing of the grinder, the values of its card, the burrs from the second one on, the grind
 * statistics and the rows Scale, Speed and Grind timer, which open the form
 * at their field (`edit`). A page on a phone, the right column on a wide
 * tablet and a modal over a brew give it its head.
 */
@Component({
  selector: 'app-mill-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SectionTitleComponent,
    AsyncImageComponent,
    ValueRowComponent,
    MillGrindStatsComponent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
  ],
  styleUrl: '../../equipment/equipment-detail.scss',
  template: `
    @if (photo(); as path) {
      <button
        type="button"
        class="photo bq-detail-photo"
        [attr.aria-label]="photoSaid()"
        (click)="showPhotos()"
      >
        <async-image class="cover" [filePath]="path" aria-hidden="true" />
        @if (photoCount() > 1) {
          <span class="count bq-detail-photo-count" aria-hidden="true"
            >1 / {{ photoCount() }}</span
          >
        }
      </button>
    } @else {
      <!-- Without a photo the drawing on sand, never dark. -->
      <span class="art bq-illu bq-illu--76" aria-hidden="true"
        ><ion-icon [name]="illustration()"
      /></span>
    }
    @if (heading()) {
      <h2 class="title" tabindex="-1" [attr.id]="titleId() || null">
        {{ heading() }}
      </h2>
    }
    @if (meta()) {
      <p class="meta">{{ meta() }}</p>
    }
    <app-value-row class="values" [values]="values()" />

    @if (burrs().length > 0) {
      <app-section-title>{{ 'MILL_BURRS' | translate }}</app-section-title>
      <ion-list class="bq-rows" inset>
        @for (burr of burrs(); track burr.uuid) {
          <ion-item button detail="true" (click)="edit.emit(burr.focus)">
            <span
              class="mark"
              [class.on]="burr.installed"
              slot="start"
              aria-hidden="true"
            ></span>
            <ion-label>
              <span class="visually-hidden">{{ burr.said }}</span>
              <span aria-hidden="true">
                {{ burr.title }}
                <p>{{ burr.line }}</p>
              </span>
            </ion-label>
          </ion-item>
        }
        @if (canChangeBurrs()) {
          <ion-item
            class="change-burrs"
            button
            detail="false"
            aria-haspopup="dialog"
            (click)="changeBurrs.emit()"
          >
            <ion-label>{{ 'MILL_BURR_CHANGE' | translate }}</ion-label>
          </ion-item>
        }
      </ion-list>
    }

    <app-mill-grind-stats [mill]="mill()" (edit)="edit.emit($event)" />

    <app-section-title>{{
      'MILL_SCALE_AND_BREWING' | translate
    }}</app-section-title>
    <ion-list class="bq-rows" inset>
      @for (row of fields(); track row.focus) {
        <ion-item
          button
          detail="true"
          [attr.data-field]="row.focus"
          (click)="edit.emit(row.focus)"
        >
          <ion-label>
            <span class="visually-hidden">{{ row.said }}</span>
            <span class="field" aria-hidden="true">
              <span>{{ row.label }}</span>
              <span class="field-value">{{ row.value }}</span>
            </span>
          </ion-label>
        </ion-item>
      }
    </ion-list>

    @if (mill().note) {
      <app-section-title>{{ 'NOTES' | translate }}</app-section-title>
      <p class="note">{{ mill().note }}</p>
    }
  `,
})
export class MillDetailComponent {
  private readonly usage = inject(BrewUsageStore);
  private readonly today = inject(AppClock).today;
  private readonly millStore = inject(MillStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly t = appText();
  private readonly uiImage = inject(UIImage);

  public readonly mill = input.required<DeepReadonly<IMill>>();
  /** The name below the photo; the bar above names the kind (h1). */
  public readonly heading = input('');
  /** Beside the list: the name is the title of the column by this id. */
  public readonly titleId = input('');
  /** A value asks to open the form at its field. */
  public readonly edit = output<MillFormFocus>();
  /** Asks to install other burrs. */
  public readonly changeBurrs = output<void>();

  private readonly language = appLanguage();

  private readonly millBrews = computed(() =>
    this.usage.storedBrewsOf('mill', this.mill().config.uuid),
  );
  private readonly facts = computed(() =>
    millCardFacts(
      this.mill(),
      this.usage.byMill().get(this.mill().config.uuid),
      () => this.millBrews(),
      this.language(),
    ),
  );

  protected readonly photoCount = computed(
    () => this.mill().attachments?.length ?? 0,
  );
  protected readonly photo = computed(() =>
    this.photoCount() > 0 ? this.mill().attachments[0] : undefined,
  );
  protected readonly illustration = computed(() =>
    millIllustration(this.facts().kind),
  );
  protected readonly photoSaid = computed(() =>
    this.t('MILL_DETAIL_PHOTO_SAY', {
      count: this.photoCount(),
      name: this.mill().name,
    }),
  );

  /** What the grinder is: its kind, the installed burrs or where it went. */
  protected readonly meta = computed(() => {
    const mill = this.mill();
    const into = isArchived(mill)
      ? mergedInto(this.millStore.entries(), mill.config.uuid)
      : undefined;
    return (
      millLead(this.facts(), into?.name ?? '', (key, params) =>
        this.t(key, params),
      ) ?? ''
    );
  });

  protected readonly values = computed((): ValuePair[] => {
    const facts = this.facts();
    const at = facts.lastAt;
    return [
      {
        label: 'PAGE_HOME_TOTAL_BREWS',
        value: numberText(facts.brews, this.language(), { max: 0 }),
      },
      {
        label: 'LAST_USE',
        value:
          lastUsedText(
            at,
            this.settings().date_format,
            (key) => this.t(key),
            moment(this.today()),
          ) ?? '–',
        date: true,
      },
      { label: 'LAST_USED_GRIND_SIZE_SETTING', value: facts.lastGrind ?? '–' },
    ];
  });

  protected readonly canChangeBurrs = computed(() =>
    showsBurrChoice(this.mill()),
  );

  protected readonly burrs = computed(() => {
    const mill = this.mill();
    const uses = burrUses(this.millBrews(), mill);
    return detailBurrs(mill, uses, installedBurr(mill)?.config.uuid).map(
      (burr) => {
        const parts = this.burrFacts(burr);
        const name = [
          burr.name,
          burr.installed ? this.t('MILL_BURR_INSTALLED') : '',
          burr.archived ? this.t('MILL_CARD_SAY_ARCHIVED') : '',
        ].filter((part) => part !== '');
        return {
          uuid: burr.uuid,
          installed: burr.installed,
          focus: `burr:${burr.uuid}` as MillFormFocus,
          title: name.join(' · '),
          line: parts.join(' · '),
          said: [...name, ...parts, this.t('EDIT')].join(', '),
        };
      },
    );
  });

  /**
   * Brews, last grind size and ground kilograms; unused burrs say neither
   * "0 brews" nor "0.0 kg".
   */
  private burrFacts(burr: DetailBurr): string[] {
    const brews = countKey('MILL_CARD_SAY_BREWS', burr.brews, this.language());
    return [
      burr.brews > 0
        ? this.t(brews.key, { count: this.number(burr.brews) })
        : '',
      burr.lastGrind
        ? this.t('MILL_DETAIL_LAST', {
            grind: shownGrind(
              burr.lastGrind,
              grindScaleOf(this.mill()),
              this.language(),
            ),
          })
        : '',
      burr.grams > 0
        ? this.t('MILL_DETAIL_KG_GROUND', {
            kg: numberText(burr.grams / 1000, this.language(), {
              min: 1,
              max: 1,
            }),
          })
        : '',
    ].filter((part) => part !== '');
  }

  protected readonly fields = computed((): FieldRow[] => {
    const mill = this.mill();
    const short = scaleSummary(grindScaleOf(mill), this.language());
    const scale = this.t(short.key, short.params);
    const range =
      mill.has_adjustable_speed && mill.speed_range
        ? mill.speed_range
        : undefined;
    const speed = range
      ? this.speedRange(range, 'MILL_DETAIL_SPEED_RANGE')
      : this.t(
          mill.has_adjustable_speed ? 'MILL_DETAIL_ON' : 'MILL_DETAIL_OFF',
        );
    const timer = this.t(mill.has_timer ? 'MILL_DETAIL_ON' : 'MILL_DETAIL_OFF');
    const row = (
      focus: MillFormFocus,
      label: string,
      value: string,
      heard = value,
    ): FieldRow => ({
      focus,
      label: this.t(label),
      value,
      said: `${this.t(label)}, ${heard}, ${this.t('EDIT')}`,
    });
    return [
      row('scale', 'MILL_SCALE', scale),
      row(
        'speed',
        'MILL_SPEED',
        speed,
        range ? this.speedRange(range, 'MILL_DETAIL_SPEED_RANGE_SAY') : speed,
      ),
      row('timer', 'MILL_TIMER', timer),
    ];
  });

  protected async showPhotos(): Promise<void> {
    await this.uiImage.viewPhotos(toLegacyMill(this.mill()));
  }

  private speedRange(
    range: { readonly min: number; readonly max: number },
    key: string,
  ): string {
    return this.t(key, {
      min: this.number(range.min),
      max: this.number(range.max),
    });
  }

  private number(value: number): string {
    return numberText(value, this.language(), { max: 0 });
  }
}
