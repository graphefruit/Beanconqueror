import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GestureController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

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

  function button(name: string): HTMLButtonElement {
    return element().querySelector(`button[aria-label="${name}"]`);
  }

  beforeEach(() => {
    scales = [];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: HapticService, useValue: { tick: () => Promise.resolve() } },
        { provide: Announcer, useValue: { announce: () => true } },
        {
          provide: GestureController,
          useValue: {
            create: () => ({
              enable: () => undefined,
              destroy: () => undefined,
            }),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_SCALE_KIND_NUMBER: 'Number',
      MILL_SCALE_KIND_CLICKS: 'Clicks',
      MILL_SCALE_KIND_TURNS: 'Turns',
      MILL_SCALE_KIND_MICRON: 'µm',
      MILL_SCALE_KIND_TEXT: 'Free text',
      MILL_SCALE_MORE: 'More scales',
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
    const steps = [...element().querySelectorAll('.params [role="radio"]')].map(
      (chip) => chip.textContent?.trim(),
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

  it('sets the turns of a turns scale', () => {
    show({ kind: 'turns', turns: 3, numbers: 10, ticks: 10 });
    button('Turns 3, increase').click();
    expect(scales).toEqual([
      { kind: 'turns', turns: 4, numbers: 10, ticks: 10 },
    ]);
  });

  it('shows a note instead of settings for free text, and no fit', () => {
    fixture.componentRef.setInput('fit', {
      fitting: 1,
      unfitting: 1,
      examples: [],
    });
    show({ kind: 'text' });
    expect(element().querySelector('.params')?.textContent).toContain(
      'MILL_SCALE_TEXT_NOTE',
    );
    expect(element().querySelector('.fit')).toBeNull();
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
    // A count line with the numbers bold, the examples below it (V4 K10 frame 8).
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

  it('offers µm under "More scales" unless the model or the grinder has it (V4 K10 VL-83)', () => {
    const kinds = () =>
      [...element().querySelectorAll('[role="radio"]')]
        .map((chip) => chip.textContent?.trim())
        .filter((name) => !/^[0-9.]+$/.test(name ?? ''));
    expect(kinds()).toEqual(['Number', 'Clicks', 'Turns', 'Free text']);
    const more = [...element().querySelectorAll('button')].find(
      (one) => one.textContent?.trim() === 'More scales',
    );
    expect(more.getAttribute('aria-expanded')).toBe('false');

    more.click();
    fixture.detectChanges();
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(
      element().querySelector(`#${more.getAttribute('aria-controls')}`),
    ).not.toBeNull();
    radio('µm').click();
    expect(scales.at(-1)?.kind).toBe('micron');

    fixture.componentRef.setInput('storedKind', 'micron');
    fixture.detectChanges();
    expect(kinds()).toEqual(['Number', 'Clicks', 'Turns', 'µm', 'Free text']);
    expect(element().textContent).not.toContain('More scales');
  });

  it('keeps µm in sight without a "More scales" button that cannot close while it is chosen', () => {
    show({ kind: 'micron', step: 10, min: 0, max: 1000 });
    expect(
      [...element().querySelectorAll('button')].some(
        (one) => one.textContent?.trim() === 'More scales',
      ),
    ).toBeFalse();
    expect(radio('µm').getAttribute('aria-checked')).toBe('true');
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

  it('shows the brews whose grind size does not fit (V4 K10 §4)', () => {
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

  it('previews only the grind size card, in the middle of the scale', () => {
    expect(
      element().querySelector('app-grind-dial .value')?.textContent,
    ).toContain('25');
    expect(element().querySelectorAll('.preview-row').length).toBe(0);
  });

  it('keeps the kind and its settings in one card', () => {
    const card = element().querySelector('.card');
    expect(card?.querySelector('app-chip-group')).not.toBeNull();
    expect(card?.querySelector('.params')).not.toBeNull();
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
