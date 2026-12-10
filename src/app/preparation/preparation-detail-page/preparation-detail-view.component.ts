import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, star } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';
import { map } from 'rxjs';

import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../components/ui/value-row/value-row.component';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIImage } from '../../../services/uiImage';
import { BeanStore } from '../../../stores/beans/bean.store';
import { toLegacyBrew } from '../../../stores/brews/brew-overview.store';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { lastUsedText } from '../../../stores/mills/mill-card-rules';
import { spokenName } from '../../../stores/preparations/preparation-card-rules';
import {
  connectsMachine,
  detailMachine,
  detailTools,
  lastSuccess,
  ownFieldSummary,
  preparationUsageFacts,
  showsNote,
  successFacts,
  usageParts,
} from '../../../stores/preparations/preparation-detail-rules';
import { MachinePower } from '../../../stores/preparations/preparation-device-rules';
import {
  preparationPicture,
  toolUses,
} from '../../../stores/preparations/preparation-rules';
import { styleOf } from '../../../stores/preparations/preparation-type-rules';
import { toLegacyPreparation } from '../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { MACHINE_TYPE_KEYS } from '../../profile/devices/devices';

const STATE_KEYS = {
  on: 'PREPARATION_DETAIL_STATE_ON',
  standby: 'PREPARATION_DETAIL_STATE_STANDBY',
  offline: 'PREPARATION_DETAIL_STATE_OFFLINE',
} as const;

/** A part of the line of use: its text, and the stars of the mean rating. */
interface UseText {
  readonly kind: string;
  readonly text: string;
  readonly rating?: string;
}

/**
 * What the detail of a method shows below its head: its first photo, which
 * opens all of them, the title with the picture of its type, the line of use, the last success, the machine, the
 * accessories, the note and the fields. A page on a phone, the right column
 * on a wide tablet and a modal over a brew give it its head; the tablet puts
 * its bar after the title (`[bqAfterTitle]`).
 */
