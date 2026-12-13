import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { FilterLineComponent } from '../filter-line.component';

describe('FilterLineComponent', () => {
  let fixture: ComponentFixture<FilterLineComponent>;

  function buttons(): HTMLButtonElement[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ];
  }

  async function show(filters: string, status: string): Promise<void> {
    fixture.componentRef.setInput('filters', filters);
    fixture.componentRef.setInput('status', status);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(FilterLineComponent);
  });

  it('is one line that opens the sheet and a reset beside it', async () => {
    let opened = 0;
    let reset = 0;
    fixture.componentInstance.opened.subscribe(() => opened++);
    fixture.componentInstance.cleared.subscribe(() => reset++);
    await show('3 filters', '4 of 312 beans');

    const [line, cross] = buttons();
    // Said in one piece, without a pause before the comma; shown with a dot.
    expect(line.querySelector('.visually-hidden')?.textContent).toBe(
      '3 filters, 4 of 312 beans',
    );
    expect(
      line
        .querySelector('[aria-hidden="true"]')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim(),
    ).toBe('3 filters · 4 of 312 beans');
    expect(line.getAttribute('aria-haspopup')).toBe('dialog');
    expect(cross.getAttribute('aria-label')).toBe('LIST_FILTER_RESET_ALL');
    line.click();
    cross.click();
    expect([opened, reset]).toEqual([1, 1]);
  });

  it('only counts while a search alone narrows the list', async () => {
    await show('', '4 of 312 beans');

    expect(buttons().length).toBe(1);
    expect(buttons()[0].textContent?.trim()).toBe('4 of 312 beans');
  });
});
