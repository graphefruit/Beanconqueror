import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

describe('BrewBrewingGraphComponent Sanremo start', () => {
  let component: any;
  let uiToast: jasmine.SpyObj<any>;
  let device: jasmine.SpyObj<any>;

  function setup(selectedMode: SanremoYOUMode, slot?: number) {
    device = jasmine.createSpyObj('Device', ['startShot', 'startSlot']);
    uiToast = jasmine.createSpyObj('UIToast', ['showInfoToast']);
    component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        uiToast,
        uiLog: jasmine.createSpyObj('UILog', ['log', 'error']),
        data: { preparationDeviceBrew: { params: { selectedMode, slot } } },
      },
    );
  }
  const flush = () => new Promise((resolve) => setTimeout(resolve));

  it('tells the user when the machine did not start the shot', async () => {
    setup(SanremoYOUMode.PROFILE_P1_CONTROLLING);
    device.startShot.and.rejectWith(new Error('UNREACHABLE'));
    component.startShotOnSanremoYOU(device);
    await flush();
    expect(device.startShot).toHaveBeenCalledOnceWith(
      SanremoYOUMode.PROFILE_P1_CONTROLLING,
    );
    expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.SHOT_START_FAILED',
    );
  });

  it('shows nothing when the shot started', async () => {
    setup(SanremoYOUMode.MANUAL_CONTROLLING);
    device.startShot.and.resolveTo();
    component.startShotOnSanremoYOU(device);
    await flush();
    expect(uiToast.showInfoToast).not.toHaveBeenCalled();
  });

  for (const mode of [
    SanremoYOUMode.LISTENING,
    SanremoYOUMode.LISTENING_AND_CONTROLLING,
  ]) {
    it(`leaves the start to the machine in ${mode}`, () => {
      setup(mode);
      component.startShotOnSanremoYOU(device);
      expect(device.startShot).not.toHaveBeenCalled();
    });
  }

  it('starts the chosen place over the custom firmware', async () => {
    setup(SanremoYOUMode.SLOT_CONTROLLING, 12);
    device.startSlot.and.resolveTo();
    component.startShotOnSanremoYOU(device);
    await flush();
    expect(device.startSlot).toHaveBeenCalledOnceWith(12);
    expect(device.startShot).not.toHaveBeenCalled();
    expect(uiToast.showInfoToast).not.toHaveBeenCalled();
  });

  it('tells the user when the place could not be started', async () => {
    setup(SanremoYOUMode.SLOT_CONTROLLING, 12);
    device.startSlot.and.rejectWith(new Error('NOT_CUSTOM'));
    component.startShotOnSanremoYOU(device);
    await flush();
    expect(uiToast.showInfoToast).toHaveBeenCalledOnceWith(
      'PREPARATION_DEVICE.SHOT_START_FAILED',
    );
  });
});
