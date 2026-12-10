import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';

import {
  IonButton,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonToggle,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { combineLatest, map, startWith, switchMap } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Announcer } from '../../../services/a11y/announcer.service';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeviceState } from '../../../stores/devices/device-state';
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
import { SettingsEditor } from '../../settings/settings-editor';
import { SearchDictionaries } from './search-dictionaries';

/** The count of hits is said once typing has paused this long. */
export const HITS_ANNOUNCE_DELAY_MS = 500;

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
    IonToggle,
    IonButton,
    IonIcon,
  ],
})
export class HubSearchComponent {
  private readonly translate = inject(TranslateService);
  private readonly texts = inject(SearchDictionaries);
  private readonly announcer = inject(Announcer);
  private readonly platform = inject(Platform);
  private readonly scale = inject(DeviceState).scale;
  private readonly speech = inject(TextToSpeechService);
  private readonly editor = new SettingsEditor();
  private readonly health = signal(false);

  public readonly query = input.required<string>();
  /** The id of the setting to open in its group. */
  public readonly open = output<string>();

  private readonly lang = toSignal(
    this.translate.onLangChange.pipe(
      map((change) => change.lang),
      startWith(this.translate.getCurrentLang()),
    ),
    { requireSync: true },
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

  /** Undefined while the texts load. */
  public readonly groups = computed(() => {
    const dictionaries = this.dictionaries();
    if (dictionaries === undefined) {
      return undefined;
    }
    const { dict, en } = dictionaries;
    const settings = this.editor.settings();
    const query = this.query();
    return hitGroups(
      searchSettings(query, dict, en, settings, this.capabilities()),
      dict,
      en,
      settings,
    ).map((group) => ({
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
    // Said once typing pauses: a count after every key would be noise. A
    // switch changed in a hit changes no count and says nothing.
    effect((onCleanup) => {
      this.query();
      if (this.dictionaries() === undefined) {
        return;
      }
      const timer = setTimeout(() => {
        const count = this.hitCount();
        this.announcer.announce(
          this.translate.instant(
            pluralKey('PROFILE_HUB.HITS', count, this.lang() ?? 'en'),
            { count },
          ),
        );
      }, HITS_ANNOUNCE_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  public switchInPlace(field: SettingsField, on: boolean): Promise<boolean> {
    return this.editor.change(fieldPatch(field, on));
  }

  /** What this device can show; a row that needs more is never a hit. */
  private capabilities(): ReadonlySet<SettingCapability> {
    const ios = this.platform.is('ios');
    const app = this.platform.is('capacitor');
    return new Set<SettingCapability>([
      ...(this.speech.available ? (['speech'] as const) : []),
      ...(this.speech.available && !environment.production
        ? (['speechVoice'] as const)
        : []),
      ...(this.health() ? (['health'] as const) : []),
      ...(ios ? (['ios'] as const) : []),
      ...(app && (ios || this.platform.is('android'))
        ? (['folders'] as const)
        : []),
      ...(this.scale()?.supportsTwoWeights === true
        ? (['secondWeight'] as const)
        : []),
    ]);
  }
}
