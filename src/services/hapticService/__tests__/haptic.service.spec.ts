import { TestBed } from '@angular/core/testing';

import { HapticService } from '../haptic.service';

describe('HapticService', () => {
  it('vibrates for one second', async () => {
    const vibrate = spyOn(navigator, 'vibrate').and.returnValue(true);

    await TestBed.inject(HapticService).vibrate();

    expect(vibrate).toHaveBeenCalledOnceWith([1000]);
  });
});
