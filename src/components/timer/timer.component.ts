import {
  ChangeDetectionStrategy,
  Component,
  computed,
  EventEmitter,
  inject,
  input,
  OnDestroy,
  OnInit,
  Output,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  ModalController,
  Platform,
} from '@ionic/angular';

import { Device } from '@capacitor/device';
import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import {
  clockTimeOf,
  timerDisplayFormat,
  timerDisplayTime,
} from '../../brew-session/rules/timer-status';
import { SessionClock } from '../../brew-session/session-clock';
import { Settings } from '../../classes/settings/settings';
import { PickerFieldDirective } from '../../directive/picker-field.directive';
import { TransformDateDirective } from '../../directive/transform-date';
import { DatetimePopoverComponent } from '../../popover/datetime-popover/datetime-popover.component';
import { UISettingsStorage } from '../../services/uiSettingsStorage';

@Component({
  selector: 'timer',
  templateUrl: './timer.component.html',
  styleUrls: ['./timer.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TransformDateDirective,
    TranslatePipe,
    IonItem,
    IonInput,
    PickerFieldDirective,
    IonButton,
    IonIcon,
  ],
})
export class TimerComponent implements OnInit, OnDestroy {
  private readonly modalCtrl = inject(ModalController);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly platform = inject(Platform);

  public readonly label = input<string>();
  public readonly hideControlButtons = input(false, {
    alias: 'hide-control-buttons',
  });
  /**
   * The time a new timer starts with, e.g. the stored time of a field that
   * is rendered again. It is only read when the timer is created; after that
   * the timer keeps its own time.
   */
  public readonly initialSeconds = input<number>();
  public readonly initialMilliseconds = input<number>();
  @Output() public timerTicked = new EventEmitter();

  // The timer counts outside of the template's events, so what it shows is
  // held in signals.
  private readonly shownTime = signal(moment().startOf('day').toISOString());
  public get displayingTime(): string {
    return this.shownTime();
  }
  public set displayingTime(value: string) {
    this.shownTime.set(value);
  }

  private readonly clock = new SessionClock(() => ({
    tickMs: 10,
    withMilliseconds: this.settings?.brew_milliseconds === true,
  }));
  protected readonly status = this.clock.status;
  public settings: Settings;
  protected readonly displayFormat = computed(() =>
    timerDisplayFormat(this.status().hours, this.settings),
  );
  private isIos16 = false;
  constructor() {
    this.settings = this.uiSettingsStorage.getSettings();
    Device.getInfo().then((deviceInfo) => {
      this.isIos16 =
        this.platform.is('ios') && deviceInfo.osVersion.indexOf('16.') >= 0;
    });

    this.clock.ticks$.subscribe(() => {
      this.takeClockTime();
      // With milliseconds shown the form is told when the timer starts, stops or is set, not at each tick.
      if (!this.settings?.brew_milliseconds) {
        this.changeEvent();
      }
    });
  }

  private __preventEventClickOnIos(_event) {
    try {
      //Just do this on iOS 16.X...
      if (_event && this.isIos16) {
        _event.target.blur();
        _event.cancelBubble = true;
        _event.preventDefault();
        _event.stopImmediatePropagation();
        _event.stopPropagation();
      }
    } catch (ex) {}
  }

  public ngOnInit(): void {
    this.initTimer();
    this.setTime(this.initialSeconds() ?? 0, this.initialMilliseconds() ?? 0);
  }

  public ngOnDestroy(): void {
    this.clock.dispose();
  }

  public initTimer(): void {
    this.clock.reset();
    this.takeClockTime();
  }

  public startTimer(_resumed: boolean = false, _event = null) {
    this.__preventEventClickOnIos(_event);
    if (_resumed) {
      this.clock.resume();
    } else {
      this.clock.start();
    }
    this.changeEvent();
  }

  public pauseTimer(_event = null) {
    this.__preventEventClickOnIos(_event);
    this.clock.pause();
    this.changeEvent();
  }

  public resumeTimer(_event = null) {
    this.__preventEventClickOnIos(_event);
    this.startTimer(true);
  }

  public getSeconds(): number {
    return this.clock.now().seconds;
  }
  public getMilliseconds(): number {
    return this.clock.now().milliseconds;
  }

  public reset(_event = null) {
    this.__preventEventClickOnIos(_event);
    this.initTimer();
    this.changeEvent();
  }

  public changeEvent() {
    this.timerTicked.emit();
  }
  public setTime(seconds: number, milliseconds: number = 0): void {
    this.clock.show({
      seconds,
      milliseconds: milliseconds !== 0 ? milliseconds : this.getMilliseconds(),
    });
    this.takeClockTime();
  }

  private takeClockTime(): void {
    this.displayingTime = timerDisplayTime(
      this.displayingTime,
      this.clock.now(),
    );
  }

  /**Somehow on devices an double/tripple click is triggered, and we can't fix this somehow, so we check if the popover is already shown and else ignore the triple tap**/
  private _overLaytimeShown: boolean = false;
  public async showTimeOverlay(_event) {
    if (this._overLaytimeShown === true) {
      return;
    }

    try {
      //Just do this on iOS 16.X...
      if (_event && this.isIos16) {
        if (_event.target.outerHTML.indexOf('<ion-input') >= 0) {
          /** If <ion-input is the start, the click was somehow done by the button, else just the "input" is clicked...
           * Thats why we return here, and ignore the click.
           */
          //return;
        }
      }
    } catch (ex) {}
    _event.stopPropagation();
    _event.stopImmediatePropagation();
    this._overLaytimeShown = true;
    try {
      const modal = await this.modalCtrl.create({
        component: DatetimePopoverComponent,
        id: 'datetime-popover',
        cssClass: 'popover-actions',
        animated: false,
        breakpoints: [0, 0.5, 0.75, 1],
        initialBreakpoint: 0.75,
        componentProps: { displayingTime: this.displayingTime },
      });
      await modal.present();
      const modalData = await modal.onWillDismiss();
      if (
        modalData !== undefined &&
        modalData.data &&
        modalData.data.displayingTime !== undefined
      ) {
        this.displayingTime = modalData.data.displayingTime;
        this.clock.set(clockTimeOf(this.displayingTime));
        this.changeEvent();
      }
    } finally {
      this._overLaytimeShown = false;
    }
  }
}
