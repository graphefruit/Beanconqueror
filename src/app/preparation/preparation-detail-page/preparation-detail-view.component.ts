import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  basketOutline,
  documentTextOutline,
  optionsOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { CardRatingComponent } from '../../../components/ui/card-marks/card-marks.component';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { DetailPhotoComponent } from '../../../components/ui/detail/detail-photo.component';
import { RestBarComponent } from '../../../components/ui/rest-bar/rest-bar.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../components/ui/value-row/value-row.component';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIImage } from '../../../services/uiImage';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { countKey } from '../../../stores/core/count-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { countFigure } from '../../../stores/core/value-text';
import {
  connectsMachine,
  detailMachine,
  detailTools,
  lastSuccess,
  ownFieldSummary,
  preparationUsageFacts,
  showsNote,
  usageParts,
} from '../../../stores/preparations/preparation-detail-rules';
import { MachinePower } from '../../../stores/preparations/preparation-device-rules';
import { styleKey } from '../../../stores/preparations/preparation-list-rules';
import {
  preparationPicture,
  toolUses,
} from '../../../stores/preparations/preparation-rules';
import {
  styleOf,
  typeNameKey,
} from '../../../stores/preparations/preparation-type-rules';
import { toLegacyPreparation } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { MACHINE_TYPE_KEYS } from '../../profile/devices/devices';
import { preparationDetailTexts } from './preparation-detail-texts';
import { PreparationSuccessComponent } from './preparation-success.component';

const STATE_KEYS = {
  on: 'PREPARATION_DETAIL_STATE_ON',
  standby: 'PREPARATION_DETAIL_STATE_STANDBY',
  offline: 'PREPARATION_DETAIL_STATE_OFFLINE',
} as const;

/** The parts of a translated line, which its dots set apart. */
function partsOf(line: string): string[] {
  return line.split(' · ');
}

/**
 * What the detail of a method shows below its bar: the dark head with its first
 * photo, which opens all of them, or the picture of its type, its name, its type
 * and what its brews add up to; then a card each for the last success, the
 * machine, the accessories and the note, and the way to its fields. A page on a
 * phone, the right column on a wide tablet and a modal over a brew give it its bar.
 */
