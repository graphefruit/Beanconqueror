import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { provideTranslateService } from '@ngx-translate/core';

import { HelperPage } from '../helper.page';

describe('HelperPage', () => {
  it('lists the two calculators, each opening its page', async () => {
    await TestBed.configureTestingModule({
      imports: [HelperPage],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        provideRouter([]),
      ],
    })
      .overrideComponent(HelperPage, {
        set: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
      })
      .compileComponents();
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );
    const fixture = TestBed.createComponent(HelperPage);
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    const rows = host.querySelectorAll('ion-item');
    expect(
      Array.from(rows, (row) => row.textContent.replace(/\s+/g, ' ').trim()),
    ).toEqual([
      'PAGE_HELPER_BREW_RATIO PAGE_HELPER_BREW_RATIO_DESCRIPTION',
      'PAGE_HELPER_WATER_HARDNESS PAGE_HELPER_WATER_HARDNESS_DESCRIPTION',
    ]);
    expect(host.querySelector('ion-tab-bar')).toBeNull();

    (rows[1] as HTMLElement).click();
    expect(navigate).toHaveBeenCalledWith(
      ['/helper/water-hardness'],
      undefined,
    );
  });
});
