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

import {
  TranslateLoader,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';
import { combineLatest, map, of, startWith, switchMap } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Announcer } from '../../../services/a11y/announcer.service';
import { CoffeeBluetoothDevicesService } from '../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { TextToSpeechService } from '../../../services/textToSpeech/text-to-speech.service';
import { UIHealthKit } from '../../../services/uiHealthKit';
import {
  SettingCapability,
  SettingsField,
} from '../../../stores/settings/settings-registry';
import {
  fieldPatch,
  hitGroups,
  searchSettings,
  Translations,
} from '../../../stores/settings/settings-search';
import { SettingsEditor } from '../../settings/settings-editor';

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
  private readonly loader = inject(TranslateLoader);
  private readonly announcer = inject(Announcer);
  private readonly platform = inject(Platform);
  private readonly bluetooth = inject(CoffeeBluetoothDevicesService);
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

  /** The texts of the active language and of English, loaded once per language. */
  private readonly dictionaries = toSignal(
    toObservable(this.lang).pipe(
      switchMap((lang) => {
        const english = this.loader.getTranslation('en');
        return combineLatest([
          lang === 'en' ? english : this.loader.getTranslation(lang),
          lang === 'en' ? of(undefined) : english,
        ]);
      }),
      map(([dict, english]) => ({
        dict: dict as Translations,
        en: (english ?? dict) as Translations,
      })),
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
    return hitGroups(
      searchSettings(this.query(), dict, en, settings, this.capabilities()),
      dict,
      en,
      settings,
    );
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
            count === 1 ? 'PROFILE_HUB.HITS_ONE' : 'PROFILE_HUB.HITS_OTHER',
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
      ...(this.bluetooth.getScale()?.supportsTwoWeights === true
        ? (['secondWeight'] as const)
        : []),
    ]);
  }
}
