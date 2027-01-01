import { Component, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { ActiveChip, ActiveChipsComponent } from '../active-chips.component';

@Component({
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: '',
})
class TokensComponent {}

describe('ActiveChipsComponent', () => {
  let fixture: ComponentFixture<ActiveChipsComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function chips(): HTMLButtonElement[] {
    return [...element().querySelectorAll<HTMLButtonElement>('.chip')];
  }

  function reset(): HTMLButtonElement | null {
    return element().querySelector('.reset');
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function show(shown: ActiveChip[]): Promise<void> {
    fixture.componentRef.setInput('chips', shown);
    await settle();
  }

  const three: ActiveChip[] = [
    { key: 'state:favourite', label: 'Favoriten' },
    { key: 'roaster:a', label: 'Äthiopien' },
    { key: 'roaster:b', label: 'Kenia' },
  ];

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      LIST_LIMITS: 'Eingrenzungen',
      LIST_LIMIT_REMOVE: '{{name}}, Filter entfernen',
      LIST_FILTER_RESET_ALL: 'Filter zurücksetzen',
    });
    translate.use('de');
    fixture = TestBed.createComponent(ActiveChipsComponent);
    fixture.componentRef.setInput('chips', [{ key: 'show', label: 'Archiv' }]);
    fixture.componentRef.setInput('status', '4 von 11 Zubereitungen');
    await settle();
  });

  afterEach(() => element().remove());

  it('shows a chip for each limit, which removes it, and the count', () => {
    const group = element().querySelector('[role="group"]');
    expect(group.getAttribute('aria-label')).toBe('Eingrenzungen');
    const chip = group.querySelector('button');
    expect(chip.textContent.trim()).toBe('Archiv');
    expect(chip.getAttribute('aria-label')).toBe('Archiv, Filter entfernen');
    expect(element().querySelector('.status').textContent).toBe(
      '4 von 11 Zubereitungen',
    );

    const removed: string[] = [];
    fixture.componentInstance.removed.subscribe((key) => removed.push(key));
    chip.click();
    expect(removed).toEqual(['show']);
  });

  it('shows only the count while a search alone narrows the list', async () => {
    await show([]);
    expect(element().querySelector('[role="group"]')).toBeNull();
    expect(element().querySelector('.status').textContent).toBe(
      '4 von 11 Zubereitungen',
    );
  });

  it('offers "Reset filters" after the count from two chips on', async () => {
    expect(reset()).toBeNull();
    await show(three);
    expect(element().querySelector('[role="group"]').contains(reset())).toBe(
      false,
    );
    expect(reset().previousElementSibling).toBe(
      element().querySelector('.status'),
    );
    expect(reset().textContent.trim()).toBe('Filter zurücksetzen');

    let cleared = 0;
    fixture.componentInstance.cleared.subscribe(() => cleared++);
    reset().click();
    expect(cleared).toBe(1);
  });

  it('offers "Reset filters" beside one chip where the list asks for it', async () => {
    fixture.componentRef.setInput('resetWithOne', true);
    await settle();
    expect(reset()?.textContent.trim()).toBe('Filter zurücksetzen');
  });

  it('leaves "Reset filters" to the page where that has a button for it', async () => {
    await show(three);
    expect(reset()).not.toBeNull();

    fixture.componentRef.setInput('resetElsewhere', true);
    await settle();
    expect(reset()).toBeNull();
  });

  for (const width of [390, 320]) {
    for (const count of [2, 3]) {
      it(`keeps "Reset filters" in sight at ${width} with ${count} chips, at the end of its line`, async () => {
        TestBed.createComponent(TokensComponent);
        document.body.appendChild(element());
        element().style.width = `${width}px`;
        await show(three.slice(0, count));
        const box = (part: Element) => part.getBoundingClientRect();
        const end = box(element()).right - 16;

        expect(box(reset()).right).toBe(end);
        expect(box(reset()).height).toBe(44);
        expect(box(reset()).top).toBeGreaterThan(box(chips()[0]).bottom);
      });
    }
  }

  it('wraps "Reset filters" rather than cutting it off where it is wider than the screen', async () => {
    TestBed.createComponent(TokensComponent);
    document.body.appendChild(element());
    element().style.width = '120px';
    await show(three);
    expect(reset().scrollWidth).toBe(reset().clientWidth);
    expect(reset().getBoundingClientRect().left).toBeGreaterThanOrEqual(
      element().getBoundingClientRect().left + 16,
    );
  });

  it('keeps the chips at the top and the count 8 below them at large text', async () => {
    TestBed.createComponent(TokensComponent);
    document.documentElement.style.fontSize = '200%';
    document.body.appendChild(element());
    element().style.width = '320px';
    await show(three);
    const box = (part: Element) => part.getBoundingClientRect();

    expect(box(chips()[0]).top).toBe(box(element()).top);
    expect(box(element().querySelector('.status')).top).toBeCloseTo(
      box(chips()[0]).bottom + 8,
      0,
    );
    document.documentElement.style.fontSize = '';
  });

  it('has chips of 44 with the count beside them, or below where there is no room', async () => {
    TestBed.createComponent(TokensComponent);
    document.body.appendChild(element());
    element().style.width = '390px';
    await settle();
    const count = element().querySelector('.status');
    const box = (part: Element) => part.getBoundingClientRect();
    const words = () => box(count).left;

    expect(box(chips()[0]).height).toBe(44);
    expect(getComputedStyle(chips()[0]).fontSize).toBe('15px');
    expect(words() - box(chips()[0]).right).toBe(12);
    expect(box(count).top).toBeGreaterThan(box(chips()[0]).top);
    expect(box(count).bottom).toBeLessThan(box(chips()[0]).bottom);

    await show(three);
    expect(words()).toBe(box(chips()[0]).left);
    // In the middle of its line of 32, which the button reaches beyond by 6.
    expect(box(count).top + box(count).height / 2).toBeCloseTo(
      box(chips()[0]).bottom + 8 + 16,
      0,
    );
  });

  it('keeps one line that scrolls and fades out where it runs on', async () => {
    document.body.appendChild(element());
    element().style.display = 'block';
    element().style.width = '160px';
    await show(three);
    const line = element().querySelector<HTMLElement>('[role="group"]');
    expect(getComputedStyle(line).flexWrap).toBe('nowrap');
    expect(line.scrollWidth).toBeGreaterThan(line.clientWidth);
    expect(line.classList).toContain('more');
    const tops = chips().map((chip) => chip.getBoundingClientRect().top);
    expect(new Set(tops).size).toBe(1);

    line.scrollLeft = line.scrollWidth;
    line.dispatchEvent(new Event('scroll'));
    await settle();
    expect(line.classList).not.toContain('more');

    element().style.width = '2000px';
    await show([three[0]]);
    expect(line.classList).not.toContain('more');
  });

  it('brings a chip reached by the keyboard into view', async () => {
    await show(three);
    const reveal = spyOn(chips()[2], 'scrollIntoView');
    chips()[2].dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(reveal).toHaveBeenCalledWith({
      block: 'nearest',
      inline: 'nearest',
    });
  });

  it('moves the focus to the next chip once one has gone, else the one before', async () => {
    document.body.appendChild(element());
    await show(three);
    chips()[1].click();
    await show([three[0], three[2]]);
    expect(document.activeElement).toBe(chips()[1]);
    expect(chips()[1].textContent.trim()).toBe('Kenia');

    chips()[1].click();
    await show([three[0]]);
    expect(document.activeElement).toBe(chips()[0]);
  });

  it('leaves the focus while a removal did not take', async () => {
    document.body.appendChild(element());
    await show(three);
    const before = document.activeElement;
    chips()[1].click();
    await show([...three]);
    expect(document.activeElement).toBe(before);
  });
});
