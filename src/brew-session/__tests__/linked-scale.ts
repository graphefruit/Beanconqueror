import { signal } from '@angular/core';

import { BluetoothScale } from '../../classes/devices/bluetoothDevice';
import { ScaleLink, ScaleListener } from '../scale-link';
import { RecordedScale } from './recorded-devices';

/** Milliseconds the scale of a test gets for a command, and those of the one called "other". */
export const DELAY = 50;
export const OTHER_DELAY = 300;

/** A scale that says any weight a test gives it, also hundredths of a gram. */
export class SayingScale extends RecordedScale {
  public weigh(...weights: number[]): void {
    weights.forEach((grams) => this.setWeight(grams));
  }
}

/** A link with as much of the app around it as it asks for. */
export function linkScale(first: BluetoothScale | null) {
  const connected = signal(first);
  const app = { awaited: '', twoScales: false, isSource: true };
  /** What the listeners of listen() heard, in turn. */
  const heard: string[] = [];
  const link = new ScaleLink({
    scale: connected.asReadonly(),
    awaitedScale: () => app.awaited,
    twoScales: () => app.twoScales,
    commandDelay: (id) => (id === 'other' ? OTHER_DELAY : DELAY),
    isSource: () => app.isSource,
  });
  return {
    link,
    app,
    heard,
    /** Connects a scale, or loses it with `null`, and tells the link; returns whether that one is read. */
    connect: (next: BluetoothScale | null) => {
      connected.set(next);
      link.followScale();
      return link.readsConnected();
    },
    /** The scale goes, and nobody has told the link yet. */
    goUnnoticed: () => connected.set(null),
    /** Notes each weight with the name of who heard it. */
    listen: (name: string, more: ScaleListener = {}) =>
      link.read({
        weight: ({ actual }) => heard.push(`${name} ${actual}`),
        ...more,
      }),
  };
}

/** How many listen to each event of the scale. */
export function listenersOf(scale: BluetoothScale) {
  return {
    weight: scale.flowChange.observers.length,
    secondWeight: scale.flowSecondChange.observers.length,
    button: scale.timerEvent.observers.length,
    tared: scale.tareEvent.observers.length,
  };
}
export const NOBODY = { weight: 0, secondWeight: 0, button: 0, tared: 0 };

/** Holds the answer of what is awaited, once there is one. */
export function answerOf(awaited: Promise<boolean>): { given?: boolean } {
  const answer: { given?: boolean } = {};
  void awaited.then((given) => (answer.given = given));
  return answer;
}
