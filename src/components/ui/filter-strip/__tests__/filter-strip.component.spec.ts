import { Component, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { FilterStripComponent } from '../filter-strip.component';

@Component({
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: '',
})
class TokensComponent {}

describe('FilterStripComponent', () => {
  let fixture: ComponentFixture<FilterStripComponent>;
  let chosen: string[];

  const element = () => fixture.nativeElement as HTMLElement;
  const chips = () => [...element().querySelectorAll('button')];
  const line = () => element().querySelector<HTMLElement>('.line');
  const words = () =>
    chips().map((chip) => chip.textContent.trim().replace(/\s+/g, ' '));
  const press = (key: string) =>
    (document.activeElement ?? chips()[0]).dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true }),
    );

  async function settle(): Promise<void> {
    refreshTextScale(document);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    chosen = [];
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', { LIST_FILTER_ALL: 'Alle' });
    translate.use('de');
    TestBed.createComponent(TokensComponent);
    fixture = TestBed.createComponent(FilterStripComponent);
    fixture.componentRef.setInput('label', 'Nach Art filtern');
    fixture.componentRef.setInput('options', [
      { value: 'pour', label: 'Handfilter', count: 21 },
      { value: 'immersion', label: 'Immersion', count: 7 },
      { value: 'espresso', label: 'Espresso', count: 12 },
      { value: 'pot', label: 'Kanne & Maschine', count: 8 },
    ]);
    fixture.componentInstance.value.subscribe((value) => chosen.push(value));
    element().style.width = '390px';
    document.body.append(element());
    await settle();
  });

  afterEach(() => {
    element().remove();
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  it('keeps the width of its chips while the counts change', () => {
    const digits = getComputedStyle(
      element().querySelector('.count'),
    ).fontVariantNumeric;
    expect(digits).toBe('tabular-nums');
  });

  it('has its words in the middle at large text, also where only the bolder ones would wrap', async () => {
    document.documentElement.style.fontSize = '200%';
    fixture.componentRef.setInput('options', [
      { value: 'machine', label: 'Sanremo YOU', count: 4 },
      { value: 'pour', label: 'V60', count: 2 },
    ]);
    await settle();
    const chip = chips()[1];
    // The text, not its element, which is as high as the chip.
    const text = document.createRange();
    text.selectNodeContents(chip.firstElementChild);
    const words = () => text.getBoundingClientRect();
    const { paddingInlineStart } = getComputedStyle(chip);
    // Just wide enough for the words that are shown.
    const around = 2 * parseFloat(paddingInlineStart) + 2;
    chip.style.width = `${Math.ceil(words().width) + around}px`;

    const box = chip.getBoundingClientRect();
    const middle = words().top + words().height / 2;
    expect(middle).toBeCloseTo(box.top + box.height / 2, 0);
  });

  it('is a named radio group of all and each group, with how many each holds', () => {
    const group = element().querySelector('[role="radiogroup"]');
    expect(group.getAttribute('aria-label')).toBe('Nach Art filtern');
    expect(words()).toEqual([
      'Alle 48',
      'Handfilter 21',
      'Immersion 7',
      'Espresso 12',
      'Kanne & Maschine 8',
    ]);
    // Their text is their name, the count with it.
    expect(chips().some((chip) => chip.hasAttribute('aria-label'))).toBeFalse();
    expect(chips().map((chip) => chip.getAttribute('aria-checked'))).toEqual([
      'true',
      'false',
      'false',
      'false',
      'false',
    ]);
  });

  it('chooses by tap, and by the arrow keys round its ends with the focus', async () => {
    chips()[3].click();
    await settle();
    expect(chips().map((chip) => chip.tabIndex)).toEqual([-1, -1, -1, 0, -1]);

    chips()[3].focus();
    press('ArrowRight');
    await settle();
    expect(document.activeElement).toBe(chips()[4]);
    press('ArrowRight');
    await settle();
    expect(document.activeElement).toBe(chips()[0]);
    expect(chosen).toEqual(['espresso', 'pot', '']);
  });

  it('keeps each chip where it is when another one is chosen', async () => {
    const places = () =>
      chips().map(
        (chip) =>
          [chip.offsetLeft, chip.getBoundingClientRect().width] as const,
      );
    const before = places();
    fixture.componentRef.setInput('value', 'pour');
    await settle();
    expect(places()).toEqual(before);
    expect(getComputedStyle(chips()[1]).fontWeight).toBe('600');
  });

  it('scrolls the chosen chip into the line', async () => {
    const box = (part: Element) => part.getBoundingClientRect();
    expect(box(chips()[4]).right).toBeGreaterThan(box(line()).right);

    fixture.componentRef.setInput('value', 'pot');
    await settle();
    expect(box(chips()[4]).right).toBeLessThanOrEqual(box(line()).right);
  });

  it('has chips of 44 in one line, which stays below the head', () => {
    const boxes = chips().map((chip) => chip.getBoundingClientRect());
    expect(new Set(boxes.map((box) => box.top)).size).toBe(1);
    expect(boxes[0].height).toBe(44);
    expect(boxes[0].left - element().getBoundingClientRect().left).toBe(16);
    expect(element().getBoundingClientRect().height).toBe(66);
    expect(getComputedStyle(element()).position).toBe('sticky');
  });

  it('wraps at large text, nothing cut off, and scrolls away with the page', async () => {
    document.documentElement.style.fontSize = '200%';
    element().style.width = '320px';
    await settle();

    expect(getComputedStyle(element()).position).toBe('static');
    expect(line().scrollWidth).toBe(line().clientWidth);
    for (const chip of chips()) {
      const box = chip.getBoundingClientRect();
      expect(box.right).toBeLessThanOrEqual(
        element().getBoundingClientRect().right - 16,
      );
      expect(chip.scrollWidth).toBeLessThanOrEqual(chip.clientWidth);
    }
  });
});
