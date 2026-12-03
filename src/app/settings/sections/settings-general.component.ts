import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import {
  CheckboxCustomEvent,
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonCheckbox,
  IonIcon,
  IonItem,
  IonLabel,
  IonRange,
  IonSelect,
  IonSelectOption,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { informationOutline } from 'ionicons/icons';

import { Geolocation } from '@capacitor/geolocation';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { timer } from 'rxjs';

import { sleep } from '../../../classes/devices';
import SETTINGS_TRACKING from '../../../data/tracking/settingsTracking';
import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { RangeNameDirective } from '../../../directive/range-name.directive';
import { SelectLabelDirective } from '../../../directive/select-label.directive';
import { TooltipDirective } from '../../../directive/tooltip.directive';
import { BREW_DISPLAY_IMAGE_TYPE } from '../../../enums/brews/brewDisplayImageType';
import { STARTUP_VIEW_ENUM } from '../../../enums/settings/startupView';
import { THEME_MODE_ENUM } from '../../../enums/settings/themeMode';
import { KeysPipe } from '../../../pipes/keys';
import { ToFixedPipe } from '../../../pipes/toFixed';
import { AnalyticsPopoverComponent } from '../../../popover/analytics-popover/analytics-popover.component';
import { CurrencyService } from '../../../services/currencyService/currency.service';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { LANGUAGES } from '../../../stores/profile-hub-rules';
import { SettingsGroup } from '../../../stores/settings/settings-registry';
import { SaveOnReleaseDirective } from '../group/save-on-release.directive';
import { SettingsEditor } from '../settings-editor';

/** Waits for the slider to settle before telling about hidden entries. */
const RATING_HINT_DELAY_MS = 500;
/** Lets the choice close before the colors change. */
const THEME_CHANGE_DELAY_MS = 150;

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
    RouterLink,
    TranslatePipe,
    KeysPipe,
    ToFixedPipe,
    TooltipDirective,
    SelectLabelDirective,
    RangeNameDirective,
    ControlDescriptionDirective,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonItem,
    IonLabel,
    IonIcon,
    IonSelect,
    IonSelectOption,
    IonRange,
    IonCheckbox,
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
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly modalCtrl = inject(ModalController);
  private readonly themeService = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  // A field, because the plugin proxy cannot be spied on and unit tests
  // replace it here.
  private readonly geolocation = Geolocation;

  /** Sliders take no touch while the page scrolls. */
  public readonly scrolling = input(false);
  public readonly group = input.required<GeneralSettingsGroup>();

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly languages = LANGUAGES;
  protected readonly currencies = inject(CurrencyService).getCurrencies();
  protected readonly isHealthSectionAvailable = signal(false);

  protected readonly THEME_MODE_ENUM = THEME_MODE_ENUM;
  protected readonly STARTUP_VIEW = STARTUP_VIEW_ENUM;
  protected readonly BREW_DISPLAY_IMAGE_TYPE = BREW_DISPLAY_IMAGE_TYPE;

  public constructor() {
    addIcons({ informationOutline });
    this.uiHealthKit.isAvailable().then(
      () => this.isHealthSectionAvailable.set(true),
      () => this.isHealthSectionAvailable.set(false),
    );
  }

  protected async changeLanguage(language: string): Promise<void> {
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
    await sleep(THEME_CHANGE_DELAY_MS);
    if (await this.editor.change({ theme_mode: theme })) {
      await this.themeService.adjustTheme();
    }
  }

  /** Once the rating is stored; not after the page has closed. */
  private afterRatingChange(hint: () => void): void {
    timer(RATING_HINT_DELAY_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(hint);
  }

  protected warnAboutHiddenBrews(): void {
    this.afterRatingChange(() => {
      const rating = this.settings().brew_rating;
      if (this.uiBrewStorage.getAllEntries().some((e) => e.rating > rating)) {
        void this.uiAlert.showMessage(
          'PAGE_SETTINGS_BREW_RATING_CHANGED_BREWS_NOT_VISIBLE',
          'CARE',
          'CLOSE',
          true,
        );
      }
    });
  }

  protected warnAboutHiddenBeans(): void {
    this.afterRatingChange(() => {
      const rating = this.settings().bean_rating;
      if (this.uiBeanStorage.getAllEntries().some((e) => e.rating > rating)) {
        void this.uiAlert.showMessage(
          'PAGE_SETTINGS_BEAN_RATING_CHANGED_BEANS_NOT_VISIBLE',
          'CARE',
          'CLOSE',
          true,
        );
      }
    });
  }

  /** Consent is given in the question, so a tap leaves the checkbox as stored. */
  protected async askAboutAnalytics(event: CheckboxCustomEvent): Promise<void> {
    event.target.checked = this.settings().matomo_analytics === true;
    const modal = await this.modalCtrl.create({
      component: AnalyticsPopoverComponent,
      id: AnalyticsPopoverComponent.POPOVER_ID,
    });
    await modal.present();
    await modal.onWillDismiss();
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
      const current = await this.geolocation.checkPermissions();
      if (current.location === 'granted') {
        this.uiLog.info('Location permission is already granted.');
        return;
      }
      const requested = await this.geolocation.requestPermissions({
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
   * Turned on only once Health allows writing the caffeine, so the checkbox
   * shows the stored value until then.
   */
  protected async changeCaffeineTracking(
    event: CheckboxCustomEvent,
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
