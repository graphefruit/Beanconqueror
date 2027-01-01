import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { addIcons } from 'ionicons';
import { bagOutline, documentTextOutline, imagesOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PhotoViewComponent } from '../../components/photo-view/photo-view.component';
import { RoastRowsComponent } from '../../components/roast-history/roast-rows.component';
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
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { UIHelper } from '../../services/uiHelper';
import { Part } from '../../stores/beans/bean-card-rules';
import {
  BEAN_DETAIL_ICONS,
  BeanDetailGroupId,
  beanDetailGroups,
  BeanDetailKey,
} from '../../stores/beans/bean-detail-rules';
import {
  BeanFieldKey,
  beanFieldLabel,
} from '../../stores/beans/bean-field-rows-rules';
import { hasPhotos } from '../../stores/beans/bean-rules';
import { pluralKey } from '../../stores/core/plural-key';
import { DeepReadonly } from '../../stores/core/read-only';
import {
  amountValue,
  costValue,
  ratingText,
  settingsDay,
} from '../../stores/core/value-text';
import {
  greenBeanHead,
  greenBeanStock,
} from '../../stores/green-beans/green-bean-rules';
import { toLegacyGreenBean } from '../../stores/green-beans/green-bean.store';
import {
  roastHistory,
  roastStats,
} from '../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../stores/roasts/roast-index.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import { BeanRestComponent } from '../beans/bean-card/bean-rest.component';
import {
  detailCell,
  DetailText,
  originLines,
  originText,
} from '../beans/beans-detail/bean-detail-texts';
import { greenBeanRestLine } from './green-bean-texts';

type GreenBeanEntry = DeepReadonly<IGreenBean>;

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
    <app-detail-head
      [name]="greenBean().name"
      [lines]="lines()"
      [titleId]="titleId()"
    >
      @if (photo(); as path) {
        <app-thumb
          bqLead
          size="head"
          icon="beanconqueror-nodo-sack"
          [photo]="path"
        />
      }
      @if (rating(); as shown) {
        <app-card-rating bqRating [rating]="shown" />
      }
      <div bqBelow class="rest">
        <app-bean-rest large aria-hidden="true" [rest]="rest()" />
        <span class="visually-hidden">{{ rest().spoken }}</span>
      </div>
    </app-detail-head>
    <div class="detail">
      <app-detail-group
        [heading]="'BEAN_TAB_LINKED_ROASTS' | translate"
        icon="beanconqueror-nodo-flame"
        data-group="roasts"
      >
        @if (history().total > 0) {
          <app-roast-rows
            at="green"
            inCard
            [rows]="history().rows"
            [total]="history().total"
            (all)="allRoasts.emit()"
          />
          @if (withoutGreen(); as text) {
            <p class="none">{{ text }}</p>
          }
        } @else {
          <p class="none">
            {{ 'ROASTING_SECTION.GREEN_BEAN.NO_ROASTS_YET' | translate }}
          </p>
        }
      </app-detail-group>
      @for (group of groups(); track group.id) {
        <app-detail-group
          [heading]="group.heading"
          [icon]="icons[group.id]"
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
  private readonly roastIndex = inject(RoastIndexStore).index;
  private readonly settings = inject(SettingsStore).settings;
  private readonly uiHelper = inject(UIHelper);
  private readonly t = appText();
  private readonly language = appLanguage();

  public readonly greenBean = input.required<GreenBeanEntry>();
  /** Id of the name, which names the right column of a tablet. */
  public readonly titleId = input<string | null>(null);
  /** "All roasts" was chosen. */
  public readonly allRoasts = output<void>();

  private readonly currency = computed(() => this.settings().currency);
  private readonly words = computed(() => ({
    t: this.t,
    language: this.language(),
    currency: this.currency(),
  }));
  private readonly dateFormat = computed(() => this.settings().date_format);
  private readonly ratingScale = computed(() => ({
    max: this.settings().bean_rating,
    steps: this.settings().bean_rating_steps,
  }));

  private readonly roasts = computed(
    () => this.roastIndex().byGreenBean.get(this.greenBean().config.uuid) ?? [],
  );
  protected readonly stats = computed(() => roastStats(this.roasts()));
  protected readonly history = computed(() => roastHistory(this.roasts()));
  /** "1 roast without green bean weight", which adds nothing to the use. */
  protected readonly withoutGreen = computed(() => {
    const count = this.stats().withoutGreen;
    return count > 0
      ? this.t(
          pluralKey('ROAST_WITHOUT_GREEN_WEIGHT', count, this.language()),
          { count },
        )
      : '';
  });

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

  protected readonly icons = BEAN_DETAIL_ICONS;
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

  public constructor() {
    addIcons({ bagOutline, documentTextOutline, imagesOutline });
  }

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
        return originLines(greenBean.bean_information ?? [], this.words());
      case 'percentage':
        // Its one origin is always all of it.
        return [];
      default:
        return this.cell(
          key,
          originText(greenBean.bean_information?.[0], key, this.words()),
        );
    }
  }

  private cell(
    key: BeanDetailKey,
    text: DetailText | undefined,
    link = false,
  ): CardValue[] {
    const label = beanFieldLabel(key as BeanFieldKey);
    return detailCell(key, this.t(label), text, link);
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
}
