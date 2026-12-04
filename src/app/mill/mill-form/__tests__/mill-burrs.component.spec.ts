import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { IGrindScale, IMillBurr } from '../../../../interfaces/mill/iMill';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { MillBurrsComponent } from '../mill-burrs.component';
import { MillScaleComponent } from '../mill-scale.component';

const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };

function burr(uuid: string, fields: Partial<IMillBurr> = {}): IMillBurr {
  return {
    config: { uuid, unix_timestamp: 10 },
    name: uuid,
    archived: false,
    grind_scale: CLICKS,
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
      speed_range: { min: 600, max: 1400, step: 50 },
      burrs,
    });
    fixture.componentRef.setInput('storedIds', new Set(stored));
    fixture.detectChanges();
  }

  function heads(): HTMLButtonElement[] {
    return [...element().querySelectorAll<HTMLButtonElement>('button.head')];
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
      providers: [{ provide: Announcer, useValue: { announce: () => true } }],
    });
    // The scale has its own spec; here only what it gives back counts.
    TestBed.overrideComponent(MillBurrsComponent, {
      remove: { imports: [MillScaleComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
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

  it('adds the first burrs of a grinder with brews as two burrs, both open, and discards them together', () => {
    fixture.componentRef.setInput('hasBrews', true);
    show([]);
    action('MILL_BURR_ADD').dispatchEvent(new Event('click'));
    const [added] = changes;
    expect(added.map((each) => each.name)).toEqual(['Original', '']);
    expect(added[0].config.uuid).toBe('c40');
    expect(added[1].speed_range).toEqual({ min: 600, max: 1400, step: 50 });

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

  it('says name, installed, scale and brews on the closed row and opens it in place', () => {
    fixture.componentRef.setInput('installed', 'ssp');
    fixture.componentRef.setInput(
      'uses',
      new Map([['ssp', { brews: 3, lastAt: 1, lastGrind: '', grams: 0 }]]),
    );
    show([burr('c40', { name: 'Original' }), burr('ssp', { name: 'SSP' })]);
    expect(heads().map((head) => head.textContent?.trim())).toEqual([
      'Original, Clicks 0 to 40, 0 brews',
      'SSP, installed, Clicks 0 to 40, 3 brews',
    ]);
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

  it('installs, archives and restores stored burrs, and keeps the speed range per burr', () => {
    fixture.componentRef.setInput('speedOn', true);
    fixture.componentRef.setInput('installed', 'c40');
    show([burr('c40'), burr('ssp', { archived: true }), burr('sp2')]);
    expect(element().querySelector('h3')?.textContent?.trim()).toBe(
      'Archived (1)',
    );
    heads()[0].click();
    heads()[2].click();
    fixture.detectChanges();
    expect(action('MILL_BURR_INSTALL_NOW')).toBeUndefined();
    action('MILL_BURR_ARCHIVE').dispatchEvent(new Event('click'));
    expect(changes[0][0].archived).toBeTrue();
    action('MILL_UNARCHIVE').dispatchEvent(new Event('click'));
    expect(changes[1][1].archived).toBeFalse();
    expect(element().querySelectorAll('app-stepper').length).toBe(4);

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

  it('passes on name, scale and speed of a burr', () => {
    fixture.componentRef.setInput('speedOn', true);
    show([burr('c40')]);
    heads()[0].click();
    fixture.detectChanges();
    element()
      .querySelector('ion-input')
      ?.dispatchEvent(
        new CustomEvent('ionInput', { detail: { value: 'Stock' } }),
      );
    const component = fixture.componentInstance as unknown as {
      scaleChanged(uuid: string, scale: IGrindScale): void;
      speedChanged(
        uuid: string,
        range: object,
        key: 'min' | 'max',
        value: number | null,
      ): void;
    };
    component.scaleChanged('c40', { kind: 'text' });
    component.speedChanged(
      'c40',
      { min: 600, max: 1400, step: 50 },
      'max',
      1500,
    );
    component.speedChanged(
      'c40',
      { min: 600, max: 1400, step: 50 },
      'max',
      null,
    );
    expect(changes.map((burrs) => burrs[0])).toEqual([
      { ...burr('c40'), name: 'Stock' },
      { ...burr('c40'), grind_scale: { kind: 'text' } },
      { ...burr('c40'), speed_range: { min: 600, max: 1500, step: 50 } },
    ]);
  });
});
