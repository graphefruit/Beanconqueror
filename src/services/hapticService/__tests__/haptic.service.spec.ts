import { TestBed } from '@angular/core/testing';

import { HapticService } from '../haptic.service';

describe('HapticService', () => {
  it('vibrates for one second', async () => {
    const vibrate = spyOn(navigator, 'vibrate').and.returnValue(true);

    await TestBed.inject(HapticService).vibrate();

    expect(vibrate).toHaveBeenCalledOnceWith([1000]);
  });

  it('gives a short tick on every call', async () => {
    const vibrate = spyOn(navigator, 'vibrate').and.returnValue(true);
    const haptics = TestBed.inject(HapticService);

    await haptics.tick();
    await haptics.tick();

    expect(vibrate.calls.allArgs()).toEqual([[[70]], [[70]]]);
  });

  it('stays still where vibration is not supported', async () => {
    spyOn(navigator, 'vibrate').and.throwError('not supported');

    await expectAsync(TestBed.inject(HapticService).tick()).toBeResolved();
  });

  it('gives the feel of a success, also where vibration is not supported', async () => {
    const vibrate = spyOn(navigator, 'vibrate').and.returnValue(true);
    const haptics = TestBed.inject(HapticService);

    await haptics.success();
    vibrate.and.throwError('not supported');

    expect(vibrate).toHaveBeenCalledTimes(1);
    await expectAsync(haptics.success()).toBeResolved();
  });
});
