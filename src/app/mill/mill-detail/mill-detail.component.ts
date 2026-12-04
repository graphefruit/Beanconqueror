import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { IonItem, IonLabel, IonList } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import { map } from 'rxjs';

import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../components/ui/value-row/value-row.component';
import { IMill } from '../../../interfaces/mill/iMill';
import { UIImage } from '../../../services/uiImage';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { burrUses, installedBurr } from '../../../stores/mills/burr-rules';
import { grindScaleOf } from '../../../stores/mills/grind-scale';
import { mergedInto } from '../../../stores/mills/merge-rules';
import { countKey, millCardFacts } from '../../../stores/mills/mill-card-rules';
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

const KIND_KEYS = {
  hand: 'MILL_KIND_HAND',
  electric: 'MILL_KIND_ELECTRIC',
} as const;

/** A row that opens the form at its field. */
interface FieldRow {
  readonly focus: MillFormFocus;
  readonly label: string;
  readonly value: string;
  readonly said: string;
}

/**
 * What the grinder detail shows below its head: the first
 * photo, the values of its card, the burrs from the second one on, the grind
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
    IonItem,
    IonLabel,
    IonList,
  ],
  styleUrl: './mill-detail.component.scss',
  template: `
    @if (photo(); as path) {
      <button
        type="button"
        class="photo"
        [attr.aria-label]="photoSaid()"
        (click)="showPhotos()"
      >
        <async-image class="cover" [filePath]="path" aria-hidden="true" />
        @if (photoCount() > 1) {
          <span class="count" aria-hidden="true">1 / {{ photoCount() }}</span>
        }
      </button>
    }
    @if (heading()) {
      <h1 class="title">{{ heading() }}</h1>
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
  private readonly millStore = inject(MillStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly translate = inject(TranslateService);
  private readonly uiImage = inject(UIImage);

  public readonly mill = input.required<DeepReadonly<IMill>>();
  /** The name as the page title below the photo, where the head has none. */
  public readonly heading = input('');
  /** A value asks to open the form at its field. */
  public readonly edit = output<MillFormFocus>();

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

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
  protected readonly photoSaid = computed(() =>
    this.t('MILL_DETAIL_PHOTO_SAY', {
      count: this.photoCount(),
      name: this.mill().name,
    }),
  );

  /** Kind, or the installed burrs, and the scale; where a merged one went. */
  protected readonly meta = computed(() => {
    const facts = this.facts();
    const mill = this.mill();
    const into = mill.finished
      ? mergedInto(this.millStore.entries(), mill.config.uuid)
      : undefined;
    return [
      into ? this.t('MILL_CARD_MERGED', { name: into.name }) : '',
      facts.installed
        ? this.t('MILL_CARD_INSTALLED', { name: facts.installed })
        : facts.kind
          ? this.t(KIND_KEYS[facts.kind])
          : '',
      this.t(facts.scaleKey),
    ]
      .filter((part) => part !== '')
      .join(' · ');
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
          at === undefined || at < 0
            ? '–'
            : moment.unix(at).format(this.settings().date_format),
      },
      { label: 'LAST_USED_GRIND_SIZE_SETTING', value: facts.lastGrind ?? '–' },
    ];
  });

  protected readonly burrs = computed(() => {
    const mill = this.mill();
    const uses = burrUses(this.millBrews(), mill);
    return detailBurrs(mill, uses, installedBurr(mill, uses)?.config.uuid).map(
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

  /** Scale, speed range, brews, last grind size and ground kilograms. */
  private burrFacts(burr: DetailBurr): string[] {
    const mill = this.mill();
    const scale = scaleSummary(burr.scale, this.language());
    const speed = mill.has_adjustable_speed
      ? mill.burrs?.find((one) => one.config.uuid === burr.uuid)?.speed_range
      : undefined;
    const brews = countKey('MILL_CARD_SAY_BREWS', burr.brews);
    return [
      this.t(scale.key, scale.params),
      speed
        ? this.t('MILL_DETAIL_SPEED_RANGE', {
            min: this.number(speed.min),
            max: this.number(speed.max),
          })
        : '',
      this.t(brews.key, { count: this.number(burr.brews) }),
      burr.lastGrind
        ? this.t('MILL_DETAIL_LAST', { grind: burr.lastGrind })
        : '',
      this.t('MILL_DETAIL_KG_GROUND', {
        kg: numberText(burr.grams / 1000, this.language(), { min: 1, max: 1 }),
      }),
    ].filter((part) => part !== '');
  }

  protected readonly fields = computed((): FieldRow[] => {
    const mill = this.mill();
    const withBurrs = (mill.burrs?.length ?? 0) > 1;
    const short = scaleSummary(grindScaleOf(mill), this.language());
    const scale = withBurrs
      ? this.t('MILL_DETAIL_SCALE_PER_BURR')
      : this.t(short.key, short.params);
    const speed = mill.has_adjustable_speed
      ? mill.speed_range && !withBurrs
        ? this.t('MILL_DETAIL_SPEED_RANGE', {
            min: this.number(mill.speed_range.min),
            max: this.number(mill.speed_range.max),
          })
        : this.t('MILL_DETAIL_ON')
      : this.t('MILL_DETAIL_OFF');
    const timer = this.t(mill.has_timer ? 'MILL_DETAIL_ON' : 'MILL_DETAIL_OFF');
    const row = (
      focus: MillFormFocus,
      label: string,
      value: string,
    ): FieldRow => ({
      focus,
      label: this.t(label),
      value,
      said: `${this.t(label)}, ${value}, ${this.t('EDIT')}`,
    });
    return [
      row('scale', 'MILL_SCALE', scale),
      row('speed', 'MILL_SPEED', speed),
      row('timer', 'MILL_TIMER', timer),
    ];
  });

  protected async showPhotos(): Promise<void> {
    await this.uiImage.viewPhotos(toLegacyMill(this.mill()));
  }

  private number(value: number): string {
    return numberText(value, this.language(), { max: 0 });
  }

  private t(key: string, params?: Record<string, unknown>): string {
    this.language();
    return this.translate.instant(key, params) as string;
  }
}
