import { TestBed } from '@angular/core/testing';

import { LineChipsComponent } from '../line-chips.component';

describe('LineChipsComponent', () => {
  it('has a key for each line, which tells which one it is', async () => {
    const fixture = TestBed.createComponent(LineChipsComponent);
    fixture.componentRef.setInput('curves', [
      { key: 'weight' },
      { key: 'pressure' },
    ]);
    const toggled: string[] = [];
    fixture.componentInstance.toggled.subscribe((key) => toggled.push(key));
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    element.querySelectorAll('button')[1].click();

    expect(toggled).toEqual(['pressure']);
  });
});
