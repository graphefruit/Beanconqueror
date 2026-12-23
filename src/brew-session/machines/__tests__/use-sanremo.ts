import { SanremoStub } from '../../__tests__/machine-stubs';
import { Preparation } from '../../../classes/preparation/preparation';
import { SanremoYOUDevice } from '../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { ISanremoYOUParams } from '../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { UIAlert } from '../../../services/uiAlert';
import { UILog } from '../../../services/uiLog';
import {
  advance,
  pendingTimers,
  useFakeClock,
} from '../../../test-utils/fake-clock';
import { createMockUILog } from '../../../test-utils/mock-services';
import { MachineFrame, MachineListener } from '../brew-machine';
import { SanremoBrewMachine, SanremoOptions } from '../sanremo';

/** A brew that writes down what it hears of its machine. */
export interface HearingBrew extends MachineListener {
  /** All but the readings, in order. */
  readonly reports: string[];
  readonly frames: MachineFrame[];
}

export function hearingBrew(): HearingBrew {
  const reports: string[] = [];
  const frames: MachineFrame[] = [];
  return {
    reports,
    frames,
    frame: (frame) => frames.push(frame),
    shotStarted: ({ program = 'a shot' }) => reports.push(`${program} started`),
    shotEnded: () => reports.push('ended'),
    unreachable: () => reports.push('unreachable'),
    lost: () => reports.push('lost'),
    notice: (key) => reports.push(key),
  };
}

/** What is different from a brew in the form on a scale. */
type Different = Partial<SanremoOptions> & {
  readonly params?: Partial<ISanremoYOUParams>;
};

/** The barista mode: the shot starts at the machine, and each program has its weight. */
export const BARISTA = { paddleCounts: false, weightPerProgram: true } as const;

function brewMachine(
  driver: SanremoYOUDevice,
  stub: SanremoStub,
  { params, ...options }: Different & Pick<SanremoOptions, 'notice'>,
): SanremoBrewMachine {
  return new SanremoBrewMachine(driver, {
    choice: () => ({
      ...(stub.brewParams as unknown as ISanremoYOUParams),
      ...params,
    }),
    lag: () => 0.9,
    scaleConnected: () => true,
    paddleCounts: true,
    weightPerProgram: false,
    ...options,
  });
}

/**
 * The frame of the specs of a Sanremo YOU: the real driver talks to a machine
 * on a fake network. After each test the brews end and the driver is given
 * back. Then nothing may be sent any more, and no timer be left.
 */
export function useSanremo() {
  let stub: SanremoStub;
  let driver: SanremoYOUDevice;
  let ends: (() => void)[];
  let toldBeside: string[];

  useFakeClock();

  beforeEach(() => {
    ends = [];
    toldBeside = [];
    jasmine.clock().mockDate(new Date(2026, 0, 15, 8, 0, 0));
    spyOn(UILog, 'getInstance').and.returnValue(createMockUILog());
    spyOn(UIAlert, 'getInstance').and.returnValue({
      showConfirmWithYesNoTranslation: () => Promise.resolve('NO'),
    } as unknown as UIAlert);
  });

  afterEach(async () => {
    ends.forEach((end) => end());
    giveBack();
    // YOUmod still has to hear that nobody holds a weight any more.
    await advance(3000);
    const { length } = received();
    await advance(20_000);
    expect(received().length).withContext('sent after the brew').toBe(length);
    // The fake clock fails a test that leaves a timer.
  });

  /** The machine as a brew uses it, once the form has found it at its address. */
  const brewAt = async (
    at: SanremoStub,
    different: Different = {},
  ): Promise<SanremoBrewMachine> => {
    stub = at;
    stub.install();
    driver = new SanremoYOUDevice(undefined, {
      connectedPreparationDevice: stub.connection,
    } as unknown as Preparation);
    await driver.deviceConnected();
    const notice = (key: string) => toldBeside.push(key);
    return brewMachine(driver, stub, { notice, ...different });
  };

  const listen = (
    machine: SanremoBrewMachine,
    brew: MachineListener = hearingBrew(),
    { resumed = false } = {},
  ): (() => void) => {
    const end = machine.listen(brew, resumed);
    ends.push(end);
    return end;
  };
  /** As listen(), and waits for the connection. */
  const listenTo = async (
    ...args: Parameters<typeof listen>
  ): Promise<() => void> => {
    const end = listen(...args);
    await advance(50);
    return end;
  };

  /** What the form does when it is left: nobody uses the connection any more. */
  const giveBack = () => driver.disconnectSocket();
  /** The commands the machine got, in order. */
  const received = () => stub.received.map(({ command }) => command);
  /** What the user was told past the listeners. */
  const beside = () => toldBeside;
  /** How many timers read the machine: the driver has none that beat in a stream. */
  const reading = () =>
    pendingTimers().filter((timer) => timer.includes('/rxjs/')).length;

  return { brewAt, listen, listenTo, giveBack, received, beside, reading };
}