@Component({
  selector: 'app-preparation-detail-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonButton,
    IonIcon,
    ValueRowComponent,
    AsyncImageComponent,
  ],
  styleUrl: './preparation-detail-view.component.scss',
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
    <div class="top">
      <span class="illu" aria-hidden="true">
        @if (picture().image; as src) {
          <img alt="" [src]="src" />
        } @else {
          <ion-icon [name]="picture().icon" />
        }
      </span>
      <div class="titles">
        @if (level() === 1) {
          <h1 class="title" tabindex="-1">{{ preparation().name }}</h1>
        } @else {
          <h2 class="title" tabindex="-1" [id]="titleId()">
            {{ preparation().name }}
          </h2>
        }
        <p class="type">
          <span aria-hidden="true">{{ typeLine() }}</span>
          <span class="visually-hidden">{{ typeSaid() }}</span>
        </p>
      </div>
    </div>
    <p class="use">
      <span aria-hidden="true">
        @for (part of use(); track part.kind) {
          <span class="part"
            >{{ part.text }}
            @if (part.rating) {
              <ion-icon class="star" name="star" /><b>{{ part.rating }}</b>
            }
          </span>
        }
      </span>
      <span class="visually-hidden">{{ useSaid() }}</span>
    </p>
    <ng-content select="[bqAfterTitle]" />

    @if (success(); as card) {
      <h2 class="bq-section-title">
        {{ 'PREPARATION_DETAIL_SUCCESS' | translate }}
      </h2>
      <!-- What is shown is not the name: a screen reader hears no "·". The
        button covers the card and holds only its name. -->
      <div class="success">
        <span class="success-head" aria-hidden="true">
          <ion-icon class="sil" [name]="picture().icon" />
          <span class="success-titles">
            <span class="success-bean">{{ card.bean }}</span>
            <span class="success-when">{{ card.when }}</span>
          </span>
        </span>
        <app-value-row aria-hidden="true" [values]="card.values" />
        <button
          type="button"
          class="success-open"
          (click)="openBrew(card.brew)"
        >
          <span class="visually-hidden">{{ card.said }}</span>
        </button>
      </div>
    }

    @if (machine(); as row) {
      <h2 class="bq-section-title">
        {{ 'PREPARATION_DETAIL_MACHINE' | translate }}
      </h2>
      <div class="rows">
        <div class="row device">
          <ion-icon
            class="device-icon"
            name="beanconqueror-machine"
            aria-hidden="true"
          />
          <span class="device-text">
            <span aria-hidden="true">
              <span class="label">{{ row.name }}</span>
              <span class="sub">{{ row.line }}</span>
            </span>
            <span class="visually-hidden">{{ row.said }}</span>
          </span>
          @if (row.switchOn) {
            <ion-button
              class="bq-secondary switch-on"
              fill="outline"
              [attr.aria-label]="
                'PREPARATION_DETAIL_SWITCH_ON_SAY'
                  | translate: { name: row.name }
              "
              (click)="switchOn.emit()"
            >
              {{ 'MACHINE_POWER_ON' | translate }}
            </ion-button>
          }
        </div>
      </div>
      <div class="rows">
        <button
          type="button"
          class="row navrow"
          (click)="machineSettings.emit()"
        >
          <span class="navrow-text">
            <span class="label">{{
              'PREPARATION_DETAIL_MACHINE_SETTINGS' | translate
            }}</span>
            <span class="sub">{{
              'PREPARATION_DETAIL_MACHINE_SETTINGS_HINT' | translate
            }}</span>
          </span>
          <ion-icon
            class="chevron"
            name="chevron-forward-outline"
            aria-hidden="true"
          />
        </button>
      </div>
    } @else if (connects()) {
      <h2 class="bq-section-title">
        {{ 'PREPARATION_DETAIL_MACHINE' | translate }}
      </h2>
      <div class="rows">
        <button
          type="button"
          class="row navrow"
          id="preparation-detail-connect"
          (click)="machineSettings.emit()"
        >
          <span class="navrow-text">
            <span class="label">{{
              'PREPARATION_FORM_CONNECT' | translate
            }}</span>
            <span class="sub">{{
              'PREPARATION_FORM_CONNECT_HINT' | translate
            }}</span>
          </span>
          <ion-icon
            class="chevron"
            name="chevron-forward-outline"
            aria-hidden="true"
          />
        </button>
      </div>
    }

    @if (tools().length > 0) {
      <div class="bq-section-title section-with-action">
        <h2>{{ 'PREPARATION_DETAIL_TOOLS' | translate }}</h2>
        <ion-button
          class="bq-text"
          fill="clear"
          [attr.aria-label]="'PREPARATION_DETAIL_TOOLS_MANAGE_SAY' | translate"
          (click)="manageTools.emit()"
        >
          {{ 'PREPARATION_DETAIL_TOOLS_MANAGE' | translate }}
        </ion-button>
      </div>
      <ul
        class="rows"
        [attr.aria-label]="'PREPARATION_DETAIL_TOOLS' | translate"
      >
        @for (tool of tools(); track tool.uuid) {
          <li class="row tool">
            <span class="tool-name">{{ tool.name }}</span><span
              class="visually-hidden"
              >, </span
            ><span class="value">{{ tool.brews }}</span>
          </li>
        }
      </ul>
    }

    @if (note()) {
      <h2 class="bq-section-title">
        {{ 'PREPARATION_DETAIL_NOTE' | translate }}
      </h2>
      <div class="rows">
        <p class="row note">{{ preparation().note }}</p>
      </div>
    }

    <h2 class="bq-section-title">
      {{ 'PREPARATION_DETAIL_FIELDS_SECTION' | translate }}
    </h2>
    <div class="rows">
      <button type="button" class="row navrow" (click)="fields.emit()">
        <span class="navrow-text">
          <span class="label">{{
            'PREPARATION_DETAIL_FIELDS' | translate
          }}</span>
          <span class="sub">{{ fieldsLine() }}</span>
        </span>
        <ion-icon
          class="chevron"
          name="chevron-forward-outline"
          aria-hidden="true"
        />
      </button>
    </div>
  `,
})
export class PreparationDetailViewComponent {
  private readonly usage = inject(BrewUsageStore);
  private readonly beans = inject(BeanStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly translate = inject(TranslateService);
  private readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiImage = inject(UIImage);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** What the app learned of the machine; "checking" until it answered. */
  public readonly power = input<MachinePower>('checking');
  /** The title is the heading of a page (1) or of a column beside a list (2). */
  public readonly level = input<1 | 2>(1);
  /** Id of the title in a column, which names the region of the column. */
  public readonly titleId = input<string | undefined>(undefined);

  public readonly switchOn = output();
  public readonly machineSettings = output();
  public readonly manageTools = output();
  public readonly fields = output();

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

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
  private readonly espresso = computed(
    () => styleOf(this.preparation()) === PREPARATION_STYLE_TYPE.ESPRESSO,
  );

  protected readonly photoCount = computed(
    () => this.preparation().attachments?.length ?? 0,
  );
  protected readonly photo = computed(() =>
    this.photoCount() > 0 ? this.preparation().attachments[0] : undefined,
  );
  protected readonly photoSaid = computed(() =>
    this.t('PREPARATION_DETAIL_PHOTO_SAY', {
      count: this.photoCount(),
      name: this.preparation().name,
    }),
  );

  protected readonly picture = computed(() =>
    preparationPicture(this.preparation().type),
  );
  private readonly typeParts = computed(() => {
    const preparation = this.preparation();
    return {
      type: this.t(`PREPARATION_TYPE_${preparation.type}`),
      style: this.t(
        `PREPARATION_STYLE_${styleOf(preparation).replace(' ', '_')}`,
      ),
    };
  });
  protected readonly typeLine = computed(() =>
    this.t('PREPARATION_DETAIL_TYPE', this.typeParts()),
  );
  protected readonly typeSaid = computed(() => spokenName([this.typeLine()]));

  protected readonly use = computed((): UseText[] =>
    usageParts(this.facts()).map((part, index) => {
      const dot = index === 0 ? '' : '· ';
      switch (part.kind) {
        case 'brews':
          return {
            kind: part.kind,
            text: dot + this.count('PREPARATION_DETAIL_BREWS', part.value),
          };
        case 'last':
          return {
            kind: part.kind,
            text: `${dot}${this.t('PREPARATION_DETAIL_LAST', { when: this.when(part.value, true) })}`,
          };
        case 'beans':
          return {
            kind: part.kind,
            text: dot + this.count('PREPARATION_DETAIL_BEANS', part.value),
          };
        case 'kg':
          return {
            kind: part.kind,
            text: `${dot}${this.t('PREPARATION_DETAIL_KG', { kg: this.number(part.value, 1) })}`,
          };
        default:
          return {
            kind: part.kind,
            text: dot + this.t('PREPARATION_DETAIL_MEAN'),
            rating: this.number(part.value, 1),
          };
      }
    }),
  );
  protected readonly useSaid = computed(() =>
    spokenName(
      this.use().map((part) =>
        part.rating === undefined
          ? part.text
          : this.t('PREPARATION_DETAIL_MEAN_SAY', {
              rating: part.rating,
              max: this.settings().brew_rating,
            }),
      ),
    ),
  );

  protected readonly success = computed(() => {
    const brew = lastSuccess(this.brews(), this.settings().brew_rating);
    if (!brew) {
      return undefined;
    }
    const facts = successFacts(brew, this.espresso());
    const bean =
      this.beans.entries().find((entry) => entry.config.uuid === facts.bean)
        ?.name ?? '';
    const when = [
      facts.at === undefined ? '' : this.when(facts.at),
      this.preparation().name,
    ].filter((part) => part !== '');
    const values: ValuePair[] = [
      {
        label: 'PREPARATION_DETAIL_DOSE_WATER',
        value: `${this.grams(facts.dose)} · ${this.grams(facts.water)}`,
      },
      {
        label: 'PREPARATION_DETAIL_RATIO',
        value:
          facts.ratio === undefined ? '–' : `1:${this.number(facts.ratio, 1)}`,
      },
      {
        label: 'PREPARATION_DETAIL_TIME',
        value:
          facts.seconds > 0
            ? this.t('PREPARATION_DETAIL_MINUTES', {
                time: moment.utc(facts.seconds * 1000).format('m:ss'),
              })
            : '–',
      },
      { label: 'PREPARATION_DETAIL_GRIND', value: facts.grind || '–' },
      {
        label: 'PREPARATION_DETAIL_RATING',
        value: `★ ${this.number(facts.rating, 1)}`,
      },
    ];
    const said = spokenName([
      bean,
      ...when,
      ...values.map((pair) =>
        pair.label === 'PREPARATION_DETAIL_RATING'
          ? this.t('PREPARATION_DETAIL_RATING_SAY', {
              rating: this.number(facts.rating, 1),
              max: this.settings().brew_rating,
            })
          : `${this.t(pair.label)} ${pair.value}`,
      ),
    ]);
    return {
      brew,
      bean,
      when: when.join(' · '),
      values,
      said,
    };
  });

  protected readonly machine = computed(() => {
    const row = detailMachine(this.preparation(), this.power());
    if (!row) {
      return undefined;
    }
    const name = this.t(MACHINE_TYPE_KEYS[row.type]);
    const line = [
      this.t('PREPARATION_DETAIL_MACHINE_KIND'),
      row.state
        ? this.t(STATE_KEYS[row.state])
        : this.t(
            row.bluetooth
              ? 'PREPARATION_DETAIL_BLUETOOTH'
              : 'PREPARATION_DETAIL_WIFI',
          ),
    ].join(' · ');
    return {
      ...row,
      name,
      line,
      said: spokenName([name, line]),
    };
  });

  /** A method without a machine that can have one: "Connect machine". */
  protected readonly connects = computed(() =>
    connectsMachine(this.preparation()),
  );

  protected readonly tools = computed(() => {
    const preparation = this.preparation();
    return detailTools(preparation, toolUses(preparation, this.brews())).map(
      (tool) => ({
        ...tool,
        brews: this.count('PREPARATION_DETAIL_BREWS', tool.brews),
      }),
    );
  });

  protected readonly note = computed(() => showsNote(this.preparation()));

  /** "14 fields · 2 preset", as below the presets of a new method. */
  protected readonly fieldsLine = computed(() => {
    const summary = ownFieldSummary(this.preparation());
    if (summary === undefined) {
      return this.t('PREPARATION_DETAIL_FIELDS_TEMPLATE');
    }
    const prefilled = summary.prefilled.length;
    return this.t(
      prefilled > 0
        ? 'PREPARATION_FORM_FIELDS_SUMMARY'
        : 'PREPARATION_FORM_FIELDS_SUMMARY_NONE',
      { count: summary.inForm, prefilled },
    );
  });

  public constructor() {
    addIcons({ chevronForwardOutline, star });
  }

  protected async showPhotos(): Promise<void> {
    await this.uiImage.viewPhotos(toLegacyPreparation(this.preparation()));
  }

  protected async openBrew(brew: Record<string, unknown>): Promise<void> {
    await this.uiBrewHelper.detailBrew(toLegacyBrew(brew));
  }

  /**
   * "Today 7:10", "Yesterday 7:10" or the date with the time; inside a
   * sentence "last today 7:10".
   */
  private when(at: number, inSentence = false): string {
    const day =
      lastUsedText(at, this.settings().date_format, (key) => this.t(key)) ?? '';
    const word = inSentence ? day.toLocaleLowerCase(this.language()) : day;
    return `${word} ${moment.unix(at).format('H:mm')}`.trim();
  }

  private count(key: string, value: number): string {
    const text = countKey(key, value, this.language());
    return this.t(text.key, { count: this.number(value, 0) });
  }

  private grams(value: number): string {
    return `${this.number(value, 1)} g`;
  }

  private number(value: number, max: number): string {
    return numberText(value, this.language(), { max });
  }

  private t(key: string, params?: Record<string, unknown>): string {
    this.language();
    return this.translate.instant(key, params) as string;
  }
}
