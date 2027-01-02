import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { IGrindScale } from '../../../../interfaces/mill/iMill';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { MillGrindPreviewComponent } from '../mill-grind-preview.component';

describe('MillGrindPreviewComponent', () => {
  let fixture: ComponentFixture<MillGrindPreviewComponent>;
  let announce: jasmine.Spy;

  const element = () => fixture.nativeElement as HTMLElement;
  const value = () =>
    element().querySelector('.value [aria-hidden]')?.textContent?.trim();
  const said = () =>
    element().querySelector('.value .visually-hidden')?.textContent?.trim();
  const keys = () => [
    ...element().querySelectorAll<HTMLButtonElement>('app-step-buttons button'),
  ];

  function show(scale: IGrindScale): void {
    fixture.componentRef.setInput('scale', scale);
    fixture.detectChanges();
  }

  function coarser(): void {
    keys()[1].click();
    fixture.detectChanges();
  }

  beforeEach(() => {
    announce = jasmine.createSpy('announce').and.returnValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: HapticService, useValue: { tick: () => Promise.resolve() } },
        { provide: Announcer, useValue: { announce } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(MillGrindPreviewComponent);
  });

  it('starts in the middle, goes a step coarser and says where it is', () => {
    show({ kind: 'number', step: 0.5, min: 0, max: 50 });
    expect(value()).toBe('25');
    expect(keys().map((key) => key.getAttribute('aria-label'))).toEqual([
      'Feiner, auf 24,5',
      'Gröber, auf 25,5',
    ]);

    coarser();
    expect(value()).toBe('25,5');
    expect(announce.calls.mostRecent().args[0]).toBe('Mahlgrad 25,5');
  });

  it('stops at the end of the scale', () => {
    show({ kind: 'clicks', step: 1, min: 1, max: 3, rc: false });
    expect(said()).toBe('2 Klicks');
    coarser();
    expect(value()).toBe('3');
    expect(keys()[1].getAttribute('aria-disabled')).toBe('true');
    coarser();
    expect(value()).toBe('3');
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('carries over from the last tick to the next number', () => {
    show({ kind: 'turns', turns: 5, numbers: 9, ticks: 10 });
    expect(value()).toBe('2.4.4');
    for (let step = 0; step < 5; step++) {
      coarser();
    }
    expect(value()).toBe('2.4.9');
    coarser();
    expect(value()).toBe('2.5.0');
  });

  it('keeps room for the longest value from the start', () => {
    show({ kind: 'number', step: 0.5, min: 0, max: 50 });
    const room = element().querySelector<HTMLElement>('.value')?.style.minWidth;
    expect(room).toBe('3.5ch');
  });

  it('starts anew with another scale, and is a field for words without one', () => {
    show({ kind: 'number', step: 1, min: 0, max: 50 });
    coarser();
    show({ kind: 'micron', step: 1, min: 0, max: 1000 });
    expect(value()).toBe('500');
    expect(said()).toBe('500 Mikrometer');

    show({ kind: 'text' });
    expect(keys()).toEqual([]);
    const field = element().querySelector('ion-input');
    expect(field?.getAttribute('aria-label') ?? '').toBe(
      'Vorschau beim Brühen, Mahlgrad',
    );
    expect(
      element().querySelector('[role="group"]')?.getAttribute('aria-label'),
    ).toBe('Vorschau beim Brühen, Mahlgrad');
  });
});
