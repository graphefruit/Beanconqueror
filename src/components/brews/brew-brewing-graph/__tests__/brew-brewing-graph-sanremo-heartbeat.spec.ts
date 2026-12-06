import { SanremoYOUDevice } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

describe('BrewBrewingGraphComponent Sanremo heartbeat', () => {
  let component: {
    startFetchingDataFromSanremoYOU: () => void;
    stopFetchingDataFromSanremoYOU: () => void;
  };
  let holdWeightStop: jasmine.Spy;
  let connectToSocket: jasmine.Spy;
  let release: jasmine.Spy;
  let scale: object | undefined;
  let shot: { statusPhase: number };
  let params: Record<string, unknown>;

  beforeEach(() => {
    release = jasmine.createSpy('release');
    holdWeightStop = jasmine
      .createSpy('holdWeightStop')
      .and.returnValue(release);
    connectToSocket = jasmine
      .createSpy('connectToSocket')
      .and.returnValue(new Promise(() => undefined));
    scale = {};
    shot = { statusPhase: 0 };
    params = {
      selectedMode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
      stopAtWeight: 36,
    };
    const device = {
      holdWeightStop,
      connectToSocket,
      getActualShotData: () => shot,
      getShotReference: () => ({ kind: 'program', program: 1 }),
    } as unknown as SanremoYOUDevice;
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype) as object,
      {
        baristamode: false,
        brewComponent: {
          brewBrewingPreparationDeviceEl: { preparationDevice: device },
        },
        data: { preparationDeviceBrew: { params } },
        platform: { is: () => true },
        bleManager: { getScale: () => scale },
        uiLog: jasmine.createSpyObj('UILog', ['log', 'error']),
      },
    ) as unknown as typeof component;
  });

  function armed(): boolean {
    return (holdWeightStop.calls.mostRecent().args[0] as () => boolean)();
  }

  it('holds the target before the socket opens, while a scale and a target are there', () => {
    component.startFetchingDataFromSanremoYOU();
    expect(holdWeightStop).toHaveBeenCalledBefore(connectToSocket);
    expect(armed()).toBeTrue();

    scale = undefined;
    expect(armed()).toBeFalse();
    scale = {};
    params.selectedMode = SanremoYOUMode.LISTENING;
    expect(armed()).toBeFalse();
  });

  it('follows the running program in the barista mode', () => {
    Object.assign(component, { baristamode: true });
    Object.assign(params, {
      selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
      stopAtWeightP1: 0,
      stopAtWeightP2: 40,
    });
    component.startFetchingDataFromSanremoYOU();
    expect(armed()).toBeTrue();
    shot.statusPhase = 2;
    expect(armed()).toBeFalse();
  });

  it('lets go when the brew stops watching the machine', () => {
    component.startFetchingDataFromSanremoYOU();
    component.stopFetchingDataFromSanremoYOU();
    expect(release).toHaveBeenCalledTimes(1);
    component.stopFetchingDataFromSanremoYOU();
    expect(release).toHaveBeenCalledTimes(1);
  });
});
