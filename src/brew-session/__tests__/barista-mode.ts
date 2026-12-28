import { BrewSessionDriver, BrewSetup, Recording } from './brew-session-driver';
import { SanremoStub } from './machine-stubs';
import { RecordedScale } from './recorded-devices';
import { useBrewSession } from './use-brew-session';
import { YoumodStub } from './youmod-stub';

/** What is different from a page on a machine and a scale, where P1 stops at 36 g and a shot ends once it is dry. */
export interface BaristaSetup extends Pick<BrewSetup, 'settings' | 'pressure'> {
  /** What the app keeps of the machine: the weights and the lags of its programs. */
  readonly stored?: Record<string, unknown>;
  /** The machine has the firmware YOUmod. */
  readonly youmod?: boolean;
  /** `null` where none is connected. */
  readonly scale?: RecordedScale | null;
  /** The machine does not answer when the page opens. */
  readonly machineAway?: boolean;
  /** What goes wrong without a word to the user, where the spec is about that. */
  readonly unseen?: readonly (string | jasmine.AsymmetricMatcher<string>)[];
}

export interface OpenBarista {
  readonly driver: BrewSessionDriver;
  readonly machine: SanremoStub;
  readonly scale: RecordedScale;
  /**
   * A whole shot: someone presses the button of the program at the machine,
   * the coffee runs as recorded, and three seconds later the page is ready
   * for the next one. `endsAt`: when the machine ends it by itself.
   */
  readonly pull: (
    program: 1 | 2 | 3 | 4,
    recording: Recording,
    endsAt?: number,
  ) => Promise<void>;
}

type OpensBarista = (setup?: BaristaSetup) => Promise<OpenBarista>;

/** useBrewSession() for specs of the page of the barista mode; the returned function opens it. */
export function useBaristaMode(): OpensBarista {
  return useBaristaShots().open;
}

/** The same with test(), for cases that need nothing of that page, see useBrewSession(). */
export function useBaristaShots() {
  let driver: BrewSessionDriver;
  const { expectUnseen, openBaristaMode, test } = useBrewSession(
    (own) => (driver = own),
  );

  const open: OpensBarista = async ({
    stored = { stopAtWeightP1: 36 },
    youmod = false,
    scale = new RecordedScale(),
    machineAway = false,
    unseen = [],
    ...setup
  } = {}) => {
    expectUnseen(unseen);
    const machine = new (youmod ? YoumodStub : SanremoStub)({ stored });
    machine.unreachable = machineAway;
    await openBaristaMode({ machine, scale: scale ?? undefined, ...setup });
    const pull: OpenBarista['pull'] = async (
      program,
      recording,
      endsAt = 0,
    ) => {
      machine.pressProgram(program);
      if (endsAt > 0) {
        await driver.play(recording, { to: endsAt });
        machine.endShot();
      }
      await driver.play(recording, { from: endsAt });
      await driver.wait(3000);
    };
    return { driver, machine, scale, pull };
  };
  return { open, test };
}
