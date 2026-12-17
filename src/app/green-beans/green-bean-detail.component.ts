import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { PhotoViewComponent } from '../../components/photo-view/photo-view.component';
import { RoastRowsComponent } from '../../components/roast-rows/roast-rows.component';
import {
  CardRating,
  CardRatingComponent,
} from '../../components/ui/card-marks/card-marks.component';
import {
  CardValue,
  CardValuesComponent,
} from '../../components/ui/card-values/card-values.component';
import { DetailGroupComponent } from '../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../components/ui/detail/detail-head.component';
import { ThumbComponent } from '../../components/ui/thumb/thumb.component';
import { IBean } from '../../interfaces/bean/iBean';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { UIHelper } from '../../services/uiHelper';
import { Part } from '../../stores/beans/bean-card-rules';
import {
  BeanDetailGroupId,
  beanDetailGroups,
  BeanDetailKey,
} from '../../stores/beans/bean-detail-rules';
import {
  BeanFieldKey,
  beanFieldLabel,
} from '../../stores/beans/bean-field-rows-rules';
import { hasPhotos } from '../../stores/beans/bean-rules';
import { BeanStore, toLegacyBean } from '../../stores/beans/bean.store';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import {
  amountValue,
  costValue,
  ratingText,
  settingsDay,
  ValueText,
} from '../../stores/core/value-text';
import {
  greenBeanHead,
  greenBeanStock,
  roastedFrom,
} from '../../stores/green-beans/green-bean-rules';
import { toLegacyGreenBean } from '../../stores/green-beans/green-bean.store';
import {
  roastHistory,
  roastIndex,
  roastStats,
} from '../../stores/roasts/roast-history-rules';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BeanRestComponent } from '../beans/bean-card/bean-rest.component';
import { greenBeanRestLine } from './green-bean-texts';

type GreenBeanEntry = DeepReadonly<IGreenBean>;
type BeanEntry = DeepReadonly<IBean>;

/** The groups of the green bean after its roasts. */
type GroupId = Extract<
  BeanDetailGroupId,
  'origin' | 'purchase' | 'tasting' | 'note' | 'photos'
>;

const HEADINGS: Readonly<Record<GroupId, string>> = {
  origin: 'BEAN_DETAIL_GROUP_ORIGIN',
  purchase: 'BEAN_DETAIL_GROUP_PURCHASE',
  tasting: 'BEAN_DETAIL_GROUP_TASTING',
  note: 'DETAIL_GROUP_NOTE',
  photos: 'DETAIL_GROUP_PHOTOS',
};

/** The values of an origin, in the order of the form. */
const VARIETY: readonly (keyof IBeanInformation & BeanDetailKey)[] = [
  'country',
  'region',
  'farm',
  'farmer',
  'elevation',
  'variety',
  'processing',
  'harvest_time',
  'certification',
  'purchasing_price',
  'fob_price',
];

/** Prices are named in the line of an origin of several: two amounts alike are told apart. */
const PRICES: readonly (keyof IBeanInformation)[] = [
  'purchasing_price',
  'fob_price',
];

const WIDE: readonly BeanDetailKey[] = ['aromatics', 'url', 'certification'];

interface ShownGroup {
  readonly id: GroupId;
  readonly heading: string;
  readonly values: readonly CardValue[];
}

/**
 * The details of a green bean as a store (F2), below the bar of the page or
 * of the right column: the head with its photo, name, rating, the countries
 * and the stock with what was used; then the roasts, newest first, at most
 * five and "All roasts n ›"; then origin, purchase, tasting, note and
 * photos, each only with a value. A roast opens its roasted bean.
 */
