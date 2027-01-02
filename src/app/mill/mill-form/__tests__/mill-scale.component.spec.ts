import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { IGrindScale } from '../../../../interfaces/mill/iMill';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { MillScaleComponent } from '../mill-scale.component';

describe('MillScaleComponent', () => {
  const NICHE: IGrindScale = { kind: 'number', step: 0.5, min: 0, max: 50 };
  let fixture: ComponentFixture<MillScaleComponent>;
  let scales: IGrindScale[];

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function show(scale: IGrindScale): void {
    fixture.componentRef.setInput('scale', scale);
    fixture.detectChanges();
  }

  function radio(name: string): HTMLButtonElement {
    return [
      ...element().querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ].find((chip) => chip.textContent?.trim() === name);
  }

  /** The sentence below the kinds. */
  function note(): string | undefined {
    return element().querySelector('app-segment ~ .note')?.textContent?.trim();
  }

  function button(name: string): HTMLButtonElement {
    return element().querySelector(`button[aria-label="${name}"]`);
  }

  beforeEach(() => {
    scales = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: HapticService, useValue: { tick: () => Promise.resolve() } },
        { provide: Announcer, useValue: { announce: () => true } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_SCALE_KIND_NUMBER: 'Number',
      MILL_SCALE_KIND_CLICKS: 'Clicks',
      MILL_SCALE_KIND_TURNS: 'Turns',
      MILL_SCALE_KIND_MICRON: 'µm',
      MILL_SCALE_KIND_TEXT: 'Free text',
      MILL_SCALE_EXAMPLE: 'Example: {{example}}',
      MILL_SCALE_EXAMPLE_MODEL: 'Example from the {{model}}: {{example}}',
      MILL_SCALE_EXAMPLE_NUMBER: '“{{value}}”, smaller is finer',
      MILL_SCALE_EXAMPLE_TURNS_OTHER:
        '“{{value}}” = {{turn}} turns, number {{number}}, mark {{tick}}',
      MILL_SCALE_SHOW_BREWS_ONE: 'Show {{count}} brew',
      MILL_SCALE_SHOW_BREWS_OTHER: 'Show {{count}} brews',
      MILL_SCALE_TURNS: 'Turns',
      MILL_SCALE_FITTING_ONE: 'fits',
      MILL_SCALE_FITTING_OTHER: 'fit',
      MILL_SCALE_UNFITTING_ONE: 'does not fit',
      MILL_SCALE_UNFITTING_OTHER: 'do not fit',
      MILL_SCALE_UNFIT: 'e.g. {{examples}}',
      MILL_SCALE_UNFIT_EXAMPLE: '“{{text}}” {{count}}×',
      MILL_SCALE_OLD_VALUES_OTHER: '{{count}} old values',
      A11Y: { STEPPER_INCREASE: '{{name}} {{value}}, increase' },
    });
    translate.use('en');
    fixture = TestBed.createComponent(MillScaleComponent);
    fixture.componentInstance.scale.subscribe((scale) => scales.push(scale));
    show(NICHE);
  });

  it('offers the steps of a number scale and gives a scale with the chosen step', () => {
    const steps = [...element().querySelectorAll('.part [role="radio"]')].map(
      (option) => option.textContent?.trim(),
    );
    expect(steps).toEqual(['0.1', '0.25', '0.5', '1']);
    radio('1').click();
    expect(scales).toEqual([{ ...NICHE, step: 1 }]);
  });

  it('starts another kind with its settings, and keeps the scale for its own kind', () => {
    radio('Clicks').click();
    // The form takes the scale back in; a copy, as the draft holds one.
    show({ ...NICHE });
    radio('Number').click();
    expect(scales).toEqual([
      { kind: 'clicks', step: 1, min: 0, max: 40, rc: false },
    ]);
  });

  it('keeps the range in order', () => {
    show({ kind: 'clicks', step: 1, min: 0, max: 40, rc: false });
    button('MILL_SCALE_TO 40, increase').click();
    expect(scales).toEqual([
      { kind: 'clicks', step: 1, min: 0, max: 41, rc: false },
    ]);
    expect(element().querySelector('ion-toggle')).not.toBeNull();
  });

  it('brings up the number pad for every number of a scale', () => {
    for (const scale of [NICHE, { kind: 'turns', turns: 3 } as IGrindScale]) {
      show(scale);
      const fields = [
        ...element().querySelectorAll<HTMLInputElement>('app-stepper input'),
      ];
      expect(fields.map((field) => field.inputMode)).toEqual(
        fields.map(() => 'decimal'),
      );
    }
  });

  it('sets the turns of a turns scale', () => {
    show({ kind: 'turns', turns: 3, numbers: 10, ticks: 10 });
    button('Turns 3, increase').click();
    expect(scales).toEqual([
      { kind: 'turns', turns: 4, numbers: 10, ticks: 10 },
    ]);
  });

  it('shows a note instead of settings for free text, and no fit', () => {
    fixture.componentRef.setInput('editing', true);
    fixture.componentRef.setInput('fit', {
      fitting: 1,
      unfitting: 1,
      examples: [],
    });
    show({ kind: 'text' });
    expect(note()).toBe('MILL_SCALE_TEXT_NOTE');
    expect(element().querySelector('app-stepper')).toBeNull();
    expect(element().querySelector('.fit')).toBeNull();
  });

  it('tells of a new grinder that its model brings the scale, as long as none is chosen', () => {
    show({ kind: 'text' });
    expect(note()).toBe('MILL_SCALE_TEXT_NEW');
    fixture.componentRef.setInput('model', {
      name: 'Zassenhaus',
      scale: { kind: 'text' },
    });
    fixture.detectChanges();
    expect(note()).toBe('MILL_SCALE_TEXT_NEW_OF_MODEL');
  });

  it('shows an old number that does not fit in the notation of the language', () => {
    TestBed.inject(TranslateService).use('de');
    TestBed.inject(TranslateService).setTranslation('de', {
      MILL_SCALE_UNFIT: 'z. B. {{examples}}',
      MILL_SCALE_UNFIT_EXAMPLE: '„{{text}}“ {{count}}×',
    });
    fixture = TestBed.createComponent(MillScaleComponent);
    fixture.componentRef.setInput('fit', {
      fitting: 1,
      unfitting: 4,
      examples: [
        { text: '24.5', count: 3 },
        { text: '2.4.7', count: 1 },
      ],
    });
    show({ ...NICHE, step: 1 });
    expect(element().querySelector('.examples')?.textContent).toBe(
      'z. B. „24,5“ 3× · „2.4.7“ 1×',
    );
  });

  it('writes a large number without a dot, as the preview and a brew do', () => {
    show({ kind: 'micron', step: 1, min: 0, max: 2000 });
    const fields = () =>
      [
        ...element().querySelectorAll<HTMLInputElement>('app-stepper input'),
      ].map((field) => field.value);
    expect(fields()).toEqual(['0', '2000']);

    const [, field] =
      element().querySelectorAll<HTMLInputElement>('app-stepper input');
    field.value = '1,500';
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('change'));
    expect(scales.at(-1)?.max).toBe(1500);
  });

  it('says how many old grind sizes fit and names those that do not', () => {
    fixture.componentRef.setInput('fit', {
      fitting: 20,
      unfitting: 10,
      examples: [
        { text: '24 fein', count: 9 },
        { text: 'mittel', count: 1 },
      ],
    });
    fixture.detectChanges();
    // A count line with the numbers bold, the examples below it.
    const text = (selector: string) =>
      element()
        .querySelector(`.fit ${selector}`)
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();
    expect(text('.count')).toBe('20 fit · 10 do not fit');
    expect(
      [...element().querySelectorAll('.fit .count b')].map(
        (b) => b.textContent,
      ),
    ).toEqual(['20', '10']);
    expect(text('.examples')).toBe('e.g. “24 fein” 9× · “mittel” 1×');
    // Under a title of their own, between the scale and the preview.
    expect(
      [...element().querySelectorAll('h2')].map((title) =>
        title.textContent?.trim(),
      ),
    ).toEqual(['MILL_SCALE', '30 old values', 'MILL_SCALE_PREVIEW']);
    fixture.componentRef.setInput('fit', {
      fitting: 3,
      unfitting: 0,
      examples: [],
    });
    fixture.detectChanges();
    expect(text('.count')).toBe('3 fit · 0 do not fit');
    expect(element().querySelector('.fit .examples')).toBeNull();
    fixture.componentRef.setInput('fit', {
      fitting: 1,
      unfitting: 1,
      examples: [],
    });
    fixture.detectChanges();
    expect(text('.count')).toBe('1 fits · 1 does not fit');
    fixture.componentRef.setInput('fit', {
      fitting: 0,
      unfitting: 0,
      examples: [],
    });
    fixture.detectChanges();
    expect(element().querySelector('.fit')).toBeNull();
  });

  it('offers every kind side by side, µm among them, with nothing to open', () => {
    const kinds = () =>
      [...element().querySelectorAll('[role="radio"]')]
        .map((chip) => chip.textContent?.trim())
        .filter((name) => !/^[0-9.]+$/.test(name ?? ''));
    expect(kinds()).toEqual(['Number', 'Clicks', 'Turns', 'µm', 'Free text']);
    expect(element().querySelectorAll('[role="radiogroup"]').length).toBe(2);
    expect(
      element().querySelector('[aria-expanded]:not([aria-controls$="-info"])'),
    ).toBeNull();

    radio('µm').click();
    expect(scales.at(-1)?.kind).toBe('micron');
  });

  it('explains the middle setting below the settings, from the model when it has this kind', () => {
    expect(element().querySelector('.example')?.textContent?.trim()).toBe(
      'Example: “25”, smaller is finer',
    );
    const jMax: IGrindScale = {
      kind: 'turns',
      turns: 5,
      numbers: 9,
      ticks: 10,
    };
    fixture.componentRef.setInput('model', {
      name: '1Zpresso J-Max',
      scale: jMax,
    });
    show(jMax);
    expect(element().querySelector('.example')?.textContent?.trim()).toBe(
      'Example from the 1Zpresso J-Max: “2.4.4” = 2 turns, number 4, mark 4',
    );
    show({ kind: 'text' });
    expect(element().querySelector('.example')).toBeNull();
  });

  it('shows the brews whose grind size does not fit', () => {
    let shown = 0;
    fixture.componentInstance.showUnfit.subscribe(() => shown++);
    fixture.componentRef.setInput('fit', {
      fitting: 20,
      unfitting: 10,
      examples: [{ text: '24 fein', count: 9 }],
    });
    fixture.detectChanges();
    const show10 = element().querySelector<HTMLElement>('ion-button.unfit');
    expect(show10.textContent?.trim()).toBe('Show 10 brews');
    show10.click();
    expect(shown).toBe(1);

    fixture.componentRef.setInput('fit', {
      fitting: 3,
      unfitting: 0,
      examples: [],
    });
    fixture.detectChanges();
    expect(element().textContent).not.toContain('Show');
  });

  it('shows the preview once, as the last of it', () => {
    const sections = () => [...element().querySelectorAll('section')];
    const previews = () =>
      sections().map(
        (section) => !!section.querySelector('app-mill-grind-preview'),
      );
    // It ends the section of the scale, and stands below the old values where there are some.
    expect(previews()).toEqual([true]);
    fixture.componentRef.setInput('fit', {
      fitting: 3,
      unfitting: 0,
      examples: [],
    });
    fixture.detectChanges();
    expect(previews()).toEqual([false, false, true]);
  });

  it('puts its headings where the form says', () => {
    fixture.componentRef.setInput('headingLevel', 3);
    fixture.detectChanges();
    expect(element().querySelector('h2')?.getAttribute('aria-level')).toBe('3');
  });

  it('shows the explanation behind (i) and focuses the kind on request', () => {
    const info = button('MILL_SCALE_INFO_BUTTON');
    expect(
      element().querySelector<HTMLElement>(
        `#${info.getAttribute('aria-controls')}`,
      )?.hidden,
    ).toBeTrue();
    info.click();
    fixture.detectChanges();
    expect(info.getAttribute('aria-expanded')).toBe('true');
    document.body.append(element());
    fixture.componentInstance.focus();
    expect(document.activeElement).toBe(radio('Number'));
    element().remove();
  });
});
