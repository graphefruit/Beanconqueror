import { inject, Service } from '@angular/core';

import { IMill, IMillEvent, MillEventKind } from '../../interfaces/mill/iMill';
import { BrewUsageStore } from '../brews/brew-usage.store';
import { grindScaleOf } from './grind-scale';
import { millEventsOf, startOfDay } from './grind-stats';
import { MillStore } from './mill.store';

/**
 * The writes of the grinder area. Each resolves whether it was saved; when
 * not, the stored grinder is as it was. Asking, toasts and tracking stay
 * with the caller. Deleting goes through `DeleteCommands`, as it takes the
 * brews along.
 */
@Service()
export class MillCommands {
  private readonly mills = inject(MillStore);
  private readonly usage = inject(BrewUsageStore);

  /** The storage gives the new grinder its uuid and time. */
  public async add(mill: IMill): Promise<boolean> {
    return (await this.mills.add(mill)) !== undefined;
  }

  /**
   * Stores what the form changed. The change info stays the stored one and
   * is counted up by the storage. The events stay the stored ones; when the
   * scale of a grinder with brews really changed, "scale changed" with the
   * old scale joins them in the same write, so its older brews are still
   * read in the scale they were made in. A first scale after free text is
   * no change: the old texts that fit it count in it from now on.
   */
  public edit(mill: IMill): Promise<boolean> {
    const fields: Partial<IMill> = JSON.parse(JSON.stringify(mill)) as IMill;
    delete fields.config;
    delete fields.events;
    const uuid = mill.config.uuid;
    const hasBrews = (this.usage.byMill().get(uuid)?.brews ?? 0) > 0;
    return this.mills.update(uuid, (stored) => {
      const before = grindScaleOf(stored);
      Object.assign(stored, fields);
      const changed =
        JSON.stringify(grindScaleOf(stored)) !== JSON.stringify(before);
      if (hasBrews && changed && before.kind !== 'text') {
        appendEvent(stored, {
          id: crypto.randomUUID(),
          kind: 'scale',
          at: Math.floor(Date.now() / 1000),
          old_scale: before,
        });
      }
    });
  }

  public archive(uuid: string): Promise<boolean> {
    return this.setFinished(uuid, true);
  }

  public unarchive(uuid: string): Promise<boolean> {
    return this.setFinished(uuid, false);
  }

  /**
   * Enters a zero point or new burrs by hand. It counts from 00:00 local time
   * of `day` ("2026-10-12"); nothing is stored for a day that does not exist.
   */
  public addEvent(
    uuid: string,
    event: {
      kind: Exclude<MillEventKind, 'scale'>;
      day: string;
      note?: string;
    },
  ): Promise<boolean> {
    const at = startOfDay(event.day);
    const events = this.stored(uuid)?.events;
    if (
      at === undefined ||
      (events !== undefined && events !== null && !Array.isArray(events))
    ) {
      return Promise.resolve(false);
    }
    const note = event.note?.trim();
    return this.mills.update(uuid, (mill) => {
      appendEvent(mill, {
        id: crypto.randomUUID(),
        kind: event.kind,
        at,
        ...(note ? { note } : {}),
      });
    });
  }

  /** Takes an event back, for "Undo"; false when the grinder lacks it. */
  public removeEvent(uuid: string, id: string): Promise<boolean> {
    const mill = this.stored(uuid);
    if (!mill || !millEventsOf(mill).some((event) => event.id === id)) {
      return Promise.resolve(false);
    }
    return this.mills.update(uuid, (stored) => {
      stored.events = stored.events.filter(
        (event: Partial<IMillEvent> | null) => event?.id !== id,
      );
    });
  }

  private stored(uuid: string) {
    return this.mills.entries().find((entry) => entry.config.uuid === uuid);
  }

  private setFinished(uuid: string, finished: boolean): Promise<boolean> {
    return this.mills.update(uuid, (mill) => {
      mill.finished = finished;
    });
  }
}

/**
 * Adds `event` to the events of `mill`. Entries it does not know (a newer
 * app) stay. A list that is no list is left as it is rather than replaced.
 */
function appendEvent(mill: IMill, event: IMillEvent): void {
  if (mill.events === undefined || mill.events === null) {
    mill.events = [event];
  } else if (Array.isArray(mill.events)) {
    mill.events.push(event);
  }
}
