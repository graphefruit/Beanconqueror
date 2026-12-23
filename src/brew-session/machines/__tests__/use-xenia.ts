import { XeniaStub } from '../../__tests__/xenia-stub';
import { XeniaDevice } from '../../../classes/preparationDevice/xenia/xeniaDevice';
import { UILog } from '../../../services/uiLog';
import { pendingTimers, useFakeClock } from '../../../test-utils/fake-clock';
import { XeniaBrewMachine, XeniaChoice } from '../xenia';
import { methodOf, NotedBrew } from './noted-brew';

/** What a test works with. */
interface Xenia {
  stub: XeniaStub;
  /** The part of the brew that uses it. */
  machine: XeniaBrewMachine;
  /** What is chosen in the form now. */
  choice: XeniaChoice | undefined;
  /** Who listens to it, since when, and what ends it. */
  brew: NotedBrew;
  began: number;
  end: () => void;
}

const inMilliseconds =
  (since: number) =>
  ({ at, command }: XeniaStub['received'][number]) => [at - since, command];

/**
 * The frame of the specs of a Xenia: the real driver talks to a machine on a
 * fake network. After each test the brew ends, and no timer may be left.
 */
export function useXenia() {
  const xenia = {} as Xenia;

  useFakeClock();

  beforeEach(() => {
    xenia.end = () => undefined;
    // The driver writes down there what it cannot ask.
    spyOn(UILog, 'getInstance').and.returnValue({
      error: () => undefined,
    } as unknown as UILog);
  });

  afterEach(() => {
    xenia.end();
    expect(pendingTimers()).withContext('left behind').toEqual([]);
  });

  /** Connects to a machine, as the form does before a brew. */
  const connect = async (
    options: ConstructorParameters<typeof XeniaStub>[0] = {},
    Stub = XeniaStub,
  ) => {
    const stub = new Stub(options);
    stub.install();
    const driver = new XeniaDevice(undefined, methodOf(stub));
    driver.mapScriptsAndSaveTemp(await driver.getScripts());
    stub.asked.length = 0;
    xenia.stub = stub;
    xenia.choice = { ...stub.brewParams } as unknown as XeniaChoice;
    xenia.machine = new XeniaBrewMachine(driver, {
      choice: () => xenia.choice,
      nameOfGeneral: (script) => `general ${script}`,
    });
  };
  const listen = (resumed = false) => {
    xenia.brew = new NotedBrew();
    xenia.began = Date.now();
    xenia.end = xenia.machine.listen(xenia.brew, resumed);
  };
  /** As a brew does on a tap. */
  const start = async () => {
    listen();
    await xenia.machine.start();
  };

  return Object.assign(xenia, {
    connect,
    listen,
    start,
    /** What reached the machine, and what it was asked for, each with its milliseconds since the brew began. */
    received: () => xenia.stub.received.map(inMilliseconds(xenia.began)),
    asked: () => xenia.stub.asked.map(inMilliseconds(xenia.began)),
    commands: () => xenia.stub.received.map(({ command }) => command),
    notes: () => xenia.brew.all('note'),
    notices: () => xenia.brew.all('notice'),
  });
}
