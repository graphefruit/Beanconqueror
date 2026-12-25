import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  EventEmitter,
  inject,
  input,
  Input,
  OnDestroy,
  OnInit,
  output,
  Output,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { IonInput, IonItem, ModalController, Platform } from '@ionic/angular';

import { Device } from '@capacitor/device';
import moment from 'moment';

import type { BrewProgress } from '../../brew-session/brew-progress';
import type { StopCause } from '../../brew-session/rules/machine-stop-rules';
import type { StartCause } from '../../brew-session/rules/start-rules';
import {
  clockTimeOf,
  timerDisplayFormat,
  timerDisplayTime,
} from '../../brew-session/rules/timer-status';
import type { SessionClock } from '../../brew-session/session-clock';
import { BluetoothScale } from '../../classes/devices';
import { Settings } from '../../classes/settings/settings';
import { PickerFieldDirective } from '../../directive/picker-field.directive';
import { DatetimePopoverComponent } from '../../popover/datetime-popover/datetime-popover.component';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UISettingsStorage } from '../../services/uiSettingsStorage';

/** What the timer has of the brew session. */
export interface TimedSession {
  /** Counts the time of the brew, which is shown and set here. */
  readonly clock: SessionClock;
  /** All that starting, stopping or setting the clock brings with it is one pass. */
  readonly progress: Pick<BrewProgress, 'pass'>;
}

