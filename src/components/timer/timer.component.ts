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

import { Settings } from '../../classes/settings/settings';
import { PickerFieldDirective } from '../../directive/picker-field.directive';
import { TransformDateDirective } from '../../directive/transform-date';
import { ITimer } from '../../interfaces/timer/iTimer';
import { DatetimePopoverComponent } from '../../popover/datetime-popover/datetime-popover.component';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import {
  NEW_TIMER_STATUS,
  sameTimerStatus,
  timerDisplayFormat,
  timerStatus,
} from './timer-status';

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
  @Output() public timerStarted = new EventEmitter();
  @Output() public timerPaused = new EventEmitter();
  @Output() public timerReset = new EventEmitter();
  @Output() public timerResumed = new EventEmitter();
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

  private startingDay;
  private startedTimer;
  private pausedTimer;
  private startedOffset;

  public timer: ITimer;
  protected readonly status = signal(NEW_TIMER_STATUS, {
    equal: sameTimerStatus,
  });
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

  public isTimerRunning() {
    return this.timer.runTimer;
  }

  public ngOnDestroy(): void {
    this.timer.runTimer = false;
  }

  public hasFinished(): boolean {
    return this.timer.hasFinished;
  }

  public initTimer(): void {
    this.timer = {
      runTimer: false,
      hasStarted: false,
      hasFinished: false,
      seconds: 0,
      milliseconds: 0,
    } as ITimer;

    this.displayingTime = moment(this.displayingTime)
      .startOf('day')
      .add('seconds', this.timer.seconds)
      .add('milliseconds', this.timer.milliseconds)
      .toISOString();
    this.publish();
  }

  public startTimer(_resumed: boolean = false, _event = null) {
    this.__preventEventClickOnIos(_event);
    if (_resumed === false) {
      const startingDate = moment().toDate();
      this.startingDay = moment(startingDate).startOf('day');
      if (this.timer.seconds > 0 || this.timer.milliseconds > 0) {
        // We need to subtract, if the time is already given on start (like repeat or preset)
        this.startedTimer = moment(startingDate)
          .subtract(this.timer.seconds, 'seconds')
          .subtract(this.timer.milliseconds, 'milliseconds');
      } else {
        this.startedTimer = moment(startingDate);
      }

      this.startedOffset = this.startedTimer.diff(this.startingDay);
    } else {
      const restartTimer = moment(moment().toDate());

      this.startedOffset += restartTimer.diff(this.pausedTimer);
    }
    this.timer.hasStarted = true;
    this.timer.runTimer = true;
    if (this.settings?.brew_milliseconds) {
      this.millisecondTick();
    } else {
      this.timerTick();
    }

    if (_resumed === false) {
      this.timerStarted.emit();
    }

    this.changeEvent();
  }

  public pauseTimer(_event = null) {
    this.__preventEventClickOnIos(_event);
    this.pausedTimer = moment(moment().toDate());
    this.timerPaused.emit();
    this.timer.runTimer = false;
    this.timerPaused.emit();
    this.changeEvent();
  }

  public resumeTimer(_event = null) {
    this.__preventEventClickOnIos(_event);
    this.startTimer(true);
    this.timerResumed.emit();
  }

  public millisecondTick(): void {
    setTimeout(() => {
      if (!this.timer.runTimer) {
        return;
      }
      const milliSecondTimer = moment(moment().toDate()).subtract(
        this.startedOffset,
      );

      this.timer.milliseconds = milliSecondTimer.milliseconds();
      const passedSeconds = milliSecondTimer.diff(this.startingDay, 'seconds');
      this.timer.seconds = passedSeconds;

      this.displayingTime = moment(this.displayingTime)
        .startOf('day')
        .add('seconds', this.timer.seconds)
        .add('milliseconds', this.timer.milliseconds)
        .toISOString();
      this.publish();
      this.millisecondTick();
    }, 10);
  }
  public timerTick(): void {
    setTimeout(() => {
      if (!this.timer.runTimer) {
        return;
      }

      const actualDate = moment().toDate();

      const actualTimerTick = moment(actualDate).subtract(this.startedOffset);

      const passedSeconds = actualTimerTick.diff(this.startingDay, 'seconds');
      this.timer.seconds = passedSeconds;

      this.displayingTime = moment(this.displayingTime)
        .startOf('day')
        .add('seconds', this.timer.seconds)
        .add('milliseconds', this.timer.milliseconds)
        .toISOString();

      this.timerTick();
      this.changeEvent();
    }, 10);
  }

  public getSeconds(): number {
    return this.timer.seconds;
  }
  public getMilliseconds(): number {
    return this.timer.milliseconds;
  }

  public reset(_event = null) {
    this.__preventEventClickOnIos(_event);
    this.timerReset.emit();
    this.initTimer();
    this.changeEvent();
  }

  private publish(): void {
    this.status.set(timerStatus(this.timer));
  }

  public changeEvent() {
    this.publish();
    this.timerTicked.emit();
  }
  public setTime(seconds: number, milliseconds: number = 0): void {
    this.timer.seconds = seconds;
    if (milliseconds !== 0) {
      this.timer.milliseconds = milliseconds;
    }
    this.displayingTime = moment(this.displayingTime)
      .startOf('day')
      .add('seconds', this.timer.seconds)
      .add('milliseconds', this.timer.milliseconds)
      .toISOString();
    this.publish();
  }

  public changeDate(_event) {
    const durationPassed = moment.duration(
      moment(_event).diff(moment(_event).startOf('day')),
    );
    this.displayingTime = moment(_event).toISOString();
    this.timer.seconds = durationPassed.asSeconds();
    // Emit event so parent page can do something
    this.changeEvent();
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
        this.timer.seconds = moment
          .duration(
            moment(this.displayingTime).diff(
              moment(this.displayingTime).startOf('day'),
            ),
          )
          .asSeconds();
        this.timer.milliseconds = moment(this.displayingTime)
          .startOf('day')
          .milliseconds();
        // We need to calculate new, else when user starts timer again, the wrong times will be used
        const startingDate = moment().toDate();
        this.pausedTimer = moment(moment().toDate());
        this.startingDay = moment(startingDate).startOf('day');
        if (this.timer.seconds > 0 || this.timer.milliseconds > 0) {
          // We need to subtract, if the time is already given on start (like repeat or preset)
          this.startedTimer = moment(startingDate)
            .subtract(this.timer.seconds, 'seconds')
            .subtract(this.timer.milliseconds, 'milliseconds');
        } else {
          this.startedTimer = moment(startingDate);
        }

        this.startedOffset = this.startedTimer.diff(this.startingDay);

        this.changeEvent();
      }
    } finally {
      this._overLaytimeShown = false;
    }
  }
}
