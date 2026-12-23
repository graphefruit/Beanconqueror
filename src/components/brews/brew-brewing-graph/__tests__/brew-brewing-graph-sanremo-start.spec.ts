import { SanremoYOUDevice } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

describe('BrewBrewingGraphComponent Sanremo start', () => {
  let component: { startShotOnSanremoYOU: (device: SanremoYOUDevice) => void };
  let showInfoToast: jasmine.Spy;
  let startShot: jasmine.Spy;
  let startSlot: jasmine.Spy;
  let device: SanremoYOUDevice;

  function setup(selectedMode: SanremoYOUMode, slot?: number) {
    startShot = jasmine.createSpy('startShot');
    startSlot = jasmine.createSpy('startSlot');
    device = {
      startShot,
      startSlot,
      getShotReference: () => ({ kind: 'unknown' }),
    } as unknown as SanremoYOUDevice;
    showInfoToast = jasmine.createSpy('showInfoToast');
    const params = { selectedMode, slot };
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype) as object,
      {
        uiToast: { showInfoToast },
        uiLog: jasmine.createSpyObj('UILog', ['log', 'error']),
        data: { preparationDeviceBrew: { params } },
        brewComponent: {
          brewBrewingPreparationDeviceEl: {
            brewMachine: () => ({
              type: PreparationDeviceType.SANREMO_YOU,
              choice: params,
            }),
          },
        },
      },
    ) as unknown as typeof component;
  }
  const flush = () => new Promise((resolve) => setTimeout(resolve));

  it('tells the user when the machine did not start the shot', async () => {
    setup(SanremoYOUMode.PROFILE_P1_CONTROLLING);
    startShot.and.rejectWith(new Error('UNREACHABLE'));
    component.startShotOnSanremoYOU(device);
    await flush();
    expect(startShot).toHaveBeenCalledOnceWith(
      SanremoYOUMode.PROFILE_P1_CONTROLLING,
    );
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.SHOT_START_FAILED',
    );
  });

  it('shows nothing when the shot started', async () => {
    setup(SanremoYOUMode.MANUAL_CONTROLLING);
    startShot.and.resolveTo();
    component.startShotOnSanremoYOU(device);
    await flush();
    expect(showInfoToast).not.toHaveBeenCalled();
  });

  for (const mode of [
    SanremoYOUMode.LISTENING,
    SanremoYOUMode.LISTENING_AND_CONTROLLING,
  ]) {
    it(`leaves the start to the machine in ${mode}`, () => {
      setup(mode);
      component.startShotOnSanremoYOU(device);
      expect(startShot).not.toHaveBeenCalled();
    });
  }

  it('starts the chosen place over the custom firmware', async () => {
    setup(SanremoYOUMode.SLOT_CONTROLLING, 12);
    startSlot.and.resolveTo();
    component.startShotOnSanremoYOU(device);
    await flush();
    expect(startSlot).toHaveBeenCalledOnceWith(12);
    expect(startShot).not.toHaveBeenCalled();
    expect(showInfoToast).not.toHaveBeenCalled();
  });

  it('tells the user when the place could not be started', async () => {
    setup(SanremoYOUMode.SLOT_CONTROLLING, 12);
    startSlot.and.rejectWith(new Error('NOT_CUSTOM'));
    component.startShotOnSanremoYOU(device);
    await flush();
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.SHOT_START_FAILED',
    );
  });
});
