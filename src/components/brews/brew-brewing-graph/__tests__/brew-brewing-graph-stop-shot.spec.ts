import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

describe('BrewBrewingGraphComponent stop shot', () => {
  let component: any;
  let uiToast: jasmine.SpyObj<any>;
  let device: jasmine.SpyObj<any>;
  let timer: jasmine.SpyObj<any>;

  beforeEach(() => {
    device = jasmine.createSpyObj('Device', ['stopShot']);
    timer = jasmine.createSpyObj('Timer', ['pauseTimer']);
    uiToast = jasmine.createSpyObj('UIToast', ['showInfoToast']);
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        uiToast,
        uiLog: jasmine.createSpyObj('UILog', ['log', 'error']),
        settings: { bluetooth_scale_espresso_stop_on_no_weight_change: true },
        brewComponent: {
          timer,
          brewBrewingPreparationDeviceEl: { preparationDevice: device },
        },
      },
    );
  });
  const flush = () => new Promise((resolve) => setTimeout(resolve));

  it('shows "shot ended" on the Move 2 only after the stop was written', async () => {
    device.stopShot.and.resolveTo();
    component.triggerStopShotOnMove2(36);
    expect(uiToast.showInfoToast).not.toHaveBeenCalled();
    await flush();
    expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.TYPE_MOVE2.SHOT_ENDED',
    );
  });

  it('reports a Move 2 stop that could not be written', async () => {
    device.stopShot.and.rejectWith(undefined);
    component.triggerStopShotOnMove2(36);
    await flush();
    expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.SHOT_STOP_FAILED',
    );
  });
});
