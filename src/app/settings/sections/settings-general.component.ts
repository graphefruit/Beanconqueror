import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonRange,
  IonToggle,
  ModalController,
  Platform,
  ToggleCustomEvent,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  choiceLabel,
  ChoiceOption,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { SegmentComponent } from '../../../components/ui/segment/segment.component';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import SETTINGS_TRACKING from '../../../data/tracking/settingsTracking';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { RowLinkDirective } from '../../../directive/row-link.directive';
import { BREW_DISPLAY_IMAGE_TYPE } from '../../../enums/brews/brewDisplayImageType';
import { STARTUP_VIEW_ENUM } from '../../../enums/settings/startupView';
import { THEME_MODE_ENUM } from '../../../enums/settings/themeMode';
import { analyticsConsent } from '../../../popover/analytics-popover/analytics-consent';
import { AnalyticsConsentSheetComponent } from '../../../popover/analytics-popover/analytics-consent-sheet.component';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { CurrencyService } from '../../../services/currencyService/currency.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { startupViewOptions } from '../../../stores/baristamode/barista-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { LANGUAGES } from '../../../stores/profile-hub-rules';
import {
  SettingsGroup,
  WEBHOOK_PATH,
} from '../../../stores/settings/settings-registry';
import { SettingsPatch } from '../../../stores/settings/settings-rules';
import {
  offStepperPatch,
  offStepperStates,
  TIME_DECIMALS,
  TimeDecimals,
  timeDecimalsOf,
  timeDecimalsPatch,
} from '../../../stores/settings/settings-view-rules';
import { announceStep, openChoice } from '../group/open-choice';
import { SaveOnReleaseDirective } from '../group/save-on-release.directive';
import { SectionTitleComponent } from '../group/section-title.component';
import { SettingsEditor } from '../settings-editor';
import { RatingScaleComponent } from './rating-scale.component';
import { SettingsAiComponent } from './settings-ai.component';
import { SettingsVisualizerComponent } from './settings-visualizer.component';

const DATE_FORMATS: readonly ChoiceOption<string>[] = [
  'DD.MM.YYYY',
  'DD/MM/YYYY',
  'MM-DD-YYYY',
  'MM/DD/YYYY',
  'YYYY-MM-DD',
  'YYYY/MM/DD',
].map((format) => ({ value: format, label: format }));

const THEMES: readonly ChoiceOption<THEME_MODE_ENUM>[] = [
  { value: THEME_MODE_ENUM.LIGHT, label: 'SETTINGS_THEME.LIGHT' },
  { value: THEME_MODE_ENUM.DARK, label: 'SETTINGS_THEME.DARK' },
  { value: THEME_MODE_ENUM.DEVICE, label: 'SETTINGS_THEME.DEVICE' },
];

const IMAGE_TYPES: readonly ChoiceOption<BREW_DISPLAY_IMAGE_TYPE>[] = [
  {
    value: BREW_DISPLAY_IMAGE_TYPE.PREPARATION,
    label: 'PAGE_SETTINGS_BREW_DISPLAY_IMAGE_TYPE_PREPARATION',
  },
  {
    value: BREW_DISPLAY_IMAGE_TYPE.BEAN,
    label: 'PAGE_SETTINGS_BREW_DISPLAY_IMAGE_TYPE_BEAN',
  },
  {
    value: BREW_DISPLAY_IMAGE_TYPE.BREW,
    label: 'PAGE_SETTINGS_BREW_DISPLAY_IMAGE_TYPE_BREW',
  },
];

const TIME_DECIMAL_KEYS: Readonly<Record<TimeDecimals, string>> = {
  0: 'SETTINGS_TIME.SECONDS',
  1: 'SETTINGS_TIME.TENTHS',
  2: 'SETTINGS_TIME.HUNDREDTHS',
  3: 'SETTINGS_TIME.THOUSANDTHS',
};

const TIME_DECIMAL_OPTIONS: readonly ChoiceOption<TimeDecimals>[] =
  TIME_DECIMALS.map((value) => ({ value, label: TIME_DECIMAL_KEYS[value] }));

/** The choices that only store the chosen value. */
type PlainChoice = 'dateFormat' | 'startupView' | 'imageType' | 'currency';

/** The groups that hold general settings. */
export type GeneralSettingsGroup = Exclude<SettingsGroup, 'geraete' | 'info'>;

/**
 * The settings without a section of their own, shown in the group of the
 * profile hub they belong to.
 */
