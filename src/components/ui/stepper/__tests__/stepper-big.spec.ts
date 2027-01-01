import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { tapField, typeKeys } from '../../select-on-focus/__tests__/tap-field';
import { StepperNotation } from '../stepper-rules';
import { StepperComponent } from '../stepper.component';

/** A stepper that leads its sheet, with the tokens and shared classes of the app, as its measures are what counts. */
@Component({
  imports: [StepperComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div [style.width.px]="width()" [dir]="dir()">
    <app-stepper
      [big]="big()"
      [holds]="holds()"
      label="Stopp bei Gewicht"
      [source]="source()"
      unit="g"
      unitName="Gramm"
      language="de"
      [min]="1"
      [max]="200"
      [step]="0.5"
      [fixedDecimals]="true"
      [value]="weight() ?? 36"
      [unset]="weight() === null"
      [off]="off()"
      [start]="off() === null ? 36 : null"
      (valueChange)="weight.set($event)"
      (announce)="heard.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(358);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly big = signal(true);
  public readonly holds = signal(false);
  public readonly source = signal('Je Bohne · P1');
  public readonly weight = signal<number | null>(36);
  public readonly off = signal<boolean | null>(null);
  public readonly heard: string[] = [];
}

describe('StepperComponent large', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function find(selector: string): HTMLElement {
    const found = element().querySelector<HTMLElement>(selector);
    if (!found) {
      throw new Error(`There is no ${selector}`);
    }
    return found;
  }

  function box(selector: string): DOMRect {
    return find(selector).getBoundingClientRect();
  }

  function keys(): HTMLButtonElement[] {
    return [...element().querySelectorAll('button')];
  }

  function field(): HTMLInputElement {
    return find('input') as HTMLInputElement;
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [HostComponent],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      A11Y: {
        STEPPER_DECREASE: '{{name}} {{value}}, verringern',
        STEPPER_INCREASE: '{{name}} {{value}}, erhöhen',
        STEPPER_UNSET: 'nicht gesetzt',
      },
      STEPPER: { VALUE_OFF: 'ausgeschaltet' },
    });
    translate.use('de');
    spyOnProperty(navigator, 'language').and.returnValue('de-DE');
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(element());
    await render();
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    element().remove();
  });

  it('sets − and + as circles of 52 at the edges of its place', () => {
    const [less, more] = keys().map((key) => key.getBoundingClientRect());
    const place = box('app-stepper');

    for (const key of [less, more]) {
      expect(key.width).toBe(52);
      expect(key.height).toBe(52);
      expect(key.top).toBe(less.top);
    }
    expect(less.left).toBe(place.left);
    expect(more.right).toBe(place.right);
    expect(place.width).toBe(358);
    expect(getComputedStyle(keys()[0]).borderTopWidth).toBe('1px');
    expect(keys().map((key) => key.querySelector('ion-icon').name)).toEqual([
      'remove-outline',
      'add-outline',
    ]);
  });

  it('shows the number large in the digits of values, its name and where it comes from below', () => {
    expect(field().value).toBe('36,0');
    expect(getComputedStyle(field()).fontSize).toBe('48px');
    expect(find('.number-line').classList).toContain('bq-figure');

    const [number, name, source] = ['.number-line', '.name', '.source'].map(
      box,
    );
    expect(find('.name').textContent.trim()).toBe('Stopp bei Gewicht');
    // The dot is drawn, and heard as a comma.
    expect(find('.source').textContent.replace(/\s+/g, ' ').trim()).toBe(
      'Je Bohne, P1',
    );
    expect(name.top).toBeGreaterThanOrEqual(number.bottom);
    expect(source.top).toBeGreaterThanOrEqual(name.bottom - 1);
    // All of it in the middle between the two keys.
    const middle = (rect: DOMRect) => (rect.left + rect.right) / 2;
    for (const part of [number, name, source]) {
      expect(middle(part)).toBeCloseTo(middle(box('app-stepper')), 0);
    }
  });

  it('has no dot at the end of a line where the source takes two', async () => {
    const [first, second] = [...find('.source').querySelectorAll('.part')].map(
      (part) => part.getBoundingClientRect(),
    );
    expect(second.top).toBe(first.top);

    document.documentElement.style.fontSize = '200%';
    host.width.set(288);
    host.source.set('Wie zuletzt · Platz 12');
    await render();
    const [above, below] = [...find('.source').querySelectorAll('.part')].map(
      (part) => part.getBoundingClientRect(),
    );
    expect(below.top).toBeGreaterThan(above.top);
    // Each of the two in the middle, so nothing stands behind the first.
    const middle = ({ left, width }: DOMRect) => left + width / 2;
    expect(Math.abs(middle(above) - middle(below))).toBeLessThan(12);
  });

  it('leaves the source out where nobody says it', async () => {
    host.source.set('');
    await render();

    expect(element().querySelector('.source')).toBeNull();
    expect(field().getAttribute('aria-describedby')).toBeNull();
  });

  it('says name, unit and source with the field, and a tap on the name goes into it', () => {
    expect(field().getAttribute('aria-label')).toBe('Stopp bei Gewicht, Gramm');
    expect(
      document
        .getElementById(field().getAttribute('aria-describedby'))
        .textContent.replace(/\s+/g, ' ')
        .trim(),
    ).toBe('Je Bohne, P1');
    expect(keys()[1].getAttribute('aria-label')).toBe(
      'Stopp bei Gewicht 36 Gramm, erhöhen',
    );

    find('.name').click();
    expect(document.activeElement).toBe(field());
  });

  it('leads into the field from anywhere between the keys, not from the keys', async () => {
    /** What lies in the middle there, `beside` the number and `below` its top, is tapped. */
    const tapAt = (beside: number, below: number) => {
      const { left, right, top } = box('.number-line');
      document
        .elementFromPoint((left + right) / 2 + beside, top + below)
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    };
    const lands = () => {
      const entered = document.activeElement === field();
      field().blur();
      return entered;
    };

    find('.unit').click();
    expect(lands()).withContext('unit').toBeTrue();
    find('.source').click();
    expect(lands()).withContext('source').toBeTrue();
    keys()[1].click();
    expect(lands()).withContext('key').toBeFalse();

    host.weight.set(null);
    await render();
    tapAt(25, 20);
    expect(lands()).withContext('beside "–"').toBeTrue();

    host.big.set(false);
    await render();
    find('.value').click();
    expect(lands()).withContext('not large').toBeTrue();
  });

  it('has its number replaced by what is typed after a tap', async () => {
    tapField(field(), 2);
    typeKeys('4');
    expect(field().value).toBe('4');

    field().blur();
    await render();
    expect(host.weight()).toBe(4);
  });

  it('is as wide as its number while it is typed, the unit right after it', async () => {
    /** The number itself, which the field is as wide as. */
    const number = () =>
      parseFloat(getComputedStyle(find('.number-line'), '::after').width);
    const gap = () => box('.unit').left - box('.number-line').left - number();
    const width = number();
    expect(gap()).toBeCloseTo(4, 0);

    field().value = '136,55';
    field().dispatchEvent(new Event('input'));
    await render();
    expect(number()).toBeGreaterThan(width + 20);
    expect(gap()).toBeCloseTo(4, 0);
    // 2 for the caret, for which WebKit would else push the number out of
    // the field.
    expect(box('input').left).toBe(box('.number-line').left);
    expect(box('input').width).toBeCloseTo(number() + 2, 1);

    // Taken, it is the number within its bounds.
    field().dispatchEvent(new Event('change'));
    await render();
    expect(field().value).toBe('136,6');
    expect(box('input').width).toBeCloseTo(number() + 2, 1);
    expect(number()).toBeLessThan(width + 40);
  });

  // [width of the sheet inside, text in percent]
  for (const [width, percent] of [
    [358, 200],
    [288, 100],
    [288, 200],
  ]) {
    it(`stays within ${width} at ${percent} % text`, async () => {
      host.width.set(width);
      document.documentElement.style.fontSize = `${percent}%`;
      await render();
      const place = box('app-stepper');
      const [less, more] = keys().map((key) => key.getBoundingClientRect());

      // The number grows with the text, but never into the keys.
      expect(box('.number-line').left).toBeGreaterThanOrEqual(less.right);
      expect(box('.number-line').right).toBeLessThanOrEqual(more.left);
      expect(place.width).toBe(width);
      expect(find('app-stepper').scrollWidth).toBeLessThanOrEqual(width);
      expect(parseFloat(getComputedStyle(field()).fontSize)).toBeGreaterThan(
        47,
      );
    });
  }

  it('lets name and source use the gap beside the keys, 4 on either side', async () => {
    host.width.set(288);
    host.source.set('Je Bohne · P1, seit dem letzten Bezug mit dieser Mühle');
    await render();
    const [less, more] = keys().map((key) => key.getBoundingClientRect());

    expect(box('.source').height).toBeGreaterThan(30);
    expect(box('.source').left).toBeCloseTo(less.right + 4, 0);
    expect(box('.source').right).toBeCloseTo(more.left - 4, 0);
  });

  it('hyphenates a long word of its name only where it has no line to itself', async () => {
    const breaks = () =>
      ['.name', '.source'].map((part) => getComputedStyle(find(part)).hyphens);
    expect(breaks()).toEqual(['manual', 'manual']);

    host.width.set(288);
    document.documentElement.style.fontSize = '200%';
    await render();
    expect(breaks()).toEqual(['auto', 'auto']);
  });

  it('begins with − at the other side from right to left, the number still before its unit', async () => {
    host.dir.set('rtl');
    await render();
    const [less, more] = keys().map((key) => key.getBoundingClientRect());

    expect(less.left).toBeGreaterThan(more.left);
    expect(box('.unit').left).toBeGreaterThan(
      field().getBoundingClientRect().left,
    );
  });

  it('shows "–" for a value that is not set', async () => {
    host.weight.set(null);
    await render();
    expect(field().value).toBe('');
    expect(field().placeholder).toBe('–');
    expect(field().getBoundingClientRect().width).toBeGreaterThan(10);
    expect(element().querySelector('.unit')).toBeNull();

    keys()[1].click();
    await render();
    expect(field().value).toBe('36,0');
    expect(find('.unit').textContent).toBe('g');
  });

  // iOS leaves the focus in the field when a key is tapped, so no change of the
  // field comes before the step.
  for (const { was, typed, key, value, shown } of [
    { was: 36, typed: '40', key: 1, value: 40.5, shown: '40,5' },
    { was: 36, typed: '40', key: 0, value: 39.5, shown: '39,5' },
    { was: 40.5, typed: '40', key: 1, value: 40.5, shown: '40,5' },
    { was: 200, typed: '40', key: 1, value: 40.5, shown: '40,5' },
    { was: 36, typed: '400', key: 1, value: 200, shown: '200,0' },
    { was: 36, typed: 'viel', key: 1, value: 36.5, shown: '36,5' },
    { was: 50, typed: '', key: 1, value: 36, shown: '36,0' },
    { was: null, typed: '40', key: 1, value: 40.5, shown: '40,5' },
  ]) {
    it(`steps from "${typed}" that is still being typed over ${was} to ${value}`, async () => {
      host.weight.set(was);
      await render();
      field().value = typed;
      field().dispatchEvent(new Event('input'));
      await render();
      keys()[key].click();
      await render();

      expect(host.weight()).toBe(value);
      expect(field().value).toBe(shown);
      expect(host.heard.at(-1)).toBe(
        `Stopp bei Gewicht ${String(value).replace('.', ',')} Gramm`,
      );

      keys()[0].click();
      await render();
      expect(host.weight()).toBe(value - 0.5);
    });
  }

  it('has room for the word where it is switched off', async () => {
    host.off.set(true);
    await render();

    expect(field().value).toBe('ausgeschaltet');
    expect(field().scrollWidth).toBeLessThanOrEqual(field().clientWidth);
    expect(element().querySelector('.unit')).toBeNull();
  });

  it('rolls the digits a key changes, in place of the number', async () => {
    const rolling = () =>
      [...element().querySelectorAll('.rolling .digit:not(.still)')].map(
        (digit) => digit.textContent,
      );
    installFakeClock();
    keys()[1].click();
    fixture.detectChanges();
    await advance(0);

    expect(rolling()).toEqual(['05']);
    expect(getComputedStyle(field()).color).toBe('rgba(0, 0, 0, 0)');
    expect(box('app-digit-roll').left).toBe(box('input').left);
    expect(box('app-digit-roll').width).toBeCloseTo(box('input').width - 2, 1);

    await advance(400);
    fixture.detectChanges();
    expect(rolling()).toEqual([]);
    expect(getComputedStyle(field()).color).not.toBe('rgba(0, 0, 0, 0)');

    // A number that is typed stands there at once.
    field().value = '40';
    field().dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await advance(0);
    expect(field().value).toBe('40,0');
    expect(rolling()).toEqual([]);

    // From one still being typed only the step rolls.
    field().value = '41';
    field().dispatchEvent(new Event('input'));
    keys()[0].click();
    fixture.detectChanges();
    await advance(0);
    expect(field().value).toBe('40,5');
    expect(rolling()).toEqual(['10', '05']);
    await advance(400);
    uninstallFakeClock();
  });

  it('goes on while a key is held down, to the end and no further', async () => {
    host.weight.set(198.5);
    await render();
    installFakeClock();
    keys()[1].dispatchEvent(
      new PointerEvent('pointerdown', { isPrimary: true, button: 0 }),
    );
    await advance(420);
    expect(host.weight()).toBe(199);
    await advance(2000);
    expect(host.weight()).toBe(200);
    expect(host.heard.at(-1)).toBe('Stopp bei Gewicht 200 Gramm');
    expect(host.heard.length).toBe(3);

    keys()[1].dispatchEvent(new PointerEvent('pointerup'));
    await advance(0);
    uninstallFakeClock();
  });

  it('goes on while a key is held down also in a row, where its scale is long', async () => {
    host.big.set(false);
    host.holds.set(true);
    host.weight.set(198);
    await render();
    installFakeClock();
    keys()[1].dispatchEvent(
      new PointerEvent('pointerdown', { isPrimary: true, button: 0 }),
    );
    await advance(2000);
    keys()[1].dispatchEvent(new PointerEvent('pointerup'));
    await advance(0);
    uninstallFakeClock();

    expect(host.weight()).toBe(200);
  });

  it('is the stepper of every other place without it', async () => {
    host.big.set(false);
    await render();

    expect(
      element().querySelector('.name, .source, app-digit-roll'),
    ).toBeNull();
    expect(box('app-stepper').width).toBeLessThan(358);
    expect(field().hasAttribute('id')).toBeFalse();
    installFakeClock();
    keys()[1].dispatchEvent(
      new PointerEvent('pointerdown', { isPrimary: true, button: 0 }),
    );
    await advance(2000);
    expect(host.weight()).toBe(36);
    uninstallFakeClock();
  });
});

