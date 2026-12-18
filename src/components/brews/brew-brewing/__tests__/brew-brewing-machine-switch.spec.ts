import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import {
  brewFormChanged,
  brewFormState,
} from '../../../../stores/brews/brew-form-rules';
import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent machine data when the method changes', () => {
  const methodWith = (type: PreparationDeviceType): Preparation => {
    const preparation = new Preparation();
    preparation.connectedPreparationDevice.type = type;
    return preparation;
  };
  const sanremo = methodWith(PreparationDeviceType.SANREMO_YOU);
  const aeropress = methodWith(PreparationDeviceType.NONE);
  let chosen: Preparation;
  let component: BrewBrewingComponent;

  beforeEach(() => {
    const data = new Brew();
    data.preparationDeviceBrew = {
      type: PreparationDeviceType.SANREMO_YOU,
      params: { selectedMode: 'LISTENING', stopAtWeight: 36 },
    };
    chosen = sanremo;
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data,
      isEdit: false,
      settings: { manage_parameters: {} },
    }) as BrewBrewingComponent;
    spyOn(component, 'setChoosenPreparation');
    spyOn(component, 'resetPreparationTools');
    spyOn(component, 'getPreparation').and.callFake(() => chosen);
  });

  it('saves no Sanremo data with a method without a machine', () => {
    chosen = aeropress;
    component.preparationChosen();

    expect(component.data.preparationDeviceBrew.type).toBe(
      PreparationDeviceType.NONE,
    );
    expect(component.data.preparationDeviceBrew.params).toBeUndefined();
  });

  it('brings the data of the machine back when its method is chosen again', () => {
    const own = component.data.preparationDeviceBrew;
    component.isEdit = true;

    chosen = aeropress;
    component.preparationChosen();
    chosen = sanremo;
    component.preparationChosen();

    expect(component.data.preparationDeviceBrew).toBe(own);
    expect(component.data.preparationDeviceBrew.params.stopAtWeight).toBe(36);
  });

  it('keeps the data while the method has the same machine', () => {
    const own = component.data.preparationDeviceBrew;

    component.preparationChosen();

    expect(component.data.preparationDeviceBrew).toBe(own);
  });
});

describe('BrewBrewingComponent leaving a method and coming back', () => {
  it('holds no input once the method of the start is chosen again', () => {
    const data = new Brew();
    const v60 = new Preparation();
    const sanremo = new Preparation();
    sanremo.connectedPreparationDevice.type = PreparationDeviceType.SANREMO_YOU;
    let chosen = v60;
    const component = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      { data, isEdit: false, settings: { manage_parameters: {} } },
    ) as BrewBrewingComponent;
    spyOn(component, 'setChoosenPreparation');
    spyOn(component, 'resetPreparationTools');
    spyOn(component, 'getPreparation').and.callFake(() => chosen);
    const start = brewFormState(data);

    chosen = sanremo;
    component.preparationChosen();
    // What the machine part of the form sets up for the Sanremo YOU.
    data.preparationDeviceBrew.type = PreparationDeviceType.SANREMO_YOU;
    data.preparationDeviceBrew.params = { stopAtWeight: 36 };
    chosen = v60;
    component.preparationChosen();

    expect(
      brewFormChanged(start, brewFormState(data), {
        timerRunning: false,
        enteredWhileLoading: false,
      }),
    ).toBeFalse();
  });
});
