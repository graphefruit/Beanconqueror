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

import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import {
  CardAction,
  CardActionsComponent,
} from '../../../components/ui/card-actions/card-actions.component';
import { ListRowComponent } from '../../../components/ui/list-row/list-row.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../components/ui/value-row/value-row.component';
import { LongPressDirective } from '../../../directive/long-press.directive';
import { IMill } from '../../../interfaces/mill/iMill';
import { hasPhotos } from '../../../stores/beans/bean-rules';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { TranslatedText } from '../../../stores/delete-rules';
import { mergedInto } from '../../../stores/mills/merge-rules';
import { MILL_CARD_BAR } from '../../../stores/mills/mill-action-rules';
import {
  countKey,
  lastUsedText,
  millCardFacts,
} from '../../../stores/mills/mill-card-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { SettingsStore } from '../../../stores/settings/settings.store';

const KIND_KEYS = {
  hand: 'MILL_KIND_HAND',
  electric: 'MILL_KIND_ELECTRIC',
} as const;

/** The buttons of an opened card before "…": edit and details. */
const BAR: readonly CardAction[] = MILL_CARD_BAR.map((entry) => ({
  id: entry.role,
  label: entry.translationKey,
}));

/**
 * The card of a grinder: photo or icon, name, kind and scale (or
 * the installed burrs), and always three values: brews, last use and the
 * last grind size. Opened, it adds Edit · Details · "…" below the values;
 * a long press opens the sheet of "…" as well. Screen readers reach the
 * sheet by "…" only: a web view gives an element no named actions. The page
 * carries out the actions.
 */
@Component({
  selector: 'app-mill-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './mill-card.component.scss',
  host: { '[attr.data-mill]': 'mill().config.uuid' },
  imports: [
    ListRowComponent,
    ValueRowComponent,
    CardActionsComponent,
    LongPressDirective,
    AsyncImageComponent,
    IonIcon,
  ],
  template: `
    <app-list-row
      [title]="mill().name"
      [subtitle]="subtitle()"
      [side]="side()"
      [said]="said()"
      [expanded]="expanded()"
      [current]="current()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (long-press)="more.emit()"
      [long-press-delay]="450"
    >
      <span bqLead class="thumb">
        <ion-icon name="beanconqueror-pepper-mill" aria-hidden="true" />
        @if (photo(); as path) {
          <async-image class="cover" [filePath]="path" aria-hidden="true" />
        }
      </span>
      <app-value-row bqValues [values]="values()" />
      @if (expanded()) {
        <app-card-actions
          [actions]="bar"
          [name]="mill().name"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
    </app-list-row>
  `,
})
export class MillCardComponent {
  private readonly usageStore = inject(BrewUsageStore);
  private readonly millStore = inject(MillStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly translate = inject(TranslateService);

  public readonly mill = input.required<DeepReadonly<IMill>>();
  public readonly expanded = input(false);
  /** Beside the detail on a wide tablet: whether this grinder is shown. */
  public readonly current = input<boolean | undefined>(undefined);
  public readonly menuOpen = input(false);
  public readonly toggled = output<void>();
  /** A place of the bar: MILL_ACTION.EDIT or DETAIL. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  protected readonly bar = BAR;

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

  private readonly facts = computed(() => {
    const mill = this.mill();
    const uuid = mill.config.uuid;
    return millCardFacts(
      mill,
      this.usageStore.byMill().get(uuid),
      () => this.usageStore.storedBrewsOf('mill', uuid),
      this.language(),
    );
  });

  protected readonly panelId = computed(
    () => `mill-${this.mill().config.uuid}-actions`,
  );
  protected readonly photo = computed(() =>
    hasPhotos(this.mill()) ? this.mill().attachments[0] : undefined,
  );

  private readonly scale = computed(() =>
    this.say({ key: this.facts().scaleKey, params: {} }),
  );
  private readonly kind = computed(() => {
    const kind = this.facts().kind;
    return kind ? this.say({ key: KIND_KEYS[kind], params: {} }) : '';
  });
  private readonly lastUsed = computed(() => {
    return lastUsedText(
      this.facts().lastAt,
      this.settings().date_format,
      (key) => this.say({ key, params: {} }),
    );
  });

  private readonly brewCount = computed(() =>
    numberText(this.facts().brews, this.language(), { max: 0 }),
  );

  /** An archived grinder that was merged: "merged into …". */
  private readonly merged = computed(() => {
    const mill = this.mill();
    const into = mill.finished
      ? mergedInto(this.millStore.entries(), mill.config.uuid)
      : undefined;
    return into
      ? this.say({ key: 'MILL_CARD_MERGED', params: { name: into.name } })
      : '';
  });

  protected readonly subtitle = computed(() => {
    const installed = this.facts().installed;
    const first =
      this.merged() ||
      (installed
        ? this.say({ key: 'MILL_CARD_INSTALLED', params: { name: installed } })
        : this.kind());
    return [first, this.scale()].filter((part) => part !== '').join(' · ');
  });

  protected readonly side = computed(() =>
    this.mill().finished
      ? this.say({ key: 'MILL_CARD_ARCHIVED', params: {} })
      : '',
  );

  protected readonly values = computed((): ValuePair[] => {
    const facts = this.facts();
    return [
      {
        label: 'PAGE_HOME_TOTAL_BREWS',
        value: this.brewCount(),
      },
      { label: 'LAST_USE', value: this.lastUsed() ?? '–' },
      {
        label: 'LAST_USED_GRIND_SIZE_SETTING',
        value: facts.lastGrind ?? '–',
      },
    ];
  });

  /** What a screen reader says after the name, the values in words. */
  protected readonly said = computed(() => {
    const facts = this.facts();
    const lastUsed = this.lastUsed();
    const parts: (string | TranslatedText | undefined)[] = [
      facts.installed
        ? { key: 'MILL_CARD_SAY_INSTALLED', params: { name: facts.installed } }
        : undefined,
      this.kind(),
      this.scale(),
      {
        key: countKey('MILL_CARD_SAY_BREWS', facts.brews).key,
        params: { count: this.brewCount() },
      },
      lastUsed
        ? { key: 'MILL_CARD_SAY_LAST', params: { date: lastUsed } }
        : undefined,
      facts.lastGrind
        ? {
            key: 'MILL_CARD_SAY_GRIND',
            params: {
              grind: facts.lastGrindHeard
                ? this.say(facts.lastGrindHeard)
                : facts.lastGrind,
            },
          }
        : undefined,
      this.mill().finished
        ? { key: 'MILL_CARD_SAY_ARCHIVED', params: {} }
        : undefined,
      this.merged(),
    ];
    return parts
      .map((part) => (typeof part === 'object' ? this.say(part) : part))
      .filter((part): part is string => !!part)
      .map((part) => `, ${part}`)
      .join('');
  });

  private say(text: TranslatedText): string {
    // Read, so a change of the language says the card anew.
    this.language();
    return this.translate.instant(text.key, text.params) as string;
  }
}
