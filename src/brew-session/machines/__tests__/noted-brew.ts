import type { MachineStub } from '../../__tests__/machine-stubs';
import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import type { Preparation } from '../../../classes/preparation/preparation';
import type {
  MachineFrame,
  MachineListener,
  ReportedShot,
} from '../brew-machine';

/** The method that is connected to the machine, as far as a driver reads it. */
export function methodOf(machine: MachineStub): Preparation {
  return {
    connectedPreparationDevice: machine.connection,
  } as unknown as Preparation;
}

/** Fails for a key that has no text in one of the languages the app is written in. */
function requireText(key: string): void {
  for (const texts of [en, de]) {
    const text = key
      .split('.')
      .reduce<unknown>(
        (part, name) => (part as Record<string, unknown>)?.[name],
        texts,
      );
    if (typeof text !== 'string') {
      throw new Error(`There is no text for "${key}"`);
    }
  }
}

/** What a machine told: [ms since the brew began to listen, the kind, its values]. */
export type Told = readonly unknown[];

/** A brew that only notes down what its machine tells it. */
export class NotedBrew implements MachineListener {
  public readonly told: Told[] = [];
  private readonly began = Date.now();

  public frame(frame: MachineFrame): void {
    this.add('frame', frame);
  }

  public shotStarted(shot: ReportedShot, key: string): void {
    requireText(key);
    this.add('shotStarted', shot, key);
  }

  public shotEnded(): void {
    this.add('shotEnded');
  }

  public unreachable(): void {
    this.add('unreachable');
  }

  public reachable(): void {
    this.add('reachable');
  }

  public lost(): void {
    this.add('lost');
  }

  public notice(key: string): void {
    requireText(key);
    this.add('notice', key);
  }

  public awaitsShot(key?: string): void {
    if (key !== undefined) {
      requireText(key);
    }
    this.add('awaitsShot', key);
  }

  /** Ready at once, as on a scale that shows 0 g. */
  public startsLate(): Promise<boolean> {
    this.add('startsLate');
    return Promise.resolve(true);
  }

  /** As in the brew the line changes once the order has failed. */
  public note(line: string, taken: Promise<unknown>): void {
    const at = this.told.length;
    this.add('note', line);
    taken.catch(() => {
      const [ms, what] = this.told[at];
      this.told[at] = [ms, what, `${line} - failed`];
    });
  }

  public frames(): MachineFrame[] {
    return this.all('frame');
  }

  /** The first value of all it was told of one kind. */
  public all(kind: keyof MachineListener): unknown[] {
    return this.told.filter(([, what]) => what === kind).map((told) => told[2]);
  }

  /** Everything but the readings. */
  public news(): Told[] {
    return this.told.filter(([, what]) => what !== 'frame');
  }

  /** The same in words, without the times: "P1 started", "ended", or the key of a notice. */
  public heard(): string[] {
    return this.news().map(([, what, value]) => {
      switch (what) {
        case 'shotStarted':
          return `${(value as ReportedShot).program ?? 'a shot'} started`;
        case 'shotEnded':
          return 'ended';
        default:
          return (value ?? what) as string;
      }
    });
  }

  /** Of interest is only what comes now. */
  public forget(): void {
    this.told.length = 0;
  }

  private add(what: keyof MachineListener, ...values: unknown[]): void {
    this.told.push([Date.now() - this.began, what, ...values]);
  }
}
