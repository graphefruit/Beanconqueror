import { TestBed } from '@angular/core/testing';

import type { DeviceLine } from '../../../../stores/brews/device-line-rules';
import { DevicesSheetComponent } from '../devices-sheet.component';

const SCALE: DeviceLine = {
  device: 'scale',
  name: 'Bookoo Themis',
  role: 'Scale',
  state: 'connected',
  isOn: true,
  warn: false,
};

describe('DevicesSheetComponent', () => {
  it('has a row for each device with how it stands', async () => {
    const fixture = TestBed.createComponent(DevicesSheetComponent);
    fixture.componentRef.setInput('devices', [SCALE]);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Bookoo Themis: connected',
    );
  });
});
