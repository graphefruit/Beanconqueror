import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { StepListComponent, StepRow } from '../step-list.component';

const STEPS: StepRow[] = [
  { key: 'READ', state: 'done', stateKey: 'DONE' },
  {
    key: 'LOAD',
    state: 'running',
    stateKey: 'RUNNING',
    detail: '9 bar',
    count: { done: 2, total: 5 },
  },
  { key: 'SAVE', state: 'waiting', stateKey: '' },
  { key: 'COPY', state: 'failed', stateKey: 'FAILED' },
];

describe('StepListComponent', () => {
  let fixture: ComponentFixture<StepListComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      READ: 'Read',
      LOAD: 'Load',
      SAVE: 'Save',
      COPY: 'Copy',
      DONE: 'Done',
      RUNNING: 'Running',
      FAILED: 'Failed',
    });
    translate.use('en');
  });

  afterEach(() => fixture?.destroy());

  async function show(
    look: 'stacked' | 'icons' | 'row',
    label: string | null = null,
  ): Promise<HTMLElement> {
    fixture = TestBed.createComponent(StepListComponent);
    fixture.componentRef.setInput('steps', STEPS);
    fixture.componentRef.setInput('look', look);
    fixture.componentRef.setInput('label', label);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function rows(element: HTMLElement): string[] {
    return [...element.querySelectorAll('li')].map((item) =>
      (item.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
  }

  it('stacks the state below the name, with the count of a running step', async () => {
    const element = await show('stacked');

    expect(element.classList).toContain('look-stacked');
    expect(rows(element)).toEqual([
      'Read Done',
      'Load Running · 2 / 5',
      'Save',
      'Copy Failed',
    ]);
    expect(element.querySelector('.state.failed')?.textContent?.trim()).toBe(
      'Failed',
    );
    expect(element.querySelector('ol')?.hasAttribute('aria-label')).toBeFalse();
  });

  it('shows a symbol per state and says the state to screen readers only', async () => {
    const element = await show('icons', 'Steps of the test');

    expect(element.querySelector('ol')?.getAttribute('aria-label')).toBe(
      'Steps of the test',
    );
    expect(rows(element)).toEqual([
      'Read , Done',
      'Load · 9 bar, Running',
      'Save',
      'Copy , Failed',
    ]);
    expect(element.querySelectorAll('ion-spinner').length).toBe(1);
    expect(
      [...element.querySelectorAll('ion-icon')].map((icon) =>
        icon.getAttribute('name'),
      ),
    ).toEqual(['checkmark-outline', 'ellipse-outline', 'warning-outline']);
    expect(
      element.querySelectorAll('ion-icon[aria-hidden="true"]').length,
    ).toBe(3);
  });

  it('puts the state at the end of the line, the running one marked', async () => {
    const element = await show('row');

    expect(rows(element)).toEqual([
      'Read Done',
      'Load Running · 2 / 5',
      'Save',
      'Copy Failed',
    ]);
    expect(
      element
        .querySelector('.state.running')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim(),
    ).toBe('Running · 2 / 5');
  });
});
