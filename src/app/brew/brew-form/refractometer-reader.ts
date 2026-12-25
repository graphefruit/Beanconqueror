import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';

import {
  EMPTY,
  firstValueFrom,
  map,
  merge,
  switchMap,
  timer,
  type Observable,
} from 'rxjs';

import { DeviceState } from '../../../stores/devices/device-state';

/** One that has not answered by then is not going to. */
const PATIENCE_MS = 5000;

/** Hears the connected refractometer, and asks it to read. */
@Injectable()
export class RefractometerReader {
  private readonly destroyRef = inject(DestroyRef);
  private readonly device = inject(DeviceState).refractometerDevice;
  private readonly waits = signal(false);

  /** It was asked and has not answered yet. */
  public readonly isReading = this.waits.asReadonly();

  /** Percent of each coffee that it reads, whether it was asked here or at the device itself. */
  public readonly readings$: Observable<number> = toObservable(
    this.device,
  ).pipe(
    switchMap(
      (device) =>
        device?.resultEvent.pipe(map(() => device.getLastReading().tds)) ??
        EMPTY,
    ),
    takeUntilDestroyed(this.destroyRef),
  );

  /** Whether it answers in time. What it has read comes with all the other readings. */
  public async ask(): Promise<boolean> {
    const device = this.device();
    if (!device) {
      return false;
    }
    this.waits.set(true);
    const answer = firstValueFrom(
      merge(
        this.readings$.pipe(map(() => true)),
        timer(PATIENCE_MS).pipe(map(() => false)),
      ).pipe(takeUntilDestroyed(this.destroyRef)),
      // Nobody waits for it any more once the form is closed.
      { defaultValue: true },
    );
    device.requestRead();
    const hasAnswered = await answer;
    this.waits.set(false);
    return hasAnswered;
  }
}
