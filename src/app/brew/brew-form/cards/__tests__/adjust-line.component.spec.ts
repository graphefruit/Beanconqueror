import { TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import type { Told } from '../../told';
import { AdjustLineComponent } from '../adjust-line.component';

describe('the last line of the form', () => {
  it('is a key that opens the sheet of the fields', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(AdjustLineComponent);
    const told: Told[] = [];
    fixture.componentInstance.told.subscribe((one) => told.push(one));
    await fixture.whenStable();
    const key = (fixture.nativeElement as HTMLElement).querySelector('button');

    expect(key?.textContent?.trim()).toBe('BREW_FORM.ADJUST_FIELDS');
    expect(key?.getAttribute('aria-haspopup')).toBe('dialog');

    key?.click();
    expect(told).toEqual([{ do: 'open', sheet: 'fields' }]);
  });
});
