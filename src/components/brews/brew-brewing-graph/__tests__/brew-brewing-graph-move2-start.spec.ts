import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

/** A brew started with the Move 2, reached or switched off meanwhile. */
describe('BrewBrewingGraphComponent start with a Move 2', () => {
  let graph: BrewBrewingGraphComponent;
  let reached: boolean;
  let startShot: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let pressures: number[];

  beforeEach(() => {
    jasmine.clock().install();
    reached = true;
    pressures = [];
    showInfoToast = jasmine.createSpy('showInfoToast');
    startShot = jasmine
      .createSpy('startShot')
      .and.callFake(() =>
        reached ? Promise.resolve() : Promise.reject(new Error('no answer')),
      );
    const settings = {};
    graph = Object.assign(Object.create(BrewBrewingGraphComponent.prototype), {
      settings,
      connectedMachine: () =>
        reached ? PreparationDeviceType.MOVE2 : undefined,
      brewComponent: {
        timer: { isTimerRunning: () => false },
        maximizeFlowGraph: () => Promise.resolve(),
        brewBrewingPreparationDeviceEl: {
          // The driver keeps the machine and the last pressure after a loss.
          preparationDevice: {
            startShot,
            getPressure: () => 8.7,
            getTemperature: () => undefined,
          },
          preparationDeviceConnected: () => true,
          getPreparationDeviceType: () => PreparationDeviceType.MOVE2,
        },
      },
      bleManager: {
        getScale: () => null,
        getPressureDevice: () => null,
        getTemperatureDevice: () => null,
        scaleTarget: () => '',
      },
      data: {
        preparationDeviceBrew: { params: {} },
        getPreparation: () => ({ style_type: PREPARATION_STYLE_TYPE.ESPRESSO }),
      },
      platform: { is: () => true },
      uiLog: { log: () => undefined },
      uiToast: { showInfoToast },
    }) as BrewBrewingGraphComponent;
    spyOn(graph, 'updateChart').and.stub();
    Object.assign(graph, {
      __setPressureFlow: ({ actual }: { actual: number }) =>
        pressures.push(actual),
    });
  });

  afterEach(() => {
    graph.stopFetchingDataFromMove2();
    jasmine.clock().uninstall();
  });

  it('starts the machine and records its pressure', async () => {
    await graph.timerStarted(undefined);
    jasmine.clock().tick(300);

    expect(startShot).toHaveBeenCalledTimes(1);
    expect(pressures).toEqual([8.7, 8.7, 8.7]);
    expect(showInfoToast).not.toHaveBeenCalled();
  });

  it('records no pressure of a machine out of reach, and says that it did not start', async () => {
    reached = false;

    await graph.timerStarted(undefined);
    jasmine.clock().tick(300);
    await Promise.resolve();

    expect(pressures).toEqual([]);
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.SHOT_START_FAILED',
    );
  });
});
