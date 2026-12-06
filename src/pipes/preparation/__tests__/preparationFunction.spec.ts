import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { PREPARATION_FUNCTION_PIPE_ENUM } from '../../../enums/preparations/preparationFunctionPipe';
import { PreparationFunction } from '../preparationFunction';

describe('PreparationFunction pipe', () => {
  const pipe = new PreparationFunction();

  function connectedTo(type: PreparationDeviceType): Preparation {
    const preparation = new Preparation();
    preparation.connectedPreparationDevice.type = type;
    return preparation;
  }

  it('tells a preparation connected to a Sanremo YOU', () => {
    const ask = PREPARATION_FUNCTION_PIPE_ENUM.IS_SANREMO_CONNECTION;

    expect(
      pipe.transform(connectedTo(PreparationDeviceType.SANREMO_YOU), ask),
    ).toBeTrue();
    expect(
      pipe.transform(connectedTo(PreparationDeviceType.XENIA), ask),
    ).toBeFalse();
    expect(pipe.transform(new Preparation(), ask)).toBeFalse();
  });

  it('tells a preparation connected to a Xenia', () => {
    const ask = PREPARATION_FUNCTION_PIPE_ENUM.IS_XENIA_CONNECTION;

    expect(
      pipe.transform(connectedTo(PreparationDeviceType.XENIA), ask),
    ).toBeTrue();
    expect(
      pipe.transform(connectedTo(PreparationDeviceType.SANREMO_YOU), ask),
    ).toBeFalse();
  });

  it('takes the question also as the first of a list', () => {
    const preparation = new Preparation();
    preparation.attachments = ['photo.jpg'];

    expect(
      pipe.transform(preparation, [PREPARATION_FUNCTION_PIPE_ENUM.HAS_PHOTOS]),
    ).toBeTrue();
  });

  it('answers nothing for a preparation that is not there', () => {
    expect(
      pipe.transform(undefined, PREPARATION_FUNCTION_PIPE_ENUM.HAS_PHOTOS),
    ).toBeUndefined();
  });
});
