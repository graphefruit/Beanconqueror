import { signal } from '@angular/core';

import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { BrewBrewingComponent } from '../brew-brewing.component';

interface ScaleFollow {
  followScale(): void;
  isEdit: boolean;
  baristamode: boolean;
}

/** With two scales the brew form connects the scale of its method. */
describe('BrewBrewingComponent and the scale of the method', () => {
  function brewing(fields: Partial<ScaleFollow> = {}) {
    const follow = jasmine.createSpy('follow');
    const preparation = signal<unknown>({
      type: PREPARATION_TYPES.V60,
      style_type: PREPARATION_STYLE_TYPE.POUR_OVER,
    });
    const scaleRecording = signal(false);
    const component = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      {
        isEdit: false,
        baristamode: false,
        preparation,
        scaleRecording,
        scaleSwitch: { follow },
        ...fields,
      },
    ) as ScaleFollow;
    return { component, follow, preparation, scaleRecording };
  }

  it('looks for the scale on opening and again on each change of the method', () => {
    const { component, follow, preparation } = brewing();

    component.followScale();
    preparation.set({
      type: PREPARATION_TYPES.PORTAFILTER,
      style_type: PREPARATION_STYLE_TYPE.ESPRESSO,
    });
    component.followScale();

    expect(follow.calls.allArgs()).toEqual([
      [PREPARATION_STYLE_TYPE.POUR_OVER, true],
      [PREPARATION_STYLE_TYPE.ESPRESSO, false],
    ]);
  });

  it('takes the scale for espresso in the barista mode', () => {
    const { component, follow } = brewing({ baristamode: true });

    component.followScale();

    expect(follow).toHaveBeenCalledOnceWith(
      PREPARATION_STYLE_TYPE.ESPRESSO,
      true,
    );
  });

  it('looks for no scale while editing and during a recording, again after its reset', () => {
    const { component, follow, scaleRecording } = brewing();

    scaleRecording.set(true);
    component.followScale();
    expect(follow).not.toHaveBeenCalled();
    scaleRecording.set(false);
    component.followScale();
    expect(follow).toHaveBeenCalledTimes(1);

    const editing = brewing({ isEdit: true });
    editing.component.followScale();
    expect(editing.follow).not.toHaveBeenCalled();
  });
});
