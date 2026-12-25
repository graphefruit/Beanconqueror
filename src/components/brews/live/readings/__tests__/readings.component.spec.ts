import { TestBed } from '@angular/core/testing';

import type { ReadingCell } from '../../../../../stores/brews/device-line-rules';
import { ReadingsComponent } from '../readings.component';

const CELL: ReadingCell = {
  value: 'weight',
  device: 'scale',
  name: 'Bookoo Themis',
  state: 'connected',
  away: false,
};

describe('ReadingsComponent', () => {
  it('has a place for each value, named by its device', async () => {
    const fixture = TestBed.createComponent(ReadingsComponent);
    fixture.componentRef.setInput('cells', [CELL]);
    await fixture.whenStable();
    fixture.componentInstance.write({ seconds: 0, weight: 12 });

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Bookoo Themis',
    );
  });
});