@Component({
  selector: 'app-green-bean-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    BeanRestComponent,
    CardRatingComponent,
    CardValuesComponent,
    DetailGroupComponent,
    DetailHeadComponent,
    PhotoViewComponent,
    RoastRowsComponent,
    ThumbComponent,
  ],
  styleUrl: './green-bean-detail.component.scss',
  template: `
    <div class="detail">
      <app-detail-head
        [name]="greenBean().name"
        [lines]="lines()"
        [titleId]="titleId()"
      >
        @if (photo(); as path) {
          <app-thumb bqLead icon="beanconqueror-bean" [photo]="path" />
        }
        @if (rating(); as shown) {
          <app-card-rating bqMarks [rating]="shown" />
        }
        <div bqBelow class="rest">
          <app-bean-rest large aria-hidden="true" [rest]="rest()" />
          <span class="visually-hidden">{{ rest().spoken }}</span>
        </div>
      </app-detail-head>
      <app-detail-group
        [heading]="'BEAN_TAB_LINKED_ROASTS' | translate"
        data-group="roasts"
      >
        @if (history().total > 0) {
          <app-roast-rows
            [rows]="history().rows"
            [total]="history().total"
            [withoutGreen]="stats().withoutGreen"
            (opened)="openBean($event)"
            (all)="allRoasts.emit()"
          />
        } @else {
          <p class="none">
            {{ 'ROASTING_SECTION.GREEN_BEAN.NO_ROASTS_YET' | translate }}
          </p>
        }
      </app-detail-group>
      @for (group of groups(); track group.id) {
        <app-detail-group
          [heading]="group.heading"
          [attr.data-group]="group.id"
        >
          @switch (group.id) {
            @case ('note') {
              <p class="note">{{ note() }}</p>
            }
            @case ('photos') {
              <photo-view [data]="photoEntry()" />
            }
            @default {
              <app-card-values
                [values]="group.values"
                (opened)="open($event)"
              />
            }
          }
        </app-detail-group>
      }
    </div>
  `,
})
export class GreenBeanDetailComponent {
  private readonly beanStore = inject(BeanStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiHelper = inject(UIHelper);
  private readonly t = appText();
  private readonly language = appLanguage();

  public readonly greenBean = input.required<GreenBeanEntry>();
  /** Id of the name, which names the right column of a tablet. */
  public readonly titleId = input<string | null>(null);
  /** "All roasts" was chosen. */
  public readonly allRoasts = output<void>();

  private readonly currency = computed(() => this.settings().currency);
  private readonly dateFormat = computed(() => this.settings().date_format);
  private readonly ratingScale = computed(() => ({
    max: this.settings().bean_rating,
    steps: this.settings().bean_rating_steps,
  }));

  private readonly roasts = computed(() => {
    const uuid = this.greenBean().config.uuid;
    return (
      roastIndex(roastedFrom(this.beanStore.entries(), uuid)).byGreenBean.get(
        uuid,
      ) ?? []
    );
  });
  protected readonly stats = computed(() => roastStats(this.roasts()));
  protected readonly history = computed(() => roastHistory(this.roasts()));

  protected readonly photo = computed(() =>
    hasPhotos(this.greenBean()) ? this.greenBean().attachments[0] : undefined,
  );
  /** The photo view takes a legacy green bean. */
  protected readonly photoEntry = computed(() =>
    toLegacyGreenBean(this.greenBean()),
  );
  protected readonly lines = computed(() =>
    greenBeanHead(this.greenBean()).map((line) =>
      line.map((part) => this.part(part)),
    ),
  );
  protected readonly rating = computed((): CardRating | undefined => {
    const rating = Number(this.greenBean().rating);
    if (!(rating > 0)) {
      return undefined;
    }
    const { max, steps } = this.ratingScale();
    const text = ratingText(rating, max, steps, this.language(), this.t);
    return text ? { label: this.t('BREW_DATA_RATING'), ...text } : undefined;
  });
  protected readonly rest = computed(() => {
    const greenBean = this.greenBean();
    const used = this.stats().green;
    return greenBeanRestLine({
      weight: greenBean.weight,
      stock: greenBeanStock(greenBean.weight, used),
      used,
      detail: true,
      language: this.language(),
      t: this.t,
    });
  });
  protected readonly note = computed(() =>
    String(this.greenBean().note ?? '').trim(),
  );

  protected readonly groups = computed((): ShownGroup[] => {
    const greenBean = this.greenBean();
    const origins = greenBean.bean_information ?? [];
    return beanDetailGroups({
      freezing: false,
      selfRoasted: false,
      varieties:
        origins.length === 0 ? 'none' : origins.length > 1 ? 'several' : 'one',
      has: (key) => {
        switch (key) {
          case 'note':
            return this.note() !== '';
          case 'attachments':
            return hasPhotos(greenBean);
          default:
            return this.valuesOf(key).length > 0;
        }
      },
    })
      .filter((group): group is typeof group & { id: GroupId } =>
        Object.keys(HEADINGS).includes(group.id),
      )
      .map((group) => ({
        id: group.id,
        heading: this.t(HEADINGS[group.id]),
        values: group.keys.flatMap((key) => this.valuesOf(key)),
      }));
  });

  /** The cells of `key`; none where the green bean has no value. */
  private valuesOf(key: BeanDetailKey): CardValue[] {
    const greenBean = this.greenBean();
    const text = (value: unknown) =>
      typeof value === 'string' || typeof value === 'number'
        ? String(value).trim()
        : '';
    switch (key) {
      case 'buyDate': {
        const shown = settingsDay(greenBean.date, this.dateFormat());
        return this.cell(key, shown ? { shown, spoken: shown } : undefined);
      }
      case 'weight':
        return this.cell(
          key,
          amountValue(Number(greenBean.weight), 'g', this.language()),
        );
      case 'cost': {
        const cost = Number(greenBean.cost);
        return cost > 0
          ? this.cell(key, costValue(cost, this.language(), this.currency()))
          : [];
      }
      case 'url':
        return this.cell(key, { shown: text(greenBean.url) }, true);
      case 'ean_article_number':
      case 'aromatics':
      case 'cupping_points':
        return this.cell(key, { shown: text(greenBean[key]) });
      case 'varieties':
        return this.originLines();
      default:
        return this.originValue(key);
    }
  }

  /** A value of the one origin, as stored. */
  private originValue(key: BeanDetailKey): CardValue[] {
    const origin = this.greenBean().bean_information?.[0];
    if (!origin || !VARIETY.includes(key as (typeof VARIETY)[number])) {
      return [];
    }
    return this.cell(
      key,
      this.originText(origin, key as keyof IBeanInformation),
    );
  }

  private originText(
    origin: DeepReadonly<IBeanInformation>,
    key: keyof IBeanInformation,
  ): ValueText | undefined {
    const value = String(origin[key] ?? '').trim();
    if (value === '' || value === '0') {
      return undefined;
    }
    if (key === 'elevation' && /^\d+$/.test(value)) {
      return amountValue(Number(value), 'm', this.language(), 0);
    }
    if (PRICES.includes(key) && Number(value) > 0) {
      return costValue(Number(value), this.language(), this.currency());
    }
    return { shown: value, spoken: value };
  }

  /** One line per origin of several: its share, then what is known of it, prices named. */
  private originLines(): CardValue[] {
    return (this.greenBean().bean_information ?? []).flatMap(
      (origin, index) => {
        const parts = VARIETY.map((key) => {
          const shown = origin ? this.originText(origin, key)?.shown : '';
          return shown && PRICES.includes(key)
            ? `${this.t(beanFieldLabel(key))} ${shown}`
            : shown;
        }).filter((part): part is string => !!part);
        const share = Number(origin?.percentage);
        const number = { number: index + 1 };
        const label =
          share > 0
            ? this.t('BEAN_DETAIL_VARIETY_SHARE', {
                ...number,
                share: numberText(share, this.language(), { max: 1 }),
              })
            : this.t('BEAN_DETAIL_VARIETY', number);
        return parts.length > 0
          ? [
              {
                key: `variety-${index}`,
                label,
                shown: parts.join(' · '),
                wide: true,
              },
            ]
          : [];
      },
    );
  }

  private cell(
    key: BeanDetailKey,
    text: (Partial<ValueText> & { readonly shown: string }) | undefined,
    link = false,
  ): CardValue[] {
    return text?.shown
      ? [
          {
            key,
            label: this.t(beanFieldLabel(key as BeanFieldKey)),
            shown: text.shown,
            spoken: text.spoken,
            figure: text.figure,
            wide: WIDE.includes(key) || undefined,
            link: link || undefined,
          },
        ]
      : [];
  }

  private part(part: Part): string {
    return 'key' in part ? this.t(part.key) : part.text;
  }

  protected open(key: string): void {
    const url = String(this.greenBean().url ?? '').trim();
    if (key === 'url' && url) {
      this.uiHelper.openExternalWebpage(url);
    }
  }

  /** The roasted bean of a row, the first portion of a frozen bag. */
  protected async openBean(bean: BeanEntry): Promise<void> {
    await this.uiBeanHelper.detailBean(toLegacyBean(bean));
  }
}
