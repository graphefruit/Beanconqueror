import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { ActiveChip, ActiveChipsComponent } from '../active-chips.component';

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

  it('offers "Reset filters" at the end of the line from two chips on', async () => {
    expect(reset()).toBeNull();
    await show(three);
    const line = element().querySelector('[role="group"]');
    expect(line.lastElementChild).toBe(reset());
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

  it('wraps "Reset filters" rather than cutting it off where it is wider than the screen', async () => {
    document.body.appendChild(element());
    await show(three);
    const style = getComputedStyle(reset());
    expect(style.whiteSpace).toBe('normal');
    expect(parseFloat(style.maxWidth)).toBeLessThan(window.innerWidth);
    element().remove();
  });

  it('keeps one line that scrolls and fades out where it runs on', async () => {
    document.body.appendChild(element());
    element().style.display = 'block';
    element().style.width = '200px';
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
