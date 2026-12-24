import {
  SCALE_TIMER_COMMAND,
  Weight,
} from '../../classes/devices/bluetoothDevice';
import { ScaleType } from '../../classes/devices/types';
import {
  FakePressure,
  FakeScale,
} from '../../stores/devices/__tests__/fake-devices';

/** What the app tells a scale when a brew is opened or reset. */
export const SET_BACK = ['TARE', 'STOP', 'RESET'];

const nothing = (): Weight => ({
  actual: 0,
  old: 0,
  smoothed: 0,
  oldSmoothed: 0,
  notMutatedWeight: 0,
});

/** The scale itself, which outlives a lost connection; weights in grams. */
export class Plate {
  public readonly commands: string[] = [];
  private readonly on = { vessel: 0, brew: 0, secondCell: 0 };
  private tared = { first: 0, second: 0 };

  public constructor(private readonly tareTakes: number) {}

  public put(change: Partial<typeof this.on>): void {
    Object.assign(this.on, change);
  }

  public tare(): void {
    if (this.tareTakes > 0) {
      setTimeout(() => this.zero(), this.tareTakes);
    } else {
      this.zero();
    }
  }

  /** What it shows; scales tell tenths of a gram. */
  public shown(): { first: number; second: number } {
    const tenths = (grams: number) => Math.round(grams * 10) / 10;
    return {
      first: tenths(this.on.vessel + this.on.brew - this.tared.first),
      second: tenths(this.on.secondCell - this.tared.second),
    };
  }

  private zero(): void {
    this.tared = {
      first: this.on.vessel + this.on.brew,
      second: this.on.secondCell,
    };
  }
}

/**
 * A scale without a radio. A test puts something on it and lets it report;
 * the real base class smooths the reading, keeps the one before and emits it.
 * A tare works as with a real scale: the app counts from 0 at once, the scale
 * from its next reading on, or later when its tare takes a moment.
 */
export class RecordedScale extends FakeScale {
  /** It stays connected, but reports nothing. */
  public silent = false;
  private readonly plate: Plate;
  private readonly type: ScaleType;
  private readonly onlyChanges: boolean;
  /** What it has shown last on this connection. */
  private reported: number | undefined;

  /** With `before`, the same scale on a new connection: it knows nothing of the readings before. */
  public constructor(
    id = 'scale',
    {
      twoCells = false,
      type = ScaleType.DECENT,
      tareTakes = 0,
      onlyChanges = false,
      before,
    }: {
      twoCells?: boolean;
      type?: ScaleType;
      /** Milliseconds in which it still reports what a tare takes off. */
      tareTakes?: number;
      /** It says nothing while it shows the same, as a Futula. */
      onlyChanges?: boolean;
      before?: RecordedScale;
    } = {},
  ) {
    super(id);
    this.plate = before?.plate ?? new Plate(tareTakes);
    this.type = before?.type ?? type;
    this.onlyChanges = before?.onlyChanges ?? onlyChanges;
    this.supportsTwoWeights = before?.supportsTwoWeights ?? twoCells;
    this.weight = nothing();
    this.secondWeight = nothing();
  }

  public connectedAgain(): RecordedScale {
    return new RecordedScale(this.device_id, { before: this });
  }

  /** What the app told the scale, in order. */
  public get commands(): readonly string[] {
    return this.plate.commands;
  }

  public put(what: Parameters<Plate['put']>[0]): void {
    this.plate.put(what);
  }

  /** One reading of what lies on it now. */
  public report(): void {
    if (this.silent) {
      return;
    }
    const { first, second } = this.plate.shown();
    if (this.onlyChanges && first === this.reported) {
      return;
    }
    this.reported = first;
    this.setWeight(first);
    if (this.supportsTwoWeights) {
      this.setSecondWeight(second);
    }
  }

  /** Someone tares it with its own button, which most scales do not tell. */
  public tareByHand(): void {
    this.plate.tare();
  }

  /** A button of the scale; `null` for a scale whose one button starts and stops. */
  public pressButton(command: SCALE_TIMER_COMMAND | null): void {
    this.timerEvent.emit(
      command === null ? null : { command, data: undefined },
    );
  }

  /** As the drivers of the scales: they forget the weight and report 0 g, then the command goes out. */
  public override tare(): Promise<void> {
    this.weight = nothing();
    this.setWeight(0);
    if (this.supportsTwoWeights) {
      this.secondWeight = nothing();
      this.setSecondWeight(0);
    }
    this.plate.commands.push('TARE');
    this.plate.tare();
    return Promise.resolve();
  }

  public override setTimer(command: SCALE_TIMER_COMMAND): Promise<void> {
    this.plate.commands.push(command);
    return Promise.resolve();
  }

  public override getScaleType(): ScaleType {
    return this.type;
  }

  public override getWeight(): number {
    return this.weight.actual;
  }

  public override getSecondWeight(): number {
    return this.secondWeight.actual;
  }

  public override getSmoothedWeight(): number {
    return this.weight.smoothed;
  }

  public override getOldSmoothedWeight(): number {
    return this.weight.oldSmoothed;
  }
}

/** A pressure sensor without a radio; the real base class emits its readings. */
export class RecordedPressure extends FakePressure {
  /** What the app told the sensor, in order. */
  public readonly commands: string[] = [];
  private bar = 0;

  public put(bar: number): void {
    this.bar = bar;
  }

  /** One reading of the pressure now. */
  public report(): void {
    this.setPressure(this.bar, undefined, undefined);
  }

  public override updateZero(): Promise<void> {
    this.commands.push('ZERO');
    return Promise.resolve();
  }

  public override enableValueTransmission(): Promise<void> {
    this.commands.push('ENABLE');
    return Promise.resolve();
  }

  public override disableValueTransmission(): Promise<void> {
    this.commands.push('DISABLE');
    return Promise.resolve();
  }
}
