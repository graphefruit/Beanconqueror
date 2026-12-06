import { Preparation } from '../../../classes/preparation/preparation';
import { PREPARATION_FUNCTION_PIPE_ENUM } from '../../../enums/preparations/preparationFunctionPipe';
import { PreparationFunction } from '../preparationFunction';

describe('PreparationFunction pipe', () => {
  const pipe = new PreparationFunction();

  it('tells whether a preparation has photos', () => {
    const preparation = new Preparation();
    expect(
      pipe.transform(preparation, PREPARATION_FUNCTION_PIPE_ENUM.HAS_PHOTOS),
    ).toBeFalse();

    preparation.attachments = ['photo.jpg'];
    expect(
      pipe.transform(preparation, PREPARATION_FUNCTION_PIPE_ENUM.HAS_PHOTOS),
    ).toBeTrue();
  });

  it('gives the icon of a preparation', () => {
    const preparation = new Preparation();
    expect(
      pipe.transform(preparation, PREPARATION_FUNCTION_PIPE_ENUM.GET_ICON),
    ).toBe(preparation.getIcon());
  });

  it('answers nothing for a preparation that is not there', () => {
    expect(
      pipe.transform(undefined, PREPARATION_FUNCTION_PIPE_ENUM.HAS_PHOTOS),
    ).toBeUndefined();
  });
});
