import { EventEmitter, signal } from '@angular/core';

import { PeripheralData } from './ble.types';
import { Logger } from './common/logger';
import { batteryPercent } from './common/util';
import { ScaleType } from './types';

declare var ble: any;

export enum SCALE_TIMER_COMMAND {
  STOP = 'STOP',
  RESET = 'RESET',
  START = 'START',
}

export interface Weight {
  actual: number;
  old: number;
  smoothed: number;
  oldSmoothed: number;
  notMutatedWeight: number;
}

export interface WeightChangeEvent extends Weight {
  stable: boolean;
}

export interface FlowChangeEvent extends WeightChangeEvent {
  date: Date;
}

export interface TimerEvent {
  command: SCALE_TIMER_COMMAND;
  data: any;
}
export type TareEvent = undefined;

const BATTERY_REQUEST_MS = 60_000;

export class BluetoothScale {
  public device_id: string;
  public device_name: string;
  public batteryLevel: number;
  private readonly batterySource = signal<number | undefined>(undefined);
  private batteryRequestedAt = -Infinity;
  /** The charge in percent once the scale reported it; only scales whose value is known to be right report it. */
  public readonly battery = this.batterySource.asReadonly();
  public weightChange: EventEmitter<WeightChangeEvent> = new EventEmitter();
  public flowChange: EventEmitter<FlowChangeEvent> = new EventEmitter();

  public weightSecondChange: EventEmitter<WeightChangeEvent> =
    new EventEmitter();
  public flowSecondChange: EventEmitter<FlowChangeEvent> = new EventEmitter();

  public timerEvent: EventEmitter<TimerEvent | null> = new EventEmitter();
  public tareEvent: EventEmitter<TareEvent> = new EventEmitter();
  /** The scale still counts as connected but sends nothing any more. */
  public readonly connectionLost = new EventEmitter<void>();
  /** Whether this connection brought any reading; only scales that report connectionLost keep it. */
  public hasSentData = false;
  public supportsTaring: boolean;
  public supportsTwoWeights: boolean;
  protected weight: Weight;
  protected secondWeight: Weight;
  protected blueToothParentlogger: Logger;
  private scaleType = undefined;

  private doubleWeight: boolean = false;
  /** The cells whose next weight is the first one, see smoothFromNextWeight(). */
  private readonly beginning = new Set<'weight' | 'secondWeight'>();
  constructor(data: PeripheralData, type: ScaleType) {
    this.device_id = data.id;
    this.supportsTaring = true;
    this.supportsTwoWeights = false;
    try {
      this.device_name = data.name;
    } catch (ex) {}
    this.scaleType = type;
    this.blueToothParentlogger = new Logger();
  }
  public getScaleType(): ScaleType | undefined {
    return this.scaleType;
  }
  public async connect() {}

  public async tare() {}

  public async setLed(_weightOn: boolean, _timerOn: boolean) {}

  public async setTimer(_timer: SCALE_TIMER_COMMAND) {}

  public getWeight(): number {
    return 0;
  }
  public getSecondWeight(): number {
    return 0;
  }

  public setDoubleWeight(_doubleIt: boolean) {
    this.doubleWeight = _doubleIt;
  }

  /** The scale is empty, so what comes next is smoothed from 0 g. Its second cell can hold something all the same. */
  public resetSmoothedValue() {
    this.weight.smoothed = 0;
    this.weight.oldSmoothed = 0;
    if (this.secondWeight?.actual <= 0) {
      this.secondWeight.smoothed = 0;
      this.secondWeight.oldSmoothed = 0;
    }
  }

  /**
   * It has just connected, perhaps in the middle of a brew: what lies on it has
   * not flowed there at once. So the next weight of each cell is smoothed from
   * itself and not from 0 g, and counts as the one before it as well.
   */
  public smoothFromNextWeight(): void {
    this.beginning.add('weight').add('secondWeight');
  }

  private beginWith(cell: 'weight' | 'secondWeight', grams: number): void {
    if (this.beginning.delete(cell)) {
      this[cell].old = grams;
      this[cell].smoothed = grams;
    }
  }

  public getSmoothedWeight(): number {
    return 0;
  }

  public getOldSmoothedWeight(): number {
    return 0;
  }

  protected setBattery(percent: unknown): void {
    const level = batteryPercent(percent);
    if (level !== undefined) {
      this.batteryLevel = level;
      this.batterySource.set(level);
    }
  }

  /**
   * For a scale that tells its battery only when asked: called with each weight, so it asks only
   * while the scale is connected and needs no timer to clean up.
   */
  protected requestBatteryWhenDue(request: () => unknown): void {
    const now = Date.now();
    if (now - this.batteryRequestedAt >= BATTERY_REQUEST_MS) {
      this.batteryRequestedAt = now;
      request();
    }
  }