@Component({
  selector: 'brew-timer',
  templateUrl: './brew-timer.component.html',
  styleUrls: ['./brew-timer.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonItem, IonInput, PickerFieldDirective],
})
export class BrewTimerComponent implements OnInit, OnDestroy {
  private readonly modalCtrl = inject(ModalController);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly platform = inject(Platform);
  private readonly bleManager = inject(CoffeeBluetoothDevicesService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly label = input<string>();
  /** Runs the brew. Whoever has opened it ends it. */
  public readonly session = input.required<TimedSession>();
  private readonly clock = computed(() => this.session().clock);
  /**
   * The time a new timer starts with, e.g. the stored time of a field that
   * is rendered again. It is only read when the timer is created, which sets
   * its clock back; after that the clock has the time.
   */
  public readonly initialSeconds = input<number>();
  public readonly initialMilliseconds = input<number>();

  @Output() public timerReset = new EventEmitter();
  @Output() public bloomTimer = new EventEmitter();
  @Output() public dripTimer = new EventEmitter();
  @Output() public tareScale = new EventEmitter();
  @Output() public listeningToScaleChange = new EventEmitter();
  @Output() public ignoreWeight = new EventEmitter();
  @Output() public unignoreWeight = new EventEmitter();

  // Each names its cause, and a start or a stop without one does not compile: whether a
  // machine is told something hangs on it. The form starts the timer itself.
  public readonly timerStartPressed = output<StartCause>();
  public readonly timerResumedPressed = output<StartCause>();
  public readonly timerPaused = output<StopCause>();
  /** Someone entered the time in its dialog. */
  public readonly timeEntered = output<void>();
  /** The clock was started, stopped, reset or set. Its ticks it tells by itself. */
  public readonly clockChanged = output<void>();

  public displayingTime: string = moment().startOf('day').toISOString();

  private _dripTimerVisible: boolean;

  @ViewChild('timerElement', { read: IonInput })
  public timerElement: IonInput;

  get dripTimerVisible(): boolean {
    return this._dripTimerVisible;
  }

  @Input() set dripTimerVisible(value: boolean) {
    this._dripTimerVisible = value;

    this.showDripTimer = this._dripTimerVisible;
  }

  private _bloomTimerVisible: boolean;

  get bloomTimerVisible(): boolean {
    return this._bloomTimerVisible;
  }

  // The brew flow and the maximized controls read these as fields.
  private readonly bloomShown = signal(true);
  public get showBloomTimer(): boolean {
    return this.bloomShown();
  }
  public set showBloomTimer(value: boolean) {
    this.bloomShown.set(value);
  }
  private readonly dripShown = signal(true);
  public get showDripTimer(): boolean {
    return this.dripShown();
  }
  public set showDripTimer(value: boolean) {
    this.dripShown.set(value);
  }
  private readonly listeningShown = signal(true);
  public get showListeningButton(): boolean {
    return this.listeningShown();
  }
  public set showListeningButton(value: boolean) {
    this.listeningShown.set(value);
  }

  @Input() set bloomTimerVisible(value: boolean) {
    this._bloomTimerVisible = value;
    this.showBloomTimer = this._bloomTimerVisible;
  }
  private _listeningButtonVisible: boolean;
  set listeningButtonVisible(value: boolean) {
    this._listeningButtonVisible = value;
    this.showListeningButton = this._listeningButtonVisible;
  }

  public get listeningButtonVisible(): boolean {
    return this._listeningButtonVisible;
  }

  private readonly unignoreWeightActive = signal(false);
  public get unignoreWeightButtonActive(): boolean {
    return this.unignoreWeightActive();
  }

  public readonly status = computed(() => this.clock().status());
  /** What the graph asks of the timer. */
  public get timer(): {
    readonly runTimer: boolean;
    readonly hasStarted: boolean;
  } {
    const { running, started } = this.status();
    return { runTimer: running, hasStarted: started };
  }
  public settings: Settings;
  private isIos16 = false;

  constructor() {
    this.settings = this.uiSettingsStorage.getSettings();
    Device.getInfo().then((deviceInfo) => {
      this.isIos16 =
        this.platform.is('ios') && deviceInfo.osVersion.indexOf('16.') >= 0;
    });

    this.bleManager
      .attachOnEvent()
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.setUIParams());
    this.setUIParams();
  }

  private setUIParams() {
    this.listeningButtonVisible =
      this.smartScaleConnected() &&
      this.settings.bluetooth_scale_listening_threshold_active;
  }

  public smartScaleConnected() {
    if (!this.platform.is('capacitor')) {
      return true;
    }

    const scale: BluetoothScale = this.bleManager.getScale();
    return !!scale;
  }

  public ngOnInit(): void {
    this.clock()
      .ticks$.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.takeClockTime();
        this.updateBrewTimerText();
      });
    this.initTimer();
    // The input is not rendered yet; initTimer writes the time into it.
    this.holdTime(this.initialSeconds() ?? 0, this.initialMilliseconds() ?? 0);
  }

  public isTimerRunning() {
    return this.status().running;
  }

  public ngOnDestroy(): void {
    clearTimeout(this.fieldWrite);
  }

  private fieldWrite: ReturnType<typeof setTimeout> | undefined;
  public initTimer(_resetButtons: boolean = true): void {
    this.clock().reset();

    /**
     * If Resetbuttons is false, we likely had the "listening" feature for the scale, so this button was presesd, but we don'T want to reset the buttons in the end
     */
    if (_resetButtons === true) {
      this.showBloomTimer = this.bloomTimerVisible;
      this.showDripTimer = this.dripTimerVisible;
      this.showListeningButton = this.listeningButtonVisible;
      if (this.unignoreWeightActive()) {
        this.unignoreScaleWeight();
      }
    }

    this.takeClockTime();
    clearTimeout(this.fieldWrite);
    // A machine that is still read resets the time after the form is gone.
    if (!this.destroyRef.destroyed) {
      this.fieldWrite = setTimeout(() => {
        this.updateBrewTimerText();
      }, 500);
    }
  }

  private __preventEventClickOnIos(_event) {
    try {
      //Just do this on iOS 16.X...
      if (_event && this.isIos16) {
        _event.cancelBubble = true;
        _event.preventDefault();
        _event.stopImmediatePropagation();
        _event.stopPropagation();
        _event.target.blur();
      }
    } catch (ex) {}
  }

  public __startTimer(_event, _cause: StartCause = 'button') {
    this.__preventEventClickOnIos(_event);
    this.timerStartPressed.emit(_cause);
  }
  public startTimer(_resumed: boolean = false): void {
    this.inPass(() => {
      if (_resumed) {
        this.clock().resume();
      } else {
        this.clock().start();
      }
      this.changeEvent();
    });
  }

  public __tareScale(_event = null): void {
    this.__preventEventClickOnIos(_event);
    this.tareScale.emit();
  }

  /**
   * Stops the timer and tells the form why. One that stands is not stopped
   * again: a machine goes on reporting its end, also after a tap on "Done",
   * and each report would count as another end of the brew.
   */
  public pauseTimer(_cause: StopCause, _event = null): void {
    this.__preventEventClickOnIos(_event);
    if (!this.isTimerRunning()) {
      return;
    }
    this.inPass(() => {
      this.clock().pause();
      this.timerPaused.emit(_cause);
      this.changeEvent();
    });
  }

  public ignoreScaleWeight(_event = null) {
    this.__preventEventClickOnIos(_event);
    this.unignoreWeightActive.set(true);
    this.ignoreWeight.emit();
  }
  public unignoreScaleWeight(_event = null) {
    this.__preventEventClickOnIos(_event);
    this.unignoreWeightActive.set(false);
    this.unignoreWeight.emit();
  }

  public startListening(_event = null) {
    this.__preventEventClickOnIos(_event);
    this.showListeningButton = false;
    this.listeningToScaleChange.emit();
  }
  public bloomTime(_event = null): void {
    this.__preventEventClickOnIos(_event);
    this.showBloomTimer = false;
    this.bloomTimer.emit(this.getSeconds());
  }

  public dripTime(_event = null): void {
    this.__preventEventClickOnIos(_event);
    this.showDripTimer = false;
    this.dripTimer.emit(this.getSeconds());
  }

  public __resumeTimer(_event = null) {
    this.__preventEventClickOnIos(_event);
    this.timerResumedPressed.emit('button');
  }

  public resumeTimer(): void {
    this.startTimer(true);
  }

  public getSeconds(): number {
    return this.clock().now().seconds;
  }
  public getMilliseconds(): number {
    return this.clock().now().milliseconds;
  }
  /** When it was first started since its last reset. */
  public beganAt(): number | undefined {
    return this.clock().beganAt();
  }

  public reset(_resetButtons: boolean = true, _event = null) {
    this.__preventEventClickOnIos(_event);
    this.inPass(() => {
      this.timerReset.emit();
      this.resetWithoutEmit(_resetButtons);
    });
  }

  public resetWithoutEmit(_resetButtons: boolean = true) {
    this.inPass(() => {
      this.initTimer(_resetButtons);
      this.changeEvent();
    });
  }

  private inPass(work: () => void): void {
    this.session().progress.pass(work);
  }

  public changeEvent() {
    this.clockChanged.emit();
  }
  public setTime(seconds: number, milliseconds: number = 0): void {
    this.holdTime(seconds, milliseconds);
    this.updateBrewTimerText();
  }

  private holdTime(seconds: number, milliseconds: number): void {
    this.clock().show({
      seconds,
      milliseconds: milliseconds !== 0 ? milliseconds : this.getMilliseconds(),
    });
    this.takeClockTime();
  }

  private takeClockTime(): void {
    this.displayingTime = timerDisplayTime(
      this.displayingTime,
      this.clock().now(),
    );
  }

  private brewTimerElementRef = undefined;
  public async updateBrewTimerText() {
    if (this.brewTimerElementRef === undefined) {
      this.brewTimerElementRef = await this.timerElement.getInputElement();
    }

    const _date = moment(this.displayingTime);
    const displayFormat = timerDisplayFormat(
      this.status().hours,
      this.settings,
    );

    if (_date.isValid()) {
      window.requestAnimationFrame(() => {
        this.brewTimerElementRef.value = _date.format(displayFormat);
      });
    }
  }

  /**Somehow on devices an double/tripple click is triggered, and we can't fix this somehow, so we check if the popover is already shown and else ignore the triple tap**/
  private _overLaytimeShown: boolean = false;
  public async showTimeOverlay(_event) {
    if (this._overLaytimeShown === true) {
      return;
    }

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
        this.inPass(() => {
          this.clock().set(clockTimeOf(this.displayingTime));
          this.updateBrewTimerText();
          this.timeEntered.emit();
          this.changeEvent();
        });
      }
    } finally {
      this._overLaytimeShown = false;
    }
  }
}
