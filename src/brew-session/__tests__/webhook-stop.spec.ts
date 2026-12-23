import { Settings } from '../../classes/settings/settings';
import { ChartAnnotation } from '../../components/brews/graph/brew-chart-port';
import { UplotRenderer } from '../../components/brews/graph/uplot-renderer';
import { SanremoYOUMode } from '../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BrewBarAction } from '../../interfaces/brew/brew-bar';
import { BrewSessionDriver, brewSessionDriver } from './brew-session-driver';
import { MachineStub, MeticulousStub, SanremoStub } from './machine-stubs';
import { Move2Stub } from './move2-stub';
import { RecordedScale } from './recorded-devices';
import { importedMachineStub } from './silent-machine-stubs';
import { XeniaStub } from './xenia-stub';

const PLUG = 'http://plug.test/off';

/** A webhook, e.g. of a smart plug, stops what neither the app nor the machine ends. */
describe('The webhook at the weight of a brew', () => {
  let driver: BrewSessionDriver;

  beforeEach(() => (driver = brewSessionDriver()));

  afterEach(async () => {
    expect(await driver.close())
      .withContext('gone wrong unseen, or still going on')
      .toEqual([]);
  });

  const machines: readonly [
    name: string,
    machine: () => MachineStub | undefined,
    start: BrewBarAction,
    calls: number,
    /** Milliseconds after which the app gives up to look for it. */
    givenUpAfter?: number,
  ][] = [
    ['no machine', () => undefined, 'start', 1],
    ['a GaggiMate', () => importedMachineStub('GAGGIMATE'), 'timer', 1],
    ['a Gaggiuino', () => importedMachineStub('GAGGIUINO'), 'timer', 1],
    ['a Xenia', () => new XeniaStub({ start: 1 }), 'start', 0],
    ['a Move 2', () => new Move2Stub(), 'start', 0],
    [
      'a Move 2 out of reach',
      () => {
        const machine = new Move2Stub();
        machine.goAway();
        return machine;
      },
      'start',
      0,
      15_000,
    ],
    [
      'a Sanremo YOU',
      () => new SanremoStub({ mode: SanremoYOUMode.PROFILE_P1_CONTROLLING }),
      'start',
      0,
    ],
    [
      'a Meticulous',
      () =>
        new MeticulousStub({
          profiles: { evening: 'Evening' },
          chosen: 'evening',
        }),
      'start',
      0,
    ],
  ];

  for (const [name, make, start, calls, givenUpAfter = 0] of machines) {
    it(`is ${calls ? 'called once' : 'not called'} with ${name}`, async () => {
      const scale = new RecordedScale();
      await driver.open({
        mode: 'form',
        style: PREPARATION_STYLE_TYPE.ESPRESSO,
        machine: make(),
        unanswered: givenUpAfter > 0,
        scale,
        settings: {
          brew_by_weight_webhook: Object.assign(
            new Settings().brew_by_weight_webhook,
            { active: true, url: PLUG, defaultTargetWeight: 36 },
          ),
        },
      });
      await driver.wait(givenUpAfter);
      // A machine may have the network already.
      if (!jasmine.isSpy((window as { fetch: jasmine.Func }).fetch)) {
        spyOn(window, 'fetch').and.callFake(() =>
          Promise.resolve(new Response('', { status: 200 })),
        );
      }

      await driver.press(start);
      await driver.wait(1000);
      scale.put({ brew: 9 });
      await driver.wait(1000);
      for (const brew of [18, 27, 36, 38]) {
        scale.put({ brew });
        await driver.wait(500);
      }

      expect(
        (window.fetch as jasmine.Spy).calls
          .allArgs()
          .filter(([url]) => url === PLUG).length,
      ).toBe(calls);
      // The graph has a line at the weight it is called at.
      const [marks] = (
        UplotRenderer.prototype.setAnnotations as jasmine.Spy
      ).calls.mostRecent().args as [readonly ChartAnnotation[]];
      expect(
        marks.filter(({ id }) => id === 'target').map(({ y }) => y),
      ).toEqual(calls ? [36] : []);
    });
  }
});
