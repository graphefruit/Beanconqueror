import { TestBed } from '@angular/core/testing';

import { LivePlateComponent } from '../live-plate.component';

describe('LivePlateComponent', () => {
  it('leads with the value that its layout names, on the way to the target', async () => {
    const fixture = TestBed.createComponent(LivePlateComponent);
    fixture.componentRef.setInput('layout', {
      main: 'weight',
      beside: 'time',
      bar: 'fills',
      cells: [],
      more: [],
    });
    fixture.componentRef.setInput('target', { grams: 36, by: 'machine' });
    fixture.componentRef.setInput('state', { phase: 'before' });
    await fixture.whenStable();
    fixture.componentInstance.write({ seconds: 0, weight: 12 });
    fixture.componentInstance.writeTime({ seconds: 4, milliseconds: 0 });

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('36');
  });
});
