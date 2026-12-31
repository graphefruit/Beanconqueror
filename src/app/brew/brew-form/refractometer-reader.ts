import { Injectable } from '@angular/core';

/** Has the connected refractometer read the coffee. */
@Injectable()
export class RefractometerReader {
  /** Percent; undefined where it does not answer in time. */
  public read(): Promise<number | undefined> {
    return Promise.resolve(undefined);
  }
}
