import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { HelperWaterHardnessComponent } from '../helper-water-hardness.component';

describe('HelperWaterHardnessComponent', () => {
  let component: HelperWaterHardnessComponent;
  let fixture: ComponentFixture<HelperWaterHardnessComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HelperWaterHardnessComponent],
      providers: [provideTranslateService(), provideZonelessChangeDetection()],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(HelperWaterHardnessComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows both hardnesses of the entered calcium and magnesium', () => {
    const shown = () =>
      Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll(
          'ion-card-header',
        ),
        (header) => header.textContent?.trim(),
      );
    expect(shown()).toEqual(['0.00', '0.00']);

    component.calcium.set(23);
    component.magnesium.set('23');
    fixture.detectChanges();

    expect(component.germanHardness()).toBe('8.53');
    expect(shown()).toEqual(['8.53', '1.52']);
  });
});
