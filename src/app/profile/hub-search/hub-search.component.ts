import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';

import {
  IonButton,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, map, scan, switchMap } from 'rxjs';

import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { SwitchRowComponent } from '../../../components/ui/switch-row/switch-row.component';
import { announceHits, hitsText } from '../../../services/a11y/announce-hits';
import { pageReturns } from '../../../services/a11y/page-in-front';
import { appLanguage } from '../../../services/i18n/app-language';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { hasTwoWeights } from '../../../stores/settings/second-weight-rules';
import {
  SettingCapability,
  SettingsField,
} from '../../../stores/settings/settings-registry';
import {
  fieldPatch,
  hitGroups,
  markHits,
  searchSettings,
} from '../../../stores/settings/settings-search';
import { SectionCardComponent } from '../../settings/group/section-card.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { SearchDictionaries } from './search-dictionaries';

/**
 * The hits of the settings search in the profile hub, grouped. A plain switch
 * is switched in the hit; every hit opens its setting in its group (`open`).
 */
@Component({
  selector: 'app-hub-search',
  templateUrl: './hub-search.component.html',
  styleUrl: '../profile.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    IonList,
    IonItem,
    IonLabel,
    IonButton,
    IonIcon,
    EmptyStateComponent,
    SectionCardComponent,
    SwitchRowComponent,
  ],
})
export class HubSearchComponent {
  private readonly translate = inject(TranslateService);
  private readonly texts = inject(SearchDictionaries);
  private readonly platform = inject(Platform);
  private readonly speech = inject(TextToSpeechService);
  private readonly editor = new SettingsEditor();
  private readonly health = signal(false);

  public readonly query = input.required<string>();
  /** The id of the setting to open in its group. */
  public readonly open = output<string>();

  /** "Reset search", where nothing is found. */
  public readonly cleared = output<void>();

  private readonly lang = appLanguage();
  /** How often the user came back, e.g. from a setting. */
  private readonly returns = toSignal(
    pageReturns().pipe(scan((count) => count + 1, 0)),
  );

  /** The texts of the active language and of English. */
  private readonly dictionaries = toSignal(
    toObservable(this.lang).pipe(
      switchMap((lang) =>
        combineLatest([this.texts.of(lang), this.texts.of('en')]),
      ),
      map(([dict, en]) => ({ dict, en })),
    ),
  );

  /**
   * Found again only as the query changes and on coming back to the page: a switch pressed in
   * a hit can show or hide other settings, and then another switch would stand below the
   * finger.
   */
  private readonly found = computed(() => {
    const dictionaries = this.dictionaries();
    const query = this.query();
    const health = this.health();
    this.returns();
    return dictionaries === undefined
      ? []
      : untracked(() =>
          searchSettings(
            query,
            dictionaries.dict,
            dictionaries.en,
            this.editor.settings(),
            this.capabilities(health),
          ),
        );
  });

  /** Undefined while the texts load. */
  public readonly groups = computed(() => {
    const dictionaries = this.dictionaries();
    if (dictionaries === undefined) {
      return undefined;
    }
    const { dict, en } = dictionaries;
    const settings = this.editor.settings();
    const query = this.query();
    return hitGroups(this.found(), dict, en, settings).map((group) => ({
      ...group,
      rows: group.rows.map((row) => ({
        ...row,
        labelParts: markHits(row.label, query),
      })),
    }));
  });

  private readonly hitCount = computed(() =>
    (this.groups() ?? []).reduce((sum, group) => sum + group.rows.length, 0),
  );

  public constructor() {
    addIcons({ chevronForwardOutline });
    inject(UIHealthKit)
      .isAvailable()
      .then(
        () => this.health.set(true),
        () => this.health.set(false),
      );
    // A switch changed in a hit changes no count and says nothing.
    announceHits(
      () => [this.query(), this.dictionaries()],
      () => {
        if (this.dictionaries() === undefined) {
          return undefined;
        }
        return hitsText(this.translate, this.hitCount());
      },
    );
  }

  public switchInPlace(field: SettingsField, on: boolean): Promise<boolean> {
    return this.editor.change(fieldPatch(field, on));
  }

  /** What this device can show; a row that needs more is never a hit. */
  private capabilities(health: boolean): ReadonlySet<SettingCapability> {
    const ios = this.platform.is('ios');
    const app = this.platform.is('capacitor');
    return new Set<SettingCapability>([
      ...(this.speech.available ? (['speech'] as const) : []),
      ...(health ? (['health'] as const) : []),
      ...(ios ? (['ios'] as const) : []),
      ...(app && (ios || this.platform.is('android'))
        ? (['folders'] as const)
        : []),
      ...(hasTwoWeights(this.editor.settings())
        ? (['secondWeight'] as const)
        : []),
    ]);
  }
}
