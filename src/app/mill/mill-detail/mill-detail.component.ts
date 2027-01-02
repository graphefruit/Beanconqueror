import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bluetoothOutline, documentTextOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { GrinderType } from '../../../classes/devices/types';
import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../../components/ui/detail/detail-group.component';
import { DetailHeadComponent } from '../../../components/ui/detail/detail-head.component';
import { DetailPhotoComponent } from '../../../components/ui/detail/detail-photo.component';
import { SentenceComponent } from '../../../components/ui/sentence/sentence.component';
import { StandingComponent } from '../../../components/ui/standing/standing.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../components/ui/value-row/value-row.component';
import { MILL_ACTION } from '../../../enums/mills/millActions';
import { sentenceOf, sentenceText } from '../../../interfaces/i18n/sentence';
import { IMill } from '../../../interfaces/mill/iMill';
import {
  GrinderStandings,
  ToldStanding,
} from '../../../services/grinder-standings';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { UIImage } from '../../../services/uiImage';
import { kilograms } from '../../../stores/brews/brew-usage-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { grindUnitOf } from '../../../stores/brews/field-view-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { isArchived } from '../../../stores/core/archive-rules';
import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { millSpeedText } from '../../../stores/core/value-text';
import {
  burrUses,
  installedBurr,
  showsBurrChoice,
} from '../../../stores/mills/burr-rules';
import { grindScaleOf, shownGrind } from '../../../stores/mills/grind-scale';
import { storedGrinder } from '../../../stores/mills/grinder-link-rules';
import {
  GrinderAction,
  MODEL_OF_GRINDER,
} from '../../../stores/mills/grinder-view-rules';
import { mergedInto } from '../../../stores/mills/merge-rules';
import {
  grindPart,
  isLongGrind,
  lastUsedText,
  millCardFacts,
  millIllustration,
  millLead,
} from '../../../stores/mills/mill-card-rules';
import { detailBurrs } from '../../../stores/mills/mill-detail-rules';
import {
  scaleSummary,
  speedSummary,
} from '../../../stores/mills/mill-form-rules';
import { modelPreset } from '../../../stores/mills/mill-models';
import { hasAdjustableFeed } from '../../../stores/mills/mill-rules';
import { MillStore, toLegacyMill } from '../../../stores/mills/mill.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { MillFormFocus } from '../mill-form/mill-form.component';
import { MillGrindStatsComponent } from './mill-grind-stats.component';

/** A row that opens the form at its field. */
interface FieldRow {
  readonly focus: MillFormFocus;
  readonly label: string;
  readonly value: string;
  readonly said: string;
}

/** The row that leads to its Bluetooth grinder. */
interface ConnectionRow {
  readonly name: string;
  /** Below the name, unless it is how the grinder stands. */
  readonly hint: string;
  readonly standing?: ToldStanding;
  readonly action: GrinderAction;
}

/** What a mill without a model may be. */
const GRINDER_NAME =
  modelPreset(MODEL_OF_GRINDER[GrinderType.BOOKOO_MOTTO])?.name ?? '';

/**
 * What the grinder detail shows below its bar: the dark head with the first photo, which
 * opens all, or the drawing of the grinder, its name, what it is and what its brews add up
 * to; then a card each for the burrs from the second one on, the grind statistics, the rows
 * Scale, Speed, Bean feed and Grind timer, which open the form at their field (`edit`), its
 * Bluetooth grinder, which it also tells of in the head, and the note. A
 * page on a phone, the right column on a wide tablet and a modal over a brew give it its bar.
 */
