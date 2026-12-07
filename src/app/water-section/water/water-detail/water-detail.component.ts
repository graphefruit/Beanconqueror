import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonItem, IonLabel, IonList } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { AsyncImageComponent } from '../../../../components/async-image/async-image.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../../components/ui/value-row/value-row.component';
import WATER_TRACKING from '../../../../data/tracking/waterTracking';
import { WATER_TYPES } from '../../../../enums/water/waterTypes';
import { IWater } from '../../../../interfaces/water/iWater';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../../stores/core/read-only';
import {
  WATER_FIELD_LABELS,
  WATER_HARDNESS,
  WATER_MINERALS,
  waterAmount,
  WaterField,
} from '../../../../stores/waters/water-card-rules';
import { toLegacyWater } from '../../../../stores/waters/water.store';
import { SectionTitleComponent } from '../../../settings/group/section-title.component';
import { WaterWording } from '../water-wording';

/** A row that opens the form at its value. */
interface FieldRow {
  readonly field: WaterField;
  readonly label: string;
  readonly value: string;
  readonly said: string;
}

/**
 * What the water detail shows below its head (V4 K3): the first photo,
 * hardness, alkalinity and dissolved solids, the minerals, whose rows open
 * the form at their value (`edit`), the brews with the water and the note.
 * A page on a phone and the right column on a wide tablet give it its head.
 */
@Component({
  selector: 'app-water-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SectionTitleComponent,
    AsyncImageComponent,
    ValueRowComponent,
    IonItem,
    IonLabel,
    IonList,
  ],
  // The details of the equipment look alike: the styles of the grinder.
  styleUrl: '../../../mill/mill-detail/mill-detail.component.scss',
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
    }
    @if (titleId()) {
      <h2 class="title" tabindex="-1" [id]="titleId()">{{ heading() }}</h2>
    } @else if (heading()) {
      <h1 class="title">{{ heading() }}</h1>
    }
    @if (meta()) {
      <p class="meta">{{ meta() }}</p>
    }
    <app-value-row class="values" [values]="values()" />

    <app-section-title>{{ 'WATER_MINERALS' | translate }}</app-section-title>
    <ion-list class="bq-rows" inset>
      @for (row of minerals(); track row.field) {
        <ion-item
          button
          detail="true"
          [attr.data-field]="row.field"
          (click)="edit.emit(row.field)"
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

    @if (brews(); as use) {
      <app-section-title>{{ 'WATER_USE' | translate }}</app-section-title>
      <ion-list class="bq-rows" inset>
        <ion-item button detail="true" (click)="showBrews()">
          <ion-label>
            <span class="visually-hidden">{{ use.said }}</span>
            <span class="field" aria-hidden="true">
              <span>{{ 'WATER_BREWS_WITH' | translate }}</span>
              <span class="field-value">{{ use.value }}</span>
            </span>
          </ion-label>
        </ion-item>
      </ion-list>
    }

    @if (water().note) {
      <app-section-title>{{ 'NOTES' | translate }}</app-section-title>
      <p class="note">{{ water().note }}</p>
    }
  `,
})
export class WaterDetailComponent {
  private readonly usage = inject(BrewUsageStore);
  private readonly words = inject(WaterWording);
  private readonly uiImage = inject(UIImage);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiAnalytics = inject(UIAnalytics);

  public readonly water = input.required<DeepReadonly<IWater>>();
  /** The name as the page title below the photo, where the head has none. */
  public readonly heading = input('');
  /** Beside the list: the name is the title of the column (h2) by this id. */
  public readonly titleId = input('');
  /** A value asks to open the form at its field. */
  public readonly edit = output<WaterField>();

  protected readonly photoCount = computed(
    () => this.water().attachments?.length ?? 0,
  );
  protected readonly photo = computed(() =>
    this.photoCount() > 0 ? this.water().attachments[0] : undefined,
  );
  protected readonly photoSaid = computed(() =>
    this.words.t('WATER_DETAIL_PHOTO_SAY', {
      count: this.photoCount(),
      name: this.water().name,
    }),
  );

  /** The profile a water was made from; a custom water has none. */
  protected readonly meta = computed(() => {
    const type = this.water().type;
    return type && type !== WATER_TYPES.CUSTOM_WATER
      ? this.words.t(`WATER_TYPE_${type}`)
      : '';
  });

  protected readonly values = computed((): ValuePair[] =>
    WATER_HARDNESS.map((field) => {
      const amount = waterAmount(this.water(), field);
      return {
        label: WATER_FIELD_LABELS[field],
        value: amount ? this.words.amount(amount) : '–',
      };
    }),
  );

  protected readonly minerals = computed((): FieldRow[] =>
    WATER_MINERALS.map((field) => {
      const amount = waterAmount(this.water(), field);
      const label = this.words.t(WATER_FIELD_LABELS[field]);
      const heard = amount
        ? this.words.amountSaid(amount)
        : this.words.t('WATER_NO_VALUE');
      return {
        field,
        label,
        value: amount ? this.words.amount(amount) : '–',
        said: `${label}, ${heard}, ${this.words.t('EDIT')}`,
      };
    }),
  );

  /** "13 · today": its brews and the last use, where it has brews. */
  protected readonly brews = computed(() => {
    const use = this.usage.byWater().get(this.water().config.uuid);
    if (!use || use.brews === 0) {
      return undefined;
    }
    const count = this.words.number(use.brews);
    const last = this.words.lastUsed(use.lastBrew);
    return {
      value: last ? `${count} · ${last.shown}` : count,
      said: [
        this.words.t('WATER_BREWS_WITH'),
        this.words.brews(use.brews),
        last ? this.words.t('MILL_CARD_SAY_LAST', { date: last.said }) : '',
      ]
        .filter((part) => part !== '')
        .join(', '),
    };
  });

  protected async showPhotos(): Promise<void> {
    this.uiAnalytics.trackEvent(
      WATER_TRACKING.TITLE,
      WATER_TRACKING.ACTIONS.PHOTO_VIEW,
    );
    await this.uiImage.viewPhotos(toLegacyWater(this.water()));
  }

  protected async showBrews(): Promise<void> {
    await this.uiBrewHelper.showAssociatedBrews(
      this.water().config.uuid,
      'water',
    );
  }
}
