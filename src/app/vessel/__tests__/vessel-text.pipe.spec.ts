import { TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { VesselTextPipe } from '../vessel-text.pipe';

describe('VesselTextPipe', () => {
  let pipe: VesselTextPipe;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [VesselTextPipe],
    });
    TestBed.inject(TranslateService).use('de');
    pipe = TestBed.inject(VesselTextPipe);
  });

  it('shows the vessel of a brew in one line, its weight in the language', () => {
    expect(pipe.transform({ name: 'Karaffe', weight: 238.5 })).toBe(
      'Karaffe · 238,5 g',
    );
    expect(pipe.transform({ name: '182 g', weight: 182 })).toBe('182 g');
    expect(pipe.transform(undefined)).toBe('');
  });
});
