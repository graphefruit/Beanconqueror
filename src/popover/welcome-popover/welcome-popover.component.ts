import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonRow,
  IonTitle,
  ModalController,
  Platform,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../classes/storedOrReported';
import { ThemeService } from '../../services/theme/theme.service';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { UIMillHelper } from '../../services/uiMillHelper';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { analyticsAnswer } from '../../stores/settings/analytics-rules';
import { SettingsStore } from '../../stores/settings/settings.store';

@Component({
  selector: 'welcome-popover',
  templateUrl: './welcome-popover.component.html',
  styleUrls: ['./welcome-popover.component.scss'],
  imports: [
    TranslatePipe,
    IonHeader,
    IonTitle,
    IonContent,
    IonIcon,
    IonFooter,
    IonRow,
    IonCol,
    IonButton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class WelcomePopoverComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly settingsStore = inject(SettingsStore);
  private readonly uiAlert = inject(UIAlert);
  private readonly platform = inject(Platform);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiMillHelper = inject(UIMillHelper);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly themeService = inject(ThemeService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  public readonly slide = signal(1);
  private readonly welcomeSlider = viewChild<ElementRef>('slider');

  public ngOnInit() {
    this.themeService.setLightMode();
    try {
      setTimeout(() => {
        try {
          /** Somehow on android device, the swiper scrolled to the latest tile, and didn't show the first one.
                    This was repeatable on google pixel 4a5g, but not on pixel 2XL, and more funny,
                     this was just repeatable on a production build app **/
          this.welcomeSlider()?.nativeElement.swiper.slideTo(0);
          this.welcomeSlider()?.nativeElement.swiper.pagination.update(true);
        } catch (ex) {}
      }, 500);
      // Hardware back must not close the first start before it is finished.
      const hardwareBack = this.platform.backButton.subscribeWithPriority(
        9999,
        () => undefined,
      );
      this.destroyRef.onDestroy(() => hardwareBack.unsubscribe());
    } catch (ex) {}
  }

  public async dontActivateAnalytics() {
    this.uiAnalytics.disableTracking();
    await this.answerAnalytics(false);
    this.showNextStep();
  }

  /** Tracks only once the consent is stored. */
  public async understoodAnalytics() {
    if (await this.answerAnalytics(true)) {
      this.uiAnalytics.enableTracking();
    }
    this.showNextStep();
  }

  /**
   * When the answer could not be saved, the user is told and the welcome
   * leads on: the question is asked again at the next start.
   */
  private answerAnalytics(consent: boolean): Promise<boolean> {
    return storedOrReported(this.uiAlert, () =>
      this.settingsStore.update((draft) =>
        Object.assign(draft, analyticsAnswer(consent)),
      ),
    );
  }

  public async skip() {
    this.showNextStep();
  }

  /**
   * Leads on once the form of the step has closed: until then Ionic keeps the
   * focus in the form, and afterwards it hands the focus back to the button
   * that opened it, which is hidden once the next step shows.
   */
  private async next(): Promise<void> {
    const form = await this.modalController.getTop();
    if (form && form !== this.host.closest('ion-modal')) {
      await form.onDidDismiss();
    }
    this.showNextStep();
  }

  /**
   * The button that led on is in a step that is hidden now, so the focus
   * moves to the heading of the next step.
   */
  private showNextStep(): void {
    this.slide.update((slide) => slide + 1);
    this.welcomeSlider()?.nativeElement.swiper.slideNext();
    afterNextRender(
      () =>
        this.host
          .querySelector<HTMLElement>(
            'swiper-slide:not([inert]) [role="heading"]',
          )
          ?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }

  public async addBean() {
    await this.uiBeanHelper.addBean(true);
    await this.next();
  }

  public async addPreparation() {
    await this.uiPreparationHelper.addPreparation(true);
    await this.next();
  }

  public async addMill() {
    await this.uiMillHelper.addMill(true);
    await this.next();
  }

  /** Closes also when it was not saved; the welcome then shows again. */
  public async finish() {
    await storedOrReported(this.uiAlert, () =>
      this.settingsStore.update((draft) => {
        draft.welcome_page_showed = true;
      }),
    );
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      'welcome-popover',
    );
  }
}
