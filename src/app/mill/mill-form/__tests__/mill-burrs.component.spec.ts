import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { IGrindScale, IMillBurr } from '../../../../interfaces/mill/iMill';
import { MillBurrsComponent } from '../mill-burrs.component';

const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };

function burr(uuid: string, fields: Partial<IMillBurr> = {}): IMillBurr {
  return {
    config: { uuid, unix_timestamp: 10 },
    name: uuid,
    archived: false,
    ...fields,
  };
}

describe('MillBurrsComponent', () => {
  let fixture: ComponentFixture<MillBurrsComponent>;
  let changes: IMillBurr[][];

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function show(
    burrs: IMillBurr[],
    stored: string[] = burrs.map((each) => each.config.uuid),
  ): void {
    fixture.componentRef.setInput('mill', {
      config: { uuid: 'c40', unix_timestamp: 1 },
      grind_scale: CLICKS,
      burrs,
    });
    fixture.componentRef.setInput('storedIds', new Set(stored));
    fixture.detectChanges();
  }

  function heads(): HTMLButtonElement[] {
    return [...element().querySelectorAll<HTMLButtonElement>('button.head')];
  }

  function texts(selector: string): string[] {
    return [...element().querySelectorAll(selector)].map(
      (one) => one.textContent?.trim() ?? '',
    );
  }

  function action(name: string): HTMLElement {
    return [...element().querySelectorAll<HTMLElement>('ion-button')].find(
      (button) => button.textContent?.trim() === name,
    );
  }

  beforeEach(() => {
    changes = [];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_BURR_BASE_NAME: 'Original',
      MILL_BURR_NAME_NEW: 'New burrs',
      MILL_BURR_INSTALLED: 'installed',
      MILL_SCALE_SUMMARY_CLICKS: 'Clicks {{min}} to {{max}}',
      MILL_CARD_SAY_BREWS_ONE: '1 brew',
      MILL_CARD_SAY_BREWS_OTHER: '{{count}} brews',
      MILL_BURRS_ARCHIVED: 'Archived ({{count}})',
    });
    translate.use('en');
    fixture = TestBed.createComponent(MillBurrsComponent);
    fixture.componentInstance.burrsChange.subscribe((burrs) =>
      changes.push(burrs),
    );
  });

  it('introduces burrs only while there are none', () => {
    show([]);
    expect(texts('.intro')).toEqual(['MILL_BURRS_INTRO']);
    show([burr('c40'), burr('ssp')]);
    expect(texts('.intro')).toEqual([]);
  });

  it('adds the first burrs of a grinder with brews as two burrs with a name only, both open, and discards them together', () => {
    fixture.componentRef.setInput('hasBrews', true);
    show([]);
    action('MILL_BURR_ADD').dispatchEvent(new Event('click'));
    const [added] = changes;
    expect(added.map((each) => each.name)).toEqual(['Original', '']);
    expect(added[0].config.uuid).toBe('c40');
    expect(added.every((each) => !('grind_scale' in each))).toBeTrue();
    expect(added.every((each) => !('speed_range' in each))).toBeTrue();

    show(added, []);
    expect(heads().map((head) => head.getAttribute('aria-expanded'))).toEqual([
      'true',
      'true',
    ]);
    expect(
      [...element().querySelectorAll('ion-input')].map((input) => input.label),
    ).toEqual(['MILL_BURR_NAME_OLD*', 'New burrs*']);
    action('MILL_BURR_DISCARD').dispatchEvent(new Event('click'));
    expect(changes[1]).toEqual([]);
  });

  it('names name, installed and brews on the closed row, never a scale, and opens it in place', () => {
    fixture.componentRef.setInput('installed', 'ssp');
    fixture.componentRef.setInput(
      'uses',
      new Map([['ssp', { brews: 3, lastAt: 1, lastGrind: '', grams: 0 }]]),
    );
    show([burr('c40', { name: 'Original' }), burr('ssp', { name: 'SSP' })]);
    expect(texts('button.head .visually-hidden')).toEqual([
      'Original, 0 brews',
      'SSP, installed, 3 brews',
    ]);
    expect(texts('button.head .title')).toEqual([
      'Original',
      'SSP · installed',
    ]);
    expect(texts('button.head .sub')).toEqual(['0 brews', '3 brews']);
    expect(element().textContent).not.toContain('Clicks');
    expect(element().querySelectorAll('.body').length).toBe(0);
    heads()[0].click();
    fixture.detectChanges();
    expect(heads()[0].getAttribute('aria-expanded')).toBe('true');
    heads()[0].click();
    fixture.detectChanges();
    expect(heads()[0].getAttribute('aria-expanded')).toBe('false');
  });

  it('opens the row it is asked to open, found by its id', () => {
    fixture.componentRef.setInput('opened', 'ssp');
    show([burr('c40', { name: 'Original' }), burr('ssp', { name: 'SSP' })]);
    expect(heads().map((head) => head.getAttribute('aria-expanded'))).toEqual([
      'false',
      'true',
    ]);
    expect(element().querySelector('#mill-burr-ssp')).toBe(heads()[1]);
  });

  it('opens to name, "Installed now" and archiving only, and archives and restores stored burrs', () => {
    fixture.componentRef.setInput('installed', 'c40');
    show([burr('c40'), burr('ssp', { archived: true }), burr('sp2')]);
    expect(texts('h3')).toEqual(['Archived (1)']);
    heads()[0].click();
    heads()[2].click();
    fixture.detectChanges();
    expect(
      element().querySelectorAll('app-stepper, app-mill-scale').length,
    ).toBe(0);
    expect(action('MILL_BURR_INSTALL_NOW')).toBeUndefined();
    action('MILL_BURR_ARCHIVE').dispatchEvent(new Event('click'));
    expect(changes[0][0].archived).toBeTrue();
    action('MILL_UNARCHIVE').dispatchEvent(new Event('click'));
    expect(changes[1][1].archived).toBeFalse();

    fixture.componentRef.setInput('installed', 'other');
    fixture.detectChanges();
    action('MILL_BURR_INSTALL_NOW').dispatchEvent(new Event('click'));
    expect(changes[2][0].installed_at).toBeGreaterThan(0);
  });

  it('offers no archiving for the last active burrs', () => {
    fixture.componentRef.setInput('installed', 'c40');
    show([burr('c40'), burr('ssp', { archived: true })]);
    heads()[0].click();
    fixture.detectChanges();

    expect(action('MILL_BURR_ARCHIVE')).toBeUndefined();
  });

  it('passes on the name of a burr', () => {
    show([burr('c40')]);
    heads()[0].click();
    fixture.detectChanges();
    element()
      .querySelector('ion-input')
      ?.dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: 'Stock' } }),
      );
    expect(changes).toEqual([[{ ...burr('c40'), name: 'Stock' }]]);
  });
});