@Component({
  selector: 'app-preparation-detail-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    CardRatingComponent,
    DetailGroupComponent,
    DetailHeadComponent,
    DetailPhotoComponent,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    PreparationSuccessComponent,
    RestBarComponent,
    ValueRowComponent,
  ],
  host: { '[class.large]': 'large()' },
  styleUrls: [
    '../../equipment/equipment-head.scss',
    '../../equipment/equipment-rows.scss',
    './preparation-detail-view.component.scss',
  ],
  template: `
    <app-detail-head
      #head
      [name]="preparation().name"
      [lines]="lines()"
      [titleId]="titleId() ?? null"
    >
      <app-detail-photo
        bqLead
        [icon]="picture().icon"
        [image]="picture().image"
        [photos]="photos()"
        [label]="photoSaid()"
        (opened)="showPhotos()"
      />
      @if (rating(); as mean) {
        <span bqRating class="mean"
          ><app-card-rating [rating]="mean" /><span aria-hidden="true">{{
            'PREPARATION_DETAIL_MEAN' | translate
          }}</span></span
        >
      }
      @if (values().length > 0) {
        <app-value-row bqBelow class="values" inHead [values]="values()" />
      }
      @if (drunk(); as line) {
        <p bqBelow class="used">
          <span aria-hidden="true">{{ line.shown }}</span><span
            class="visually-hidden"
            >{{ line.said }}</span
          >
        </p>
      }
      <!-- Without the picture its photos are opened by a word. -->
      @if (photos().length > 0 && head.bare()) {
        <app-detail-photo
          bqBelow
          [word]="true"
          [label]="
            'PREPARATION_DETAIL_PHOTOS_SCREEN_READER'
              | translate: { preparationName: preparation().name }
          "
          (opened)="showPhotos()"
        />
      }
    </app-detail-head>

    <div class="detail">
      @if (success(); as brew) {
        <app-preparation-success [preparation]="preparation()" [brew]="brew" />
      }

      @if (machine(); as row) {
        <app-detail-group
          rows
          icon="beanconqueror-nodo-coffee-maker"
          data-group="machine"
          [headingLevel]="2"
          [heading]="'PREPARATION_DETAIL_MACHINE' | translate"
        >
          <div
            #machineRow
            class="device"
            role="group"
            tabindex="-1"
            [attr.aria-labelledby]="machineId()"
          >
            <div class="words" [id]="machineId()">
              <span class="name">{{ row.name }}</span><span
                class="visually-hidden"
                >,
              </span>
              <!-- prettier-ignore -->
              <span class="hint" [class.on]="row.state === 'on'">@if (row.state) {<span class="lamp" aria-hidden="true" [class.on]="row.state === 'on'"></span>}{{ row.line }}</span>
            </div>
            @if (row.switchOn) {
              <button
                type="button"
                class="switch-on bq-outline-pill bq-outline-pill-key"
                [attr.aria-label]="
                  'PREPARATION_DETAIL_SWITCH_ON_SAY'
                    | translate: { name: row.name }
                "
                (click)="askSwitchOn()"
              >
                {{ 'MACHINE_POWER_ON' | translate }}
              </button>
            } @else if (row.switchable) {
              <!-- Keeps the room of the button, so nothing moves as it comes and goes. -->
              <span
                class="switch-room bq-outline-pill bq-outline-pill-key"
                aria-hidden="true"
                >{{ 'MACHINE_POWER_ON' | translate }}</span
              >
            }
          </div>
          <ion-list class="bq-rows" lines="full">
            <ion-item
              button
              detail="true"
              class="settings"
              (click)="machineSettings.emit()"
            >
              <ion-label>
                <span class="name">{{
                  'PREPARATION_DETAIL_MACHINE_SETTINGS' | translate
                }}</span>
                <span class="hint">{{
                  'PREPARATION_DETAIL_MACHINE_SETTINGS_HINT' | translate
                }}</span>
              </ion-label>
            </ion-item>
          </ion-list>
        </app-detail-group>
      } @else if (connects()) {
        <app-detail-group
          rows
          icon="beanconqueror-nodo-coffee-maker"
          data-group="machine"
          [headingLevel]="2"
          [heading]="'PREPARATION_DETAIL_MACHINE' | translate"
        >
          <ion-list class="bq-rows" lines="full">
            <ion-item
              button
              detail="true"
              id="preparation-detail-connect"
              (click)="machineSettings.emit()"
            >
              <ion-label>
                <span class="name">{{
                  'PREPARATION_FORM_CONNECT' | translate
                }}</span>
                <span class="hint">{{
                  'PREPARATION_FORM_CONNECT_HINT' | translate
                }}</span>
              </ion-label>
            </ion-item>
          </ion-list>
        </app-detail-group>
      }

      @if (tools().length > 0) {
        <app-detail-group
          icon="basket-outline"
          data-group="tools"
          [headingLevel]="2"
          [heading]="'PREPARATION_DETAIL_TOOLS' | translate"
        >
          <button
            bqAction
            type="button"
            class="manage"
            [attr.aria-label]="
              'PREPARATION_FORM_TOOLS_MANAGE_SCREEN_READER' | translate
            "
            (click)="manageTools.emit()"
          >
            {{ 'PREPARATION_DETAIL_TOOLS_MANAGE' | translate }}
          </button>
          <ul
            class="tools"
            [attr.aria-label]="'PREPARATION_DETAIL_TOOLS' | translate"
          >
            @for (tool of tools(); track tool.uuid) {
              <li class="tool">
                <span class="tool-line">
                  <span class="tool-name">{{ tool.name }}</span><span
                    class="visually-hidden"
                    >,
                  </span>
                  <!-- prettier-ignore -->
                  <span class="bq-figure">{{ tool.brews.number }} <small>{{ tool.brews.unit }}</small></span>
                </span>
                <app-rest-bar whole [value]="tool.share" />
              </li>
            }
          </ul>
        </app-detail-group>
      }

      @if (note()) {
        <app-detail-group
          icon="document-text-outline"
          data-group="note"
          [headingLevel]="2"
          [heading]="'PREPARATION_DETAIL_NOTE' | translate"
        >
          <p class="note">{{ preparation().note }}</p>
        </app-detail-group>
      }

      <div class="bq-section-card" data-group="fields">
        <ion-list class="bq-rows" lines="full">
          <ion-item button detail="true" class="fields" (click)="fields.emit()">
            <ion-icon slot="start" name="options-outline" aria-hidden="true" />
            <ion-label>
              <span class="name">{{
                'PREPARATION_DETAIL_FIELDS_SECTION' | translate
              }}</span>
              <span class="hint">{{ fieldsLine() }}</span>
            </ion-label>
          </ion-item>
        </ion-list>
      </div>
    </div>
  `,
})
export class PreparationDetailViewComponent {
  private readonly usage = inject(BrewUsageStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly texts = preparationDetailTexts();
  private readonly uiImage = inject(UIImage);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** What the app learned of the machine; "checking" until it answered. */
  public readonly power = input<MachinePower>('checking');
  /** Id of the title in a column, which names the region of the column. */
  public readonly titleId = input<string | undefined>(undefined);

  public readonly switchOn = output();
  public readonly machineSettings = output();
  public readonly manageTools = output();
  public readonly fields = output();

  private readonly brews = computed(() =>
    this.usage.storedBrewsOf(
      'method_of_preparation',
      this.preparation().config.uuid,
    ),
  );
  private readonly facts = computed(() =>
    preparationUsageFacts(
      this.usage.byPreparation().get(this.preparation().config.uuid),
      this.brews(),
    ),
  );
  private readonly parts = computed(
    () =>
      new Map(usageParts(this.facts()).map((part) => [part.kind, part.value])),
  );
  protected readonly large = largeTextOfApp();

  protected readonly photos = computed(
    () => this.preparation().attachments ?? [],
  );
  protected readonly photoSaid = computed(() =>
    this.texts.t('PREPARATION_DETAIL_PHOTO_SAY', {
      count: this.photos().length,
      name: this.preparation().name,
    }),
  );

  protected readonly picture = computed(() =>
    preparationPicture(this.preparation().type),
  );

  /** "Type: V60 · Pourover", and below it the last use, or that it was never used. */
  protected readonly lines = computed((): string[][] => {
    const preparation = this.preparation();
    const last = this.parts().get('last');
    const type = this.texts.t('PREPARATION_DETAIL_TYPE', {
      type: this.texts.t(typeNameKey(preparation.type)),
      style: this.texts.t(styleKey(styleOf(preparation))),
    });
    return [
      partsOf(type),
      this.facts().brews === 0
        ? [this.count('PREPARATION_DETAIL_BREWS', 0)]
        : last === undefined
          ? []
          : [
              this.texts.t('PREPARATION_DETAIL_LAST', {
                when: this.texts.when(last, true),
              }),
            ],
    ].filter((line) => line.length > 0);
  });

  /** The mean of its rated brews. */
  protected readonly rating = computed(() => {
    const mean = this.parts().get('rating');
    return mean === undefined
      ? undefined
      : this.texts.stars(mean, {
          stars: 'PREPARATION_DETAIL_MEAN_SAY',
          points: 'PREPARATION_DETAIL_MEAN_POINTS_SCREEN_READER',
        });
  });

  /** Brews, beans and what was ground for them; nothing for a method never used. */
  protected readonly values = computed((): ValuePair[] => {
    const brews = this.facts().brews;
    const [beans, kg] = [this.parts().get('beans'), this.parts().get('kg')];
    if (brews === 0) {
      return [];
    }
    return [
      {
        label: this.counted('PREPARATION_DETAIL_HEAD_BREWS', brews),
        value: this.texts.number(brews, 0),
      },
      ...(beans === undefined
        ? []
        : [
            {
              label: this.counted('PREPARATION_DETAIL_HEAD_BEANS', beans),
              value: this.texts.number(beans, 0),
            },
          ]),
      ...(kg === undefined
        ? []
        : [
            {
              label: 'PREPARATION_DETAIL_HEAD_GROUND',
              value: this.texts.number(kg, 1),
              unit: 'kg',
            },
          ]),
    ];
  });

  /** "41.2 l drunk", said "41.2 litres drunk". */
  protected readonly drunk = computed(() => {
    const litres = this.parts().get('litres');
    if (litres === undefined) {
      return undefined;
    }
    const number = this.texts.number(litres, 1);
    return {
      shown: this.texts.t('PREPARATION_DETAIL_DRUNK', {
        amount: `${number}\u00a0l`,
      }),
      said: this.texts.t(
        this.counted('PREPARATION_DETAIL_DRUNK_SCREEN_READER', litres),
        { litres: number },
      ),
    };
  });

  /** The newest of its brews that was rated as a success. */
  protected readonly success = computed(() =>
    lastSuccess(this.brews(), this.settings().brew_rating),
  );

  protected readonly machine = computed(() => {
    const row = detailMachine(this.preparation(), this.power());
    if (!row) {
      return undefined;
    }
    return {
      ...row,
      name: this.texts.t(MACHINE_TYPE_KEYS[row.type]),
      line: this.texts.t(
        row.state
          ? STATE_KEYS[row.state]
          : row.bluetooth
            ? 'PREPARATION_DETAIL_BLUETOOTH'
            : 'PREPARATION_DETAIL_WIFI',
      ),
    };
  });
  /** Id of its name and state, which name its row. */
  protected readonly machineId = computed(
    () => `preparation-machine-${this.preparation().config.uuid}`,
  );
  private readonly machineRow =
    viewChild<ElementRef<HTMLElement>>('machineRow');

  /** A method without a machine that can have one: "Connect machine". */
  protected readonly connects = computed(() =>
    connectsMachine(this.preparation()),
  );

  /** Its accessories, each with its share of the most used one. */
  protected readonly tools = computed(() => {
    const preparation = this.preparation();
    const tools = detailTools(preparation, toolUses(preparation, this.brews()));
    const most = Math.max(...tools.map((tool) => tool.brews));
    return tools.map((tool) => ({
      ...tool,
      share: most > 0 ? tool.brews / most : 0,
      brews: this.brewsFigure(tool.brews),
    }));
  });

  protected readonly note = computed(() => showsNote(this.preparation()));

  /** "14 fields · 2 preset", as below the presets of a new method. */
  protected readonly fieldsLine = computed(() => {
    const summary = ownFieldSummary(this.preparation(), this.settings());
    if (summary === undefined) {
      return this.texts.t('PREPARATION_DETAIL_FIELDS_TEMPLATE');
    }
    const prefilled = summary.prefilled.length;
    return this.texts.t(
      prefilled > 0
        ? 'PREPARATION_FORM_FIELDS_SUMMARY'
        : 'PREPARATION_FORM_FIELDS_SUMMARY_NONE',
      { count: summary.inForm, prefilled },
    );
  });

  public constructor() {
    addIcons({
      basketOutline,
      documentTextOutline,
      optionsOutline,
    });
  }

  /** The button goes once it is pressed: the focus stays at the machine. */
  protected askSwitchOn(): void {
    this.machineRow()?.nativeElement.focus({ preventScroll: true });
    this.switchOn.emit();
  }

  protected async showPhotos(): Promise<void> {
    await this.uiImage.viewPhotos(toLegacyPreparation(this.preparation()));
  }

  private count(key: string, value: number): string {
    return this.texts.t(this.counted(key, value), {
      count: this.texts.number(value, 0),
    });
  }

  /** The plural form of `key` for `value`. */
  private counted(key: string, value: number): string {
    return countKey(key, value, this.texts.language()).key;
  }

  /** "312 brews": the number, and the word behind it. */
  private brewsFigure(brews: number) {
    const number = this.texts.number(brews, 0);
    const text = this.count('PREPARATION_DETAIL_BREWS', brews);
    return countFigure(text, number)?.figure ?? { number: text, unit: '' };
  }
}