/** Seconds as a clock, e.g. when the first drip fell. */
const CLOCK: StepperNotation = {
  show: (seconds) =>
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
  say: (seconds) => `${seconds} Sekunden`,
  read: (text) => {
    const [, minutes = '0', seconds] =
      /^(?:(\d+):)?(\d{1,2})$/.exec(text.trim()) ?? [];
    return seconds === undefined ? undefined : 60 * +minutes + +seconds;
  },
};

@Component({
  imports: [StepperComponent],
  template: `<app-stepper
    big
    label="nach dem Start"
    [said]="said()"
    [notation]="clock"
    [min]="1"
    [max]="600"
    [value]="time() ?? 59"
    [unset]="time() === null"
    [start]="start()"
    [off]="off()"
    (valueChange)="time.set($event)"
    (announce)="heard.push($event)"
  />`,
})
class TimeHostComponent {
  protected readonly clock = CLOCK;
  public readonly said = signal<string | undefined>(undefined);
  public readonly time = signal<number | null>(59);
  public readonly start = signal<number | null>(null);
  public readonly off = signal<boolean | null>(null);
  public readonly heard: string[] = [];
}

describe('StepperComponent with a notation of its own', () => {
  let fixture: ComponentFixture<TimeHostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function field(): HTMLInputElement {
    return element().querySelector('input');
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function type(text: string): Promise<void> {
    field().value = text;
    field().dispatchEvent(new Event('change'));
    await render();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [TimeHostComponent],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      STEPPER: { VALUE_OFF: 'Aus' },
      A11Y: { STEPPER_INCREASE: '{{name}} {{value}}, erhöhen' },
    });
    translate.use('de');
    fixture = TestBed.createComponent(TimeHostComponent);
    await render();
  });

  it('shows and says a time, and steps it by a second', async () => {
    const more = element().querySelectorAll('button')[1];
    expect(field().value).toBe('0:59');
    expect(more.getAttribute('aria-label')).toBe(
      'nach dem Start 59 Sekunden, erhöhen',
    );

    more.click();
    await render();
    expect(field().value).toBe('1:00');
    expect(fixture.componentInstance.heard).toEqual([
      'nach dem Start 60 Sekunden',
    ]);
  });

  it('has another name for a screen reader, where the shown one goes on from a title', async () => {
    fixture.componentInstance.said.set('Erster Tropfen');
    await render();
    const more = element().querySelectorAll('button')[1];
    expect(more.ariaLabel).toBe('Erster Tropfen 59 Sekunden, erhöhen');
    expect(field().ariaLabel).toBe('Erster Tropfen');
    expect(element().querySelector('.name').textContent).toBe('nach dem Start');

    more.click();
    await render();
    expect(fixture.componentInstance.heard).toEqual([
      'Erster Tropfen 60 Sekunden',
    ]);
  });

  it('takes a time that is typed, within its bounds, on a keyboard with a colon', async () => {
    expect(field().inputMode).toBe('text');
    await type('1:07');
    expect(fixture.componentInstance.time()).toBe(67);

    await type('12:00');
    expect(fixture.componentInstance.time()).toBe(600);
    expect(field().value).toBe('10:00');
  });

  it('keeps its time for a text that is none', async () => {
    await type('bald');

    expect(fixture.componentInstance.time()).toBe(59);
    expect(field().value).toBe('0:59');
  });

  it('is not set after a typed 0, like a number', async () => {
    fixture.componentInstance.start.set(6);
    await render();
    await type('0:00');

    expect(fixture.componentInstance.time()).toBeNull();
    expect(field().value).toBe('');
  });

  for (const typed of ['aus', '0:00']) {
    it(`is switched off by "${typed}", like a number`, async () => {
      fixture.componentInstance.off.set(false);
      await render();
      await type(typed);

      expect(fixture.componentInstance.time()).toBeNull();
      expect(field().value).toBe('Aus');
    });
  }
});
