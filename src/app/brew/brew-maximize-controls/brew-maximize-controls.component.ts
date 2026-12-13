import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnInit,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  IonButton,
  IonCard,
  IonCardHeader,
  IonCol,
  IonContent,
  IonFooter,
  IonGrid,
  IonHeader,
  IonIcon,
  IonRow,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { Brew } from '../../../classes/brew/brew';
import { Settings } from '../../../classes/settings/settings';
import { BrewBrewingComponent } from '../../../components/brews/brew-brewing/brew-brewing.component';
import { timerDisplayFormat } from '../../../components/timer/timer-status';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { UIHelper } from '../../../services/uiHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';

@Component({
  selector: 'app-brew-maximize-controls',
  templateUrl: './brew-maximize-controls.component.html',
  styleUrls: ['./brew-maximize-controls.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonHeader,
    IonGrid,
    IonRow,
    IonCol,
    IonButton,
    IonIcon,
    IonContent,
    IonCard,
    IonCardHeader,
    IonFooter,
    TranslatePipe,
  ],
})
export class BrewMaximizeControlsComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  readonly uiHelper = inject(UIHelper);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly platform = inject(Platform);
  private readonly destroyRef = inject(DestroyRef);

  public static COMPONENT_ID: string = 'brew-maximize-controls';

  // Ionic's modal sets these as properties, not as signal inputs.
  @Input() public brew: Brew;
  @Input() public brewComponent: BrewBrewingComponent;
  @Input() private brewTimerTickedEvent: EventEmitter<void>;
  public settings: Settings;

  protected readonly PREPARATION_STYLE_TYPE = PREPARATION_STYLE_TYPE;
  private backButton: Subscription | undefined;

  @ViewChild('timerElement', { static: false })
  public timerElement: ElementRef;

  constructor() {
    addIcons({ closeOutline });
  }
  public ngOnInit() {
    this.settings = this.uiSettingsStorage.getSettings();

    try {
      this.backButton = this.platform.backButton.subscribeWithPriority(
        9999,
        () => this.dismiss(),
      );
      this.destroyRef.onDestroy(() => this.backButton?.unsubscribe());
    } catch (ex) {}
  }

  public ionViewDidEnter() {
    const wantedDisplayFormat = timerDisplayFormat(
      this.brew.brew_time >= 3600,
      this.settings,
    );
    this.__writeTimeNative(wantedDisplayFormat);
    // The time changes with every tick of the timer; it is written into the
    // element directly so that the ticks need no change detection.
    this.brewTimerTickedEvent
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.__writeTimeNative(wantedDisplayFormat));
  }

  private __writeTimeNative(_wantedDisplayFormat: string) {
    let writingVal = '';
    if (this.settings.brew_milliseconds === false) {
      writingVal = String(
        this.uiHelper.formatSeconds(this.brew.brew_time, _wantedDisplayFormat),
      );
    } else {
      writingVal = String(
        this.uiHelper.formatSecondsAndMilliseconds(
          this.brew.brew_time,
          this.brew.brew_time_milliseconds,
          _wantedDisplayFormat,
        ),
      );
    }

    if (this.timerElement?.nativeElement) {
      window.requestAnimationFrame(() => {
        this.timerElement.nativeElement.innerHTML = writingVal;
      });
    }
  }

  public async startTimer() {
    await this.brewComponent.timerStartPressed(undefined);
  }
  public pauseTimer() {
    this.brewComponent.timer.pauseTimer();
  }
  public resetTimer() {
    this.brewComponent.timer.reset();
  }
  public resumeTimer() {
    this.brewComponent.timerResumedPressed(undefined);
  }

  public dismiss() {
    this.backButton?.unsubscribe();
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewMaximizeControlsComponent.COMPONENT_ID,
    );
  }
}