@Component({
  selector: 'app-settings-general',
  templateUrl: './settings-general.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SaveOnReleaseDirective,
    FormsModule,
    RowLinkDirective,
    TranslatePipe,
    RangeNameDirective,
    ChoiceRowComponent,
    SegmentComponent,
    StepperComponent,
    RatingScaleComponent,
    SectionTitleComponent,
    SettingsVisualizerComponent,
    SettingsAiComponent,
    ControlDescriptionDirective,
    IonList,
    IonItem,
    IonLabel,
    IonInput,
    IonRange,
    IonToggle,
  ],
})
export class SettingsGeneralComponent {
  private readonly platform = inject(Platform);
  private readonly translate = inject(TranslateService);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly uiHealthKit = inject(UIHealthKit);
  private readonly modalCtrl = inject(ModalController);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly uiToast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly themeService = inject(ThemeService);
  private readonly openChoice = openChoice();
  // Loaded on demand, because on import the plugin watches every change of the
  // page. Resolves to the module: the plugin proxy answers `then` like any
  // method, so a promise of the proxy never settles. A field, because the proxy
  // cannot be spied on and unit tests replace it here.
  private readonly geolocation = () => import('@capacitor/geolocation');

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);
  public readonly group = input.required<GeneralSettingsGroup>();

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  /** The switch shows a change at once, and the stored value if it fails. */
  private readonly analyticsConsent = analyticsConsent((answer) =>
    this.editor.change(answer),
  );
  protected readonly isHealthSectionAvailable = signal(false);
  protected readonly announce = announceStep();
  protected readonly offPatch = offStepperPatch;
  protected readonly themes = THEMES;
  protected readonly webhookPath = WEBHOOK_PATH;
  protected readonly webhookState = computed(() =>
    this.settings().brew_by_weight_webhook.active
      ? 'MILL_DETAIL_ON'
      : 'MILL_DETAIL_OFF',
  );

  private readonly preparations = inject(PreparationStore).entries;
  private readonly startupViews = computed(() =>
    startupViewOptions(this.preparations(), this.settings().startup_view),
  );
  private readonly languages: readonly ChoiceOption<string>[] = LANGUAGES.map(
    ({ code, key }) => ({ value: code, label: key }),
  );
  private readonly currencies: readonly ChoiceOption<string>[] = Object.entries(
    inject(CurrencyService).getCurrencies() as Record<string, string>,
  ).map(([code, symbol]) => ({ value: code, label: `${code} (${symbol})` }));
  private readonly plainChoices: Readonly<
    Record<
      PlainChoice,
      {
        titleKey: string;
        options: () => readonly ChoiceOption<string>[];
        patch: (value: string) => SettingsPatch;
      }
    >
  > = {
    dateFormat: {
      titleKey: 'PAGE_SETTINGS_DATE_FORMAT',
      options: () => DATE_FORMATS,
      patch: (date_format) => ({ date_format }),
    },
    startupView: {
      titleKey: 'PAGE_SETTINGS_STARTUP_VIEW',
      options: () => this.startupViews(),
      patch: (view) => ({ startup_view: view as STARTUP_VIEW_ENUM }),
    },
    imageType: {
      titleKey: 'SETTINGS_ROW.BREW_CARD_IMAGE',
      options: () => IMAGE_TYPES,
      patch: (type) => ({
        brew_display_image_type: type as BREW_DISPLAY_IMAGE_TYPE,
      }),
    },
    currency: {
      titleKey: 'PAGE_SETTINGS_CURRENCY',
      options: () => this.currencies,
      patch: (currency) => ({ currency }),
    },
  };

  /** What the choice rows show: text keys, or the text itself. */
  protected readonly chosen = computed(() => {
    const settings = this.settings();
    return {
      language: choiceLabel(this.languages, settings.language),
      startupView: choiceLabel(this.startupViews(), settings.startup_view),
      imageType: choiceLabel(IMAGE_TYPES, settings.brew_display_image_type),
      currency: choiceLabel(this.currencies, settings.currency),
      timeDecimals: TIME_DECIMAL_KEYS[timeDecimalsOf(settings)],
    };
  });

  /** Each switch with its value, shown as one stepper with "off". */
  protected readonly steppers = computed(() =>
    offStepperStates(this.settings()),
  );

  public constructor() {
    this.uiHealthKit.isAvailable().then(
      () => this.isHealthSectionAvailable.set(true),
      () => this.isHealthSectionAvailable.set(false),
    );
  }

  protected async choose(choice: PlainChoice): Promise<void> {
    const { titleKey, options, patch } = this.plainChoices[choice];
    const current = {
      dateFormat: this.settings().date_format,
      startupView: this.settings().startup_view,
      imageType: this.settings().brew_display_image_type,
      currency: this.settings().currency,
    }[choice];
    const value = await this.openChoice(
      this.translate.instant(titleKey),
      options(),
      current,
    );
    if (value !== undefined && value !== current) {
      await this.editor.change(patch(value));
    }
  }

  protected async chooseTimeDecimals(): Promise<void> {
    const current = timeDecimalsOf(this.settings());
    const value = await this.openChoice(
      this.translate.instant('SETTINGS_TIME.DISPLAY'),
      TIME_DECIMAL_OPTIONS,
      current,
    );
    if (value !== undefined && value !== current) {
      await this.editor.change(timeDecimalsPatch(value));
    }
  }

  protected async chooseLanguage(): Promise<void> {
    const language = await this.openChoice(
      this.translate.instant('PAGE_SETTINGS_LANGUAGE'),
      this.languages,
      this.settings().language,
    );
    if (language !== undefined && language !== this.settings().language) {
      await this.changeLanguage(language);
    }
  }

  private async changeLanguage(language: string): Promise<void> {
    if (!(await this.editor.change({ language }))) {
      return;
    }
    this.translate.use(language);
    this.uiAnalytics.trackEvent(
      SETTINGS_TRACKING.TITLE,
      SETTINGS_TRACKING.ACTIONS.SET_LANGUAGE.CATEGORY,
      language,
    );
    this.uiHelper.setMomentLocale(language);
  }

  protected async changeTheme(theme: THEME_MODE_ENUM): Promise<void> {
    if (theme === this.settings().theme_mode) {
      return;
    }
    if (await this.editor.change({ theme_mode: theme })) {
      await this.themeService.adjustTheme();
    }
  }

  /**
   * Turning analytics on asks first, and the switch shows the stored value
   * until the answer is saved; turning it off stops tracking at once.
   */
  protected async changeAnalytics(event: ToggleCustomEvent): Promise<void> {
    if (!event.detail.checked) {
      if (await this.analyticsConsent(false, moment().unix())) {
        await this.uiToast.showInfoToast('ANALYTICS.OFF');
      }
      return;
    }
    const toggle = event.target;
    toggle.checked = this.settings().matomo_analytics === true;
    const consented = await AnalyticsConsentSheetComponent.ask(
      this.modalCtrl,
      this.tabletLayout.tablet(),
    );
    // Ionic does not hand the focus back to the switch; it would be lost.
    focusWhenShown(toggle);
    if (consented && (await this.analyticsConsent(true, moment().unix()))) {
      this.announcer.announce(this.translate.instant('ANALYTICS.ON'));
    }
  }

  /** Saved once the field is left; an unchanged name is not written again. */
  protected async changeNickname(typed: string): Promise<void> {
    const nickname = (typed ?? '').trim();
    if (nickname !== this.settings().user.nickname) {
      await this.editor.change({ user: { nickname } });
    }
  }

  /** Enter confirms the field like leaving it, which saves it. */
  protected leaveField(event: Event): void {
    (event.target as HTMLElement).blur();
  }

  /** Android asks for the location once the brews are to keep it. */
  protected async changeCoordinates(track: boolean): Promise<void> {
    if (
      !(await this.editor.change({ track_brew_coordinates: track })) ||
      !track ||
      !this.platform.is('android')
    ) {
      return;
    }
    try {
      const { Geolocation } = await this.geolocation();
      const current = await Geolocation.checkPermissions();
      if (current.location === 'granted') {
        this.uiLog.info('Location permission is already granted.');
        return;
      }
      const requested = await Geolocation.requestPermissions({
        permissions: ['location'],
      });
      if (requested.location !== 'granted') {
        throw new Error(
          'Permission request did not work, maybe the user declined?',
        );
      }
    } catch (error) {
      this.uiLog.warn('Error obtaining location permission:', error);
    }
  }

  /**
   * Turned on only once Health allows writing the caffeine, so the switch
   * shows the stored value until then.
   */
  protected async changeCaffeineTracking(
    event: ToggleCustomEvent,
  ): Promise<void> {
    if (!event.detail.checked) {
      await this.editor.change({ track_caffeine_consumption: false });
      return;
    }
    event.target.checked = this.settings().track_caffeine_consumption === true;
    const choice = await this.uiAlert.showConfirm(
      'HEALTH_KIT_QUESTION_MESSAGE',
      'HEALTH_KIT_QUESTION_TITLE',
      true,
    );
    let allowed = false;
    if (choice === 'YES') {
      allowed = await this.uiHealthKit.requestAuthorization().then(
        () => true,
        () => false,
      );
    }
    await this.editor.change({ track_caffeine_consumption: allowed });
  }
}
