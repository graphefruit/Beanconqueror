import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnDestroy,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { IonInput, IonItem, ModalController, Platform } from '@ionic/angular';

import moment from 'moment';

import type { BrewEvent } from '../../brew-session/brew-session';
import type { FormerFormSession } from '../../brew-session/former-form';
import {
  clockTimeOf,
  timerDisplayFormat,
  timerDisplayTime,
} from '../../brew-session/rules/timer-status';
import { BluetoothScale } from '../../classes/devices';
import { Settings } from '../../classes/settings/settings';
import { PickerFieldDirective } from '../../directive/picker-field.directive';
import { DatetimePopoverComponent } from '../../popover/datetime-popover/datetime-popover.component';
import { CoffeeBluetoothDevicesService } from '../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UISettingsStorage } from '../../services/uiSettingsStorage';

/** What the timer has of the brew session: the clock whose time it shows, and that somebody enters here. */
export type TimedSession = Pick<
  FormerFormSession,
  'clock' | 'enterTime' | 'events$'
>;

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
   * The time that stands there before the brew, e.g. the stored one of an edited brew. It is
   * only read when the timer is created; from its start on the clock has the time.
   */
  public readonly initialSeconds = input<number>();
  public readonly initialMilliseconds = input<number>();

  public displayingTime: string = moment().startOf('day').toISOString();

  @ViewChild('timerElement', { read: IonInput })
  public timerElement: IonInput;

  private readonly listeningShown = signal(true);
  public get showListeningButton(): boolean {
    return this.listeningShown();
  }
  public set showListeningButton(value: boolean) {
    this.listeningShown.set(value);
  }

  private _listeningButtonVisible: boolean;
  set listeningButtonVisible(value: boolean) {
    this._listeningButtonVisible = value;
    this.showListeningButton = this._listeningButtonVisible;
  }

  public get listeningButtonVisible(): boolean {
    return this._listeningButtonVisible;
  }

  public readonly status = computed(() => this.clock().status());
  public settings: Settings;

  constructor() {
    this.settings = this.uiSettingsStorage.getSettings();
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
      .subscribe(() => this.showClockTime());
    this.session()
      .events$.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.hear(event));
    // The input is not rendered yet; this writes the time into it.
    this.showAnew();
    // A field that is rendered again in a brew shows its time; only before one the clock has none.
    if (this.clock().beganAt() === undefined) {
      this.clock().reset();
      this.holdTime(
        this.initialSeconds() ?? 0,
        this.initialMilliseconds() ?? 0,
      );
    }
  }

  public isTimerRunning() {
    return this.status().running;
  }

  public ngOnDestroy(): void {
    clearTimeout(this.fieldWrite);
  }

  private hear(event: BrewEvent): void {
    if (event.kind === 'reset') {
      this.showAnew();
    }
    if (event.kind === 'waiting' && event.for === 'scale') {
      // It has begun with a reset, which offers the wait again.
      this.showListeningButton = false;
    }
  }

  private fieldWrite: ReturnType<typeof setTimeout> | undefined;
  /** For another brew: it is back at 0, and offers the wait for the scale again. */
  private showAnew(): void {
    this.showListeningButton = this.listeningButtonVisible;
    this.takeClockTime();
    clearTimeout(this.fieldWrite);
    // A machine that is still read resets the time after the form is gone.
    if (!this.destroyRef.destroyed) {
      this.fieldWrite = setTimeout(() => {
        this.updateBrewTimerText();
      }, 500);
    }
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

  /** With each tick. To call where the session has set the clock, which no tick says. */
  public showClockTime(): void {
    this.takeClockTime();
    void this.updateBrewTimerText();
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
        this.session().enterTime(clockTimeOf(this.displayingTime));
        this.showClockTime();
      }
    } finally {
      this._overLaytimeShown = false;
    }
  }
}