  /**
   * Disconnect is triggered because the scale was turned off, battery shutdown, or something went broken.
   */
  public disconnectTriggered(): void {}

  protected setWeight(_newWeight: number, _stableWeight: boolean = false) {
    // Allow negative weight
    // Each value effect the current weight bei 10%.
    // (A3 * 03 + b2 * 0.7)
    //  Actual value * 03 + smoothed value * 0.7
    let newWeight = _newWeight;
    this.weight.notMutatedWeight = newWeight;

    this.blueToothParentlogger.log(
      'Bluetooth Scale - New weight recieved ' + newWeight,
    );

    if (this.doubleWeight) {
      newWeight = newWeight * 2;
      this.blueToothParentlogger.log(
        'Bluetooth Scale - Weight doubled' + newWeight,
      );
    }

    this.beginWith('weight', newWeight);
    this.weight.oldSmoothed = this.weight.smoothed;
    this.weight.smoothed = this.calculateSmoothedWeight(
      newWeight,
      this.weight.smoothed,
    );

    // We passed every shake change, seems like everything correct, set the new weight.
    this.weight.actual = newWeight;

    try {
      this.blueToothParentlogger.log(
        'Bluetooth Scale - Are weight subscriptions existing? ' +
          this.weightChange?.observers?.length,
      );
    } catch (ex) {}
    this.weightChange.emit({
      actual: this.weight.actual,
      smoothed: this.weight.smoothed,
      stable: _stableWeight,
      old: this.weight.old,
      oldSmoothed: this.weight.oldSmoothed,
      notMutatedWeight: this.weight.notMutatedWeight,
    });
    this.triggerFlow(_stableWeight);
    this.weight.old = newWeight;
  }

  protected setSecondWeight(
    _newWeight: number,
    _stableWeight: boolean = false,
  ) {
    // Allow negative weight
    // Each value effect the current weight bei 10%.
    // (A3 * 03 + b2 * 0.7)
    //  Actual value * 03 + smoothed value * 0.7

    this.secondWeight.notMutatedWeight = _newWeight;

    this.blueToothParentlogger.log(
      'Bluetooth Scale - New weight recieved ' + _newWeight,
    );

    this.beginWith('secondWeight', _newWeight);
    this.secondWeight.oldSmoothed = this.secondWeight.smoothed;
    this.secondWeight.smoothed = this.calculateSmoothedWeight(
      _newWeight,
      this.secondWeight.smoothed,
    );

    // We passed every shake change, seems like everything correct, set the new weight.
    this.secondWeight.actual = _newWeight;

    try {
      this.blueToothParentlogger.log(
        'Bluetooth Scale - Are weight subscriptions existing? ' +
          this.weightSecondChange?.observers?.length,
      );
    } catch (ex) {}
    this.weightSecondChange.emit({
      actual: this.secondWeight.actual,
      smoothed: this.secondWeight.smoothed,
      stable: _stableWeight,
      old: this.secondWeight.old,
      oldSmoothed: this.secondWeight.oldSmoothed,
      notMutatedWeight: this.secondWeight.notMutatedWeight,
    });
    this.triggerSecondFlow(_stableWeight);
    this.secondWeight.old = _newWeight;
  }
  protected calculateSmoothedWeight(
    _actualWeight: number,
    _smoothedWeight: number,
  ): number {
    return _actualWeight * 0.3 + _smoothedWeight * 0.7;
  }

  protected triggerFlow(_stableWeight: boolean = false) {
    const actualDate = new Date();
    this.blueToothParentlogger.log('Bluetooth Scale - Flow triggered');
    try {
      this.blueToothParentlogger.log(
        'Bluetooth Scale - Are flow subscriptions existing? ' +
          this.flowChange?.observers?.length,
      );
    } catch (ex) {}
    this.flowChange.emit({
      actual: this.weight.actual,
      smoothed: this.weight.smoothed,
      stable: _stableWeight,
      old: this.weight.old,
      oldSmoothed: this.weight.oldSmoothed,
      date: actualDate,
      notMutatedWeight: this.weight.notMutatedWeight,
    });
  }

  protected triggerSecondFlow(_stableWeight: boolean = false) {
    const actualDate = new Date();
    this.blueToothParentlogger.log('Bluetooth Scale - Flow second triggered');
    try {
      this.blueToothParentlogger.log(
        'Bluetooth Scale - Are flow second subscriptions existing? ' +
          this.flowSecondChange?.observers?.length,
      );
    } catch (ex) {}
    this.flowSecondChange.emit({
      actual: this.secondWeight.actual,
      smoothed: this.secondWeight.smoothed,
      stable: _stableWeight,
      old: this.secondWeight.old,
      oldSmoothed: this.secondWeight.oldSmoothed,
      date: actualDate,
      notMutatedWeight: this.secondWeight.notMutatedWeight,
    });
  }
}
