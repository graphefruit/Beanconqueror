import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  cafeOutline,
  chevronForwardOutline,
  flashOutline,
  pencilOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

import {
  ActionBarComponent,
  BarAction,
} from '../../../components/ui/action-bar/action-bar.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import { LongPressDirective } from '../../../directive/long-press.directive';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { countKey } from '../../../stores/mills/mill-card-rules';
import { preparationBar } from '../../../stores/preparations/preparation-action-rules';
import {
  preparationCardFacts,
  preparationLastUsed,
  spokenName,
} from '../../../stores/preparations/preparation-card-rules';
import { PreparationMenu } from '../preparation-menu';

const MACHINE_STATE_KEYS = {
  on: 'PREPARATION_LIST_MACHINE_ON',
  standby: 'PREPARATION_LIST_MACHINE_STANDBY',
  offline: 'PREPARATION_LIST_MACHINE_OFFLINE',
} as const;

/**
 * The card of a method (V4 12.3): its picture, name and style, or its
 * machine with the state the menu learned, and its brews as a sentence.
 * Opened, the bar Edit · Brew (Barista, Restore) · More follows the head,
 * and below the values its tools and "All details". A long press opens the
 * menu as "More" does. The page carries out the actions.
 */
@Component({
  selector: 'app-preparation-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './preparation-card.component.scss',
  host: {
    '[attr.data-preparation]': 'preparation().config.uuid',
    '[class.lifted]': 'menuOpen()',
  },
  imports: [
    ListRowComponent,
    ActionBarComponent,
    LongPressDirective,
    IonIcon,
    TranslatePipe,
  ],
  template: `
    <app-list-row
      [title]="preparation().name"
      [subtitle]="subtitle()"
      [said]="said()"
      [expanded]="expanded()"
      [current]="current()"
      [hint]="first()"
      [hintBeside]="true"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (long-press)="pressed.emit($event)"
      [long-press-delay]="450"
    >
      <span bqLead class="thumb">
        <ion-icon [name]="facts().icon" aria-hidden="true" />
      </span>
      <span bqValues class="sentence">{{ sentence() }}</span>
      @if (expanded()) {
        <app-action-bar
          [actions]="bar()"
          [name]="preparation().name"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit($event)"
        />
      }
      <!-- The list row shows these only on an open card. One root per block,
           so each reaches its slot. -->
      @if (tools()) {
        <p bqExtra class="tools">{{ tools() }}</p>
      }
      <button bqExtra type="button" class="details" (click)="details.emit()">
        {{ 'PREPARATION_LIST_ALL_DETAILS' | translate }}
        <ion-icon name="chevron-forward-outline" aria-hidden="true" />
      </button>
    </app-list-row>
  `,
})
export class PreparationCardComponent {
  private readonly usageStore = inject(BrewUsageStore);
  /** What the menu learned of the machines. */
  private readonly powers = inject(PreparationMenu).powers;
  private readonly translate = inject(TranslateService);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  public readonly expanded = input(false);
  /** The first card of the list, which names the gesture. */
  public readonly first = input(false);
  public readonly menuOpen = input(false);
  /** Beside the detail on a wide tablet: the head chooses, the shown one is current. */
  public readonly current = input<boolean | undefined>(undefined);
  public readonly toggled = output<void>();
  /** A place of the bar: its role. */
  public readonly action = output<string>();
  public readonly more = output<MouseEvent>();
  /** A long press on the card; opens the menu. */
  public readonly pressed = output<Event>();
  public readonly details = output<void>();

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

  protected readonly facts = computed(() =>
    preparationCardFacts(
      this.preparation(),
      this.usageStore.byPreparation().get(this.preparation().config.uuid),
      this.powers().get(this.preparation().config.uuid) ?? 'checking',
    ),
  );

  protected readonly panelId = computed(
    () => `preparation-${this.preparation().config.uuid}-actions`,
  );

  protected readonly bar = computed((): BarAction[] =>
    preparationBar(this.preparation()).map((entry) => ({
      id: entry.role,
      label: entry.translationKey,
      icon: entry.icon,
    })),
  );

  /** "Sanremo YOU · Standby", else the style: "Pourover". */
  protected readonly subtitle = computed(() => {
    const facts = this.facts();
    if (!facts.machine) {
      return this.t(facts.styleKey);
    }
    const machine = this.t(`PREPARATION_DEVICE.TYPE.${facts.machine}`);
    return facts.machineState
      ? `${machine} · ${this.t(MACHINE_STATE_KEYS[facts.machineState])}`
      : machine;
  });

  private readonly lastUsed = computed(() =>
    preparationLastUsed(this.facts().lastAt, (key) => this.t(key), {
      date: this.t('PREPARATION_LIST_DATE'),
      withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
    }),
  );

  private readonly brews = computed(() => {
    const brews = this.facts().brews;
    const text = countKey('PREPARATION_LIST_BREWS', brews);
    return this.t(text.key, {
      count: numberText(brews, this.language(), { max: 0 }),
    });
  });

  /** "412 brews · today". */
  protected readonly sentence = computed(() =>
    [this.brews(), this.lastUsed()].filter((part) => !!part).join(' · '),
  );

  protected readonly tools = computed(() => {
    const tools = this.facts().tools;
    return tools.length > 0
      ? this.t('PREPARATION_LIST_TOOLS', { tools: tools.join(', ') })
      : '';
  });

  /** Said after the name, one stop per card. */
  protected readonly said = computed(() => {
    const name = spokenName([
      this.subtitle(),
      this.sentence(),
      this.facts().archived ? this.t('PREPARATION_LIST_IN_ARCHIVE') : undefined,
    ]);
    return name ? `, ${name}` : '';
  });

  private t(key: string, params?: Record<string, unknown>): string {
    // Read, so a change of the language says the card anew.
    this.language();
    return this.translate.instant(key, params) as string;
  }

  public constructor() {
    // The icons of the bar (preparation-action-rules).
    addIcons({
      cafeOutline,
      chevronForwardOutline,
      flashOutline,
      pencilOutline,
    });
  }
}