@Component({
  selector: 'app-mill-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    DetailGroupComponent,
    DetailHeadComponent,
    DetailPhotoComponent,
    MillGrindStatsComponent,
    SentenceComponent,
    StandingComponent,
    ValueRowComponent,
    IonItem,
    IonLabel,
    IonList,
  ],
  host: { '[class.large]': 'large()' },
  styleUrls: [
    '../../equipment/equipment-head.scss',
    '../../equipment/equipment-rows.scss',
    './mill-detail.component.scss',
  ],
  template: `
    <app-detail-head
      #head
      [name]="mill().name"
      [lines]="lines()"
      [titleId]="titleId() || null"
    >
      <app-detail-photo
        bqLead
        [icon]="illustration()"
        [photos]="photos()"
        [label]="photoSaid()"
        (opened)="showPhotos()"
      />
      @if (standing(); as now) {
        <app-standing
          bqRating
          class="standing"
          [on]="now.standing === 'connected'"
          [word]="now.word | translate"
        />
      }
      @if (grinderKey(); as key) {
        <div bqBelow class="connect">
          <button
            type="button"
            class="bq-outline-pill bq-outline-pill-key"
            [class.bq-outline-pill-main]="key.isMain"
            (click)="grinder.emit(key.action)"
          >
            {{ key.label | translate }}
          </button>
          @if (!key.isMain) {
            <p>{{ 'MACHINE_PAGE.CONNECTS_ITSELF' | translate }}</p>
          }
        </div>
      }
      @if (values().length > 0) {
        <app-value-row bqBelow class="values" inHead [values]="values()" />
      }
      @if (longGrind(); as long) {
        <p bqBelow class="long">
          <span class="label">{{
            'LAST_USED_GRIND_SIZE_SETTING' | translate
          }}</span>
          &ngsp;<span class="value">{{ long.text }}</span>
          @if (long.speed; as speed) {
            &ngsp;<span class="label" aria-hidden="true">{{ speed.shown }}</span
            ><span class="visually-hidden">{{ speed.said }}</span>
          }
        </p>
      }
      @if (used()) {
        <p bqBelow class="used">{{ used() }}</p>
      }
      <!-- Without the picture its photos are opened by a word. -->
      @if (photos().length > 0 && head.bare()) {
        <app-detail-photo
          bqBelow
          [word]="true"
          [label]="
            'MILL_DETAIL_PHOTOS_SCREEN_READER'
              | translate: { millName: mill().name }
          "
          (opened)="showPhotos()"
        />
      }
    </app-detail-head>

    <div class="detail">
      @if (burrs().length > 0) {
        <app-detail-group
          rows
          icon="beanconqueror-nodo-coffee-grinder"
          data-group="burrs"
          [headingLevel]="2"
          [heading]="'MILL_BURRS' | translate"
        >
          <ion-list class="bq-rows" lines="full">
            @for (burr of burrs(); track burr.uuid) {
              <ion-item
                button
                detail="true"
                class="burr"
                (click)="edit.emit(burr.focus)"
              >
                <ion-label>
                  <span class="visually-hidden">{{ burr.said }}</span>
                  <span
                    class="entry"
                    aria-hidden="true"
                    [class.wordy]="burr.isWordy"
                  >
                    <span class="words">
                      <span class="name">{{ burr.name }}</span>
                      <span class="hint">
                        @for (part of burr.parts; track $index) {
                          <!-- prettier-ignore -->
                          <span class="part" [class.on]="part.isInstalled">{{ part.text }}</span>{{
                            $last ? '' : ' · '
                          }}
                        }
                      </span>
                    </span>
                    @if (burr.last; as last) {
                      <app-sentence class="last" [text]="last" />
                    }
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
                <ion-label class="bq-action">{{
                  'MILL_BURR_CHANGE' | translate
                }}</ion-label>
              </ion-item>
            }
          </ion-list>
        </app-detail-group>
      }

      <app-mill-grind-stats [mill]="mill()" (edit)="edit.emit($event)" />

      <app-detail-group
        rows
        icon="beanconqueror-nodo-gauge"
        data-group="scale"
        [headingLevel]="2"
        [heading]="'MILL_SCALE_AND_BREWING' | translate"
      >
        <ion-list class="bq-rows" lines="full">
          @for (row of fields(); track row.focus) {
            <ion-item
              button
              detail="true"
              [attr.data-field]="row.focus"
              (click)="edit.emit(row.focus)"
            >
              <ion-label>
                <span class="visually-hidden">{{ row.said }}</span>
                <span class="entry" aria-hidden="true">
                  <span class="words name">{{ row.label }}</span>
                  <span class="field-value">{{ row.value }}</span>
                </span>
              </ion-label>
            </ion-item>
          }
        </ion-list>
      </app-detail-group>

      @if (connection(); as row) {
        <app-detail-group
          rows
          icon="bluetooth-outline"
          data-group="connection"
          [headingLevel]="2"
          [heading]="'PREPARATION_MACHINE_CONNECTION' | translate"
        >
          <ion-list class="bq-rows" lines="full">
            <ion-item button detail="true" (click)="grinder.emit(row.action)">
              <ion-label>
                <span class="name">{{ row.name }}</span>
                <span class="visually-hidden">, </span>
                @if (row.standing; as now) {
                  <span class="hint"
                    ><app-standing
                      [on]="now.standing === 'connected'"
                      [word]="now.word | translate"
                  /></span>
                } @else {
                  <span class="hint">{{ row.hint }}</span>
                }
              </ion-label>
            </ion-item>
          </ion-list>
        </app-detail-group>
      }

      @if (mill().note) {
        <app-detail-group
          icon="document-text-outline"
          data-group="note"
          [headingLevel]="2"
          [heading]="'NOTES' | translate"
        >
          <p class="note">{{ mill().note }}</p>
        </app-detail-group>
      }
    </div>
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
  /** Beside the list: the name is the title of the column by this id. */
  public readonly titleId = input('');
  /** A value asks to open the form at its field. */
  public readonly edit = output<MillFormFocus>();
  /** Asks for the wizard or the page of its Bluetooth grinder. */
  public readonly grinder = output<GrinderAction>();
  /** Asks to install other burrs. */
  public readonly changeBurrs = output<void>();

  private readonly grinders = inject(GrinderStandings);
  private readonly offer = computed(() => this.grinders.offerOf(this.mill()));
  private readonly told = computed(() => this.grinders.of(this.mill()));
  /** How its Bluetooth grinder stands, where it has one or its model is one. */
  protected readonly standing = computed(() =>
    this.offer().isTold ? this.told() : undefined,
  );
  /** Red only where there is no grinder yet: outside of a brew one is hardly ever connected. */
  protected readonly grinderKey = computed(() => {
    const action = this.offer().key;
    const isMain = action === MILL_ACTION.CONNECT_GRINDER;
    return (
      action && {
        action,
        isMain,
        label: isMain ? 'GRINDER.CONNECT' : 'CONNECT',
      }
    );
  });
  protected readonly connection = computed((): ConnectionRow | undefined => {
    const { row } = this.offer();
    if (!row) {
      return undefined;
    }
    if (row === 'connect') {
      return {
        name: this.t('GRINDER.CONNECT'),
        hint: GRINDER_NAME,
        action: MILL_ACTION.CONNECT_GRINDER,
      };
    }
    const device = storedGrinder(this.mill());
    return {
      // Its address would tell nobody anything.
      name: device?.label || device?.bluetoothName || GRINDER_NAME,
      hint: this.t('GRINDER.ARCHIVED'),
      standing: row === 'device' ? this.told() : undefined,
      action: MILL_ACTION.GRINDER_SETTINGS,
    };
  });

  private readonly language = appLanguage();
  protected readonly large = largeTextOfApp();

  private readonly millBrews = computed(() =>
    this.usage.storedBrewsOf('mill', this.mill().config.uuid),
  );
  private readonly millUsage = computed(() =>
    this.usage.byMill().get(this.mill().config.uuid),
  );
  private readonly facts = computed(() =>
    millCardFacts(
      this.mill(),
      this.millUsage(),
      () => this.millBrews(),
      this.language(),
    ),
  );

  protected readonly photos = computed(() => this.mill().attachments ?? []);
  protected readonly illustration = computed(() =>
    millIllustration(this.facts().kind),
  );
  protected readonly photoSaid = computed(() =>
    this.t('MILL_DETAIL_PHOTO_SAY', {
      count: this.photos().length,
      name: this.mill().name,
    }),
  );

  /**
   * What the grinder is: its kind, the installed burrs or where it went; whether it is
   * archived, and that it was never used.
   */
  protected readonly lines = computed((): string[][] => {
    const mill = this.mill();
    const archived = isArchived(mill);
    const into = archived
      ? mergedInto(this.millStore.entries(), mill.config.uuid)
      : undefined;
    const { brews } = this.facts();
    const line = [
      millLead(this.facts(), into?.name ?? '', (key, params) =>
        this.t(key, params),
      ),
      archived ? this.t('MILL_CARD_SAY_ARCHIVED') : undefined,
      brews === 0 ? this.counted('MILL_CARD_SAY_BREWS', 0) : undefined,
    ].filter((part): part is string => !!part);
    return line.length > 0 ? [line] : [];
  });

  /** The speed of the brew with the last grind size. */
  private readonly speed = computed(() => {
    const speed = millSpeedText(
      this.facts().lastSpeed ?? 0,
      this.language(),
      this.t,
    );
    return speed && { shown: speed.shown, said: speed.spoken };
  });

  /** A last grind size in so many words that it takes the width of the head. */
  protected readonly longGrind = computed(() => {
    const { lastGrind } = this.facts();
    return lastGrind && isLongGrind(lastGrind)
      ? { text: lastGrind, speed: this.speed() }
      : undefined;
  });

  /** Brews, last grind size and last use; nothing for a grinder never used. */
  protected readonly values = computed((): ValuePair[] => {
    const facts = this.facts();
    if (facts.brews === 0) {
      return [];
    }
    const { lastGrind: grind, lastGrindHeard: heard } = facts;
    const used = lastUsedText(
      facts.lastAt,
      this.settings().date_format,
      (key) => this.t(key),
      moment(this.today()),
    );
    return [
      { label: 'PAGE_HOME_TOTAL_BREWS', value: this.number(facts.brews) },
      ...(grind && !this.longGrind()
        ? [
            {
              label: 'LAST_USED_GRIND_SIZE_SETTING',
              value: grind,
              unit:
                heard &&
                grindUnitOf(grind, {
                  t: this.t,
                  grindScale: grindScaleOf(this.mill()),
                }),
              said: heard && this.t(heard.key, heard.params),
              note: this.speed(),
            },
          ]
        : []),
      ...(used ? [{ label: 'LAST_USE', value: used, date: true }] : []),
    ];
  });

  /** "23 beans · 12.4 kg ground": the different beans and what was ground of them. */
  protected readonly used = computed(() => {
    const usage = this.millUsage();
    const beans = usage?.beans.size ?? 0;
    return [
      beans > 0 ? this.counted('PREPARATION_DETAIL_BEANS', beans) : '',
      this.kilogramsText(usage?.grindWeight ?? 0),
    ]
      .filter((part) => part !== '')
      .join(' · ');
  });

  protected readonly canChangeBurrs = computed(() =>
    showsBurrChoice(this.mill()),
  );

  protected readonly burrs = computed(() => {
    const mill = this.mill();
    const uses = burrUses(this.millBrews(), mill);
    return detailBurrs(mill, uses, installedBurr(mill)?.config.uuid).map(
      (burr) => {
        const states = [
          { text: burr.installed ? 'MILL_BURR_INSTALLED' : '', on: true },
          { text: burr.archived ? 'MILL_CARD_SAY_ARCHIVED' : '', on: false },
        ]
          .filter((state) => state.text !== '')
          .map(({ text, on }) => ({ text: this.t(text), isInstalled: on }));
        const used = [
          burr.brews > 0 ? this.counted('MILL_CARD_SAY_BREWS', burr.brews) : '',
          this.kilogramsText(burr.grams),
        ].filter((part) => part !== '');
        const grind = shownGrind(
          burr.lastGrind,
          grindScaleOf(mill),
          this.language(),
        );
        const last = grind
          ? sentenceOf(this.t, 'MILL_DETAIL_LAST', { grind: grindPart(grind) })
          : undefined;
        return {
          uuid: burr.uuid,
          focus: `burr:${burr.uuid}` as MillFormFocus,
          name: burr.name,
          parts: [
            ...states,
            ...used.map((text) => ({ text, isInstalled: false })),
          ],
          last,
          isWordy: isLongGrind(grind),
          said: [
            burr.name,
            ...states.map((state) => state.text),
            ...used.slice(0, 1),
            last ? sentenceText(last) : '',
            ...used.slice(1),
            this.t('EDIT'),
          ]
            .filter((part) => part !== '')
            .join(', '),
        };
      },
    );
  });

  /** "1.5 kg ground", empty below 50 g. */
  private kilogramsText(grams: number): string {
    const kg = kilograms(grams);
    return kg > 0
      ? this.t('MILL_DETAIL_KG_GROUND', {
          kg: numberText(kg, this.language(), { min: 1, max: 1 }),
        })
      : '';
  }

  private counted(prefix: string, count: number): string {
    const text = countKey(prefix, count, this.language());
    return this.t(text.key, { count: this.number(count) });
  }

  protected readonly fields = computed((): FieldRow[] => {
    const mill = this.mill();
    const short = scaleSummary(grindScaleOf(mill), this.language());
    const scale = this.t(short.key, short.params);
    const speed = speedSummary(mill, this.language());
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
        this.t(speed.key, speed.params),
        this.t(speed.said, speed.params),
      ),
      ...(hasAdjustableFeed(mill)
        ? [row('feed', 'MILL_FEED', this.t('MILL_DETAIL_ON'))]
        : []),
      row('timer', 'MILL_TIMER', timer),
    ];
  });

  public constructor() {
    addIcons({ bluetoothOutline, documentTextOutline });
  }

  protected async showPhotos(): Promise<void> {
    await this.uiImage.viewPhotos(toLegacyMill(this.mill()));
  }

  private number(value: number): string {
    return numberText(value, this.language(), { max: 0 });
  }
}
