import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { SegmentComponent } from '../segment.component';

describe('SegmentComponent', () => {
  let fixture: ComponentFixture<SegmentComponent<string>>;
  let chosen: (string | null)[];

  function options(): HTMLButtonElement[] {
    return [
      ...(
        fixture.nativeElement as HTMLElement
      ).querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ];
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    chosen = [];
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.inject(TranslateService).setTranslation('en', {
      CATEGORY: 'Roast category',
      FILTER: 'Filter',
      ESPRESSO: 'Espresso',
      OMNI: 'Omni',
      OMNI_HINT: 'Omni: for filter and espresso',
    });
    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(SegmentComponent<string>);
    fixture.componentRef.setInput('label', 'CATEGORY');
    fixture.componentRef.setInput('options', [
      { value: 'filter', label: 'FILTER' },
      { value: 'espresso', label: 'ESPRESSO' },
      { value: 'omni', label: 'OMNI', hint: 'OMNI_HINT' },
    ]);
    fixture.componentInstance.value.subscribe((value) => chosen.push(value));
    document.body.append(fixture.nativeElement as HTMLElement);
    await render();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('is a named radio group with nothing chosen; Tab reaches the first option', () => {
    const group = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="radiogroup"]',
    );

    expect(group?.getAttribute('aria-label')).toBe('Roast category');
    expect(options().map((option) => option.textContent?.trim())).toEqual([
      'Filter',
      'Espresso',
      'Omni',
    ]);
    expect(
      options().map((option) => option.getAttribute('aria-checked')),
    ).toEqual(['false', 'false', 'false']);
    expect(options().map((option) => option.tabIndex)).toEqual([0, -1, -1]);
  });

  it('has a name that says what is chosen for, where that differs', async () => {
    TestBed.inject(TranslateService).setTranslation(
      'en',
      { UNIT_OF: 'Unit of {{field}}' },
      true,
    );
    fixture.componentRef.setInput('label', 'UNIT_OF');
    fixture.componentRef.setInput('labelParams', { field: 'water' });
    await render();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
        '[role="radiogroup"]',
      ).ariaLabel,
    ).toBe('Unit of water');
  });

  it('chooses with a tap and keeps the choice on a second tap', async () => {
    options()[1].click();
    await render();
    options()[1].click();
    await render();

    expect(chosen).toEqual(['espresso']);
    expect(options()[1].getAttribute('aria-checked')).toBe('true');
    expect(options().map((option) => option.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('takes the choice back with a second tap where none is allowed', async () => {
    fixture.componentRef.setInput('deselectable', true);
    options()[0].click();
    await render();
    options()[0].click();
    await render();

    expect(chosen).toEqual(['filter', null]);
    expect(options()[0].getAttribute('aria-checked')).toBe('false');
  });

  it('chooses a neighbour with the arrow keys and moves the focus there', async () => {
    fixture.componentRef.setInput('value', 'espresso');
    await render();
    options()[1].focus();
    options()[1].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    await render();

    expect(chosen).toEqual(['omni']);
    expect(document.activeElement).toBe(options()[2]);
  });

  it('explains the chosen option below it', async () => {
    fixture.componentRef.setInput('value', 'omni');
    await render();
    const hint = (fixture.nativeElement as HTMLElement).querySelector('.hint');

    expect(hint?.textContent).toBe('Omni: for filter and espresso');
    expect(options()[2].getAttribute('aria-describedby')).toBe(hint?.id);
    expect(options()[0].getAttribute('aria-describedby')).toBeNull();
  });

  it('stands the options below each other where they do not fit', async () => {
    const element = fixture.nativeElement as HTMLElement;
    const track = element.querySelector('.track');
    expect(track.classList).not.toContain('stacked');

    element.style.display = 'block';
    element.style.width = '120px';
    await new Promise((done) => requestAnimationFrame(done));
    await new Promise((done) => requestAnimationFrame(done));
    await new Promise((done) => requestAnimationFrame(done));

    expect(track.classList).toContain('stacked');
  });

  it('stands the options below each other at large text, though they fit', async () => {
    const element = fixture.nativeElement as HTMLElement;
    element.style.display = 'block';
    element.style.fontSize = '32px';
    element.style.width = '2000px';
    for (let frame = 0; frame < 3; frame++) {
      await new Promise((done) => requestAnimationFrame(done));
    }

    expect(element.querySelector('.track')?.classList).toContain('stacked');
  });

  describe('filled', () => {
    const frames = async () => {
      for (let frame = 0; frame < 3; frame++) {
        await new Promise((done) => requestAnimationFrame(done));
      }
    };
    const element = () => fixture.nativeElement as HTMLElement;
    const box = (option: Element) => option.getBoundingClientRect();

    beforeEach(async () => {
      Object.assign(element().style, { display: 'block', width: '358px' });
      // Of the colours of the app, which a test does not load.
      element().style.setProperty('--bq-text-primary', 'rgb(33, 25, 20)');
      fixture.componentRef.setInput('filled', true);
      fixture.componentRef.setInput('value', 'espresso');
      await render();
      await frames();
    });

    it('has its options side by side as wide as its row, the chosen one filled', () => {
      const [first, chosenOne, last] = options();

      expect(box(element().querySelector('.track')).width).toBe(358);
      expect(box(first).width).toBeCloseTo(box(last).width, 0);
      expect(box(first).top).toBe(box(last).top);
      expect(
        [chosenOne, first].map(
          (option) => getComputedStyle(option).backgroundColor,
        ),
      ).toEqual(['rgb(33, 25, 20)', 'rgba(0, 0, 0, 0)']);
    });

    it('goes to two columns in the same frame where the words do not fit, also at large text only then', async () => {
      element().style.fontSize = '32px';
      element().style.width = '900px';
      await frames();
      expect(box(options()[2]).top).toBe(box(options()[0]).top);

      element().style.fontSize = '';
      element().style.width = '120px';
      await frames();
      const [first, second, third] = options().map(box);
      expect(second.top).toBe(first.top);
      expect(third.top).toBeGreaterThan(first.top);
      expect(third.left).toBe(first.left);
      expect(getComputedStyle(element().querySelector('.ring')).display).toBe(
        'none',
      );
    });

    it('has a line for each where a word is wider than half of the frame', async () => {
      element().style.width = '90px';
      await frames();

      const [first, second, third] = options().map(box);
      expect(second.top).toBeGreaterThanOrEqual(first.bottom);
      expect(third.top).toBeGreaterThanOrEqual(second.bottom);
      expect(second.width).toBe(first.width);
      for (const option of options()) {
        expect(option.scrollWidth).toBeLessThanOrEqual(option.clientWidth + 1);
      }

      element().style.width = '358px';
      await frames();
      expect(box(options()[2]).top).toBe(box(options()[0]).top);
    });
  });
});
