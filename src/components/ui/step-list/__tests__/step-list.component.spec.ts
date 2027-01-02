import {
  Component,
  provideZonelessChangeDetection,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { StepListComponent, StepRow } from '../step-list.component';

/** The list in a card of 358, with the tokens of the app. */
@Component({
  imports: [StepListComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<div
    [dir]="dir()"
    [style.width.px]="width()"
    style="font-family: var(--bq-font-family-brand); hyphens: auto"
  >
    <app-step-list [steps]="steps()" [label]="label()" />
  </div>`,
})
class HostComponent {
  public readonly steps = signal<readonly StepRow[]>([]);
  public readonly label = signal<string | null>(null);
  public readonly width = signal(358);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
}

const WAITING: StepRow = { key: 'SAVE', state: 'waiting', stateKey: 'WAITS' };
const RUNNING: StepRow = { key: 'LOAD', state: 'running', stateKey: 'RUNS' };
const DONE: StepRow = { key: 'READ', state: 'done', stateKey: 'DONE' };
const FAILED: StepRow = { key: 'COPY', state: 'failed', stateKey: 'FAILED' };
const NOT_RUN: StepRow = { key: 'CHECK', state: 'notRun', stateKey: 'NOT_RUN' };

describe('StepListComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideZonelessChangeDetection(), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      READ: 'Lesen',
      LOAD: 'Fotos und Graphen übernehmen',
      SAVE: 'Sichern',
      COPY: 'Kopieren',
      CHECK: 'Prüfen',
      DONE: 'Fertig',
      RUNS: 'Läuft …',
      WAITS: 'Wartet',
      FAILED: 'Fehlgeschlagen',
      NOT_RUN: 'Nicht ausgeführt',
    });
    translate.use('de');
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
  });

  afterEach(() => {
    (fixture.nativeElement as HTMLElement).remove();
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  async function show(...steps: StepRow[]): Promise<HTMLElement[]> {
    fixture.componentInstance.steps.set(steps);
    fixture.detectChanges();
    await fixture.whenStable();
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('li'),
    ] as HTMLElement[];
  }

  function words(row: HTMLElement): string {
    return row.textContent.replace(/\s+/g, ' ').trim();
  }

  function weight(element: Element): number {
    return Number(getComputedStyle(element).fontWeight);
  }

  // [step, its sign, whether its name and its state stand out, what is read]
  const looks: [StepRow, string, boolean, boolean, string][] = [
    [WAITING, 'ellipse-outline', false, false, 'Sichern Wartet'],
    [DONE, 'checkmark-circle-outline', false, false, 'Lesen Fertig'],
    [FAILED, 'warning-outline', true, true, 'Kopieren Fehlgeschlagen'],
    [NOT_RUN, 'remove-outline', false, false, 'Prüfen Nicht ausgeführt'],
  ];
  for (const [step, icon, strongName, strongState, said] of looks) {
    it(`shows a step "${step.state}" by the sign ${icon} and its word`, async () => {
      const [row] = await show(step);

      const sign = row.querySelector('ion-icon');
      expect(sign.getAttribute('name')).toBe(icon);
      expect(sign.getAttribute('aria-hidden')).toBe('true');
      expect(row.querySelector('app-busy-mark')).toBeNull();
      expect(words(row)).toBe(said);
      expect(weight(row.querySelector('.step')) >= 600).toBe(strongName);
      expect(weight(row.querySelector('.state')) >= 600).toBe(strongState);
    });
  }

  it('shows a step "running" by the turning bean, its name and word strong', async () => {
    const [row] = await show(RUNNING);

    expect(row.querySelector('app-busy-mark')).not.toBeNull();
    expect(words(row)).toBe('Fotos und Graphen übernehmen Läuft …');
    expect(weight(row.querySelector('.step'))).toBe(650);
    expect(weight(row.querySelector('.state'))).toBe(600);
  });

  it('has rows of 52 with the state at their end, a line between them', async () => {
    const [first, second] = await show(DONE, WAITING);

    expect(first.offsetHeight).toBe(52);
    expect(second.offsetHeight).toBe(52);
    const place = (row: HTMLElement, part: string) =>
      row.querySelector(part).getBoundingClientRect();
    const end = first.getBoundingClientRect().right - 16;
    expect(place(first, '.state').right).toBeCloseTo(end, 0);
    expect(place(second, '.state').right).toBeCloseTo(end, 0);
    expect(place(first, '.step').left).toBe(place(second, '.step').left);
    expect(getComputedStyle(first).borderTopWidth).toBe('0px');
    expect(getComputedStyle(second).borderTopWidth).toBe('1px');
  });

  it('leaves no empty place for a state without a word', async () => {
    const [row] = await show({ ...WAITING, stateKey: '' });

    expect(row.querySelector('.state')).toBeNull();
    expect(words(row)).toBe('Sichern');
  });

  it('shows how far a running step is, in the numbers of the language and as a bar', async () => {
    const [row] = await show({
      ...RUNNING,
      count: { done: 12480, total: 31206 },
    });

    expect(words(row)).toBe(
      'Fotos und Graphen übernehmen Läuft … 12.480 / 31.206',
    );
    const bar = row.querySelector<HTMLElement>('app-rest-bar');
    expect(Number(bar.style.getPropertyValue('--bq-rest'))).toBeCloseTo(0.4, 2);

    await show({ ...RUNNING, count: { done: 31206, total: 31206 } });
    expect(bar.style.getPropertyValue('--bq-rest')).toBe('1');
  });

  it('counts only in the running step, and only what is known', async () => {
    const count = { done: 2, total: 5 };
    const rows = await show(
      { ...DONE, count },
      { ...WAITING, count },
      { ...RUNNING, count: { done: 0, total: 0 } },
    );

    expect(rows.map(words)).toEqual([
      'Lesen Fertig',
      'Sichern Wartet',
      'Fotos und Graphen übernehmen Läuft …',
    ]);
    expect(rows.some((row) => row.querySelector('app-rest-bar'))).toBeFalse();
  });

  it('puts what a step found strong below its name', async () => {
    const [row] = await show({ ...DONE, detail: '9 bar · 93 °C' });

    const detail = row.querySelector('.detail');
    expect(words(row)).toBe('Lesen Fertig 9 bar · 93 °C');
    expect(weight(detail)).toBe(600);
    const [name, found] = [row.querySelector('.step'), detail].map((part) =>
      part.getBoundingClientRect(),
    );
    expect(found.top).toBeGreaterThanOrEqual(name.bottom);
    expect(found.left).toBe(name.left);
  });

  it('keeps the order of a value and its unit from right to left', async () => {
    fixture.componentInstance.dir.set('rtl');
    const [row] = await show({ ...DONE, detail: '0.0 bar' });

    const detail = row.querySelector('.detail');
    const text = document
      .createTreeWalker(detail, NodeFilter.SHOW_TEXT)
      .nextNode();
    const place = (from: number, to: number) => {
      const range = document.createRange();
      range.setStart(text, from);
      range.setEnd(text, to);
      return range.getBoundingClientRect();
    };
    expect(place(0, 3).right).toBeLessThanOrEqual(place(4, 7).left);
    // Below the name, from the start of the line on.
    expect(place(4, 7).right).toBeCloseTo(
      row.querySelector('.step').getBoundingClientRect().right,
      0,
    );
  });

  /** Whether the state stands below the name, at the start of the line. */
  function isBelow(row: HTMLElement): boolean {
    const [name, state] = ['.step', '.state'].map((part) =>
      row.querySelector(part).getBoundingClientRect(),
    );
    return state.top >= name.bottom && state.left === name.left;
  }

  it('puts the state below the name where both find no room side by side', async () => {
    const [wide] = await show({ ...NOT_RUN, key: 'LOAD' });
    expect(isBelow(wide)).toBeFalse();

    fixture.componentInstance.width.set(220);
    const [narrow] = await show({ ...NOT_RUN, key: 'LOAD' });
    expect(isBelow(narrow)).toBeTrue();
  });

  it('puts the state below the name at large text and cuts nothing', async () => {
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    fixture.componentInstance.width.set(288);
    const rows = await show(
      { ...RUNNING, count: { done: 12480, total: 31206 } },
      FAILED,
      { ...DONE, detail: '9 bar · 93 °C' },
    );

    expect(rows.map(isBelow)).toEqual([true, true, true]);
    for (const row of rows) {
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    }
  });

  it('is named where no heading names it', async () => {
    await show(DONE);
    const list = (fixture.nativeElement as HTMLElement).querySelector('ol');
    expect(list.hasAttribute('aria-label')).toBeFalse();
    // Without its markers WebKit would not take it for a list.
    expect(list.getAttribute('role')).toBe('list');

    fixture.componentInstance.label.set('Schritte');
    await show(DONE);
    expect(list.getAttribute('aria-label')).toBe('Schritte');
  });

  it('keeps room for the highest of the details it may find, so nothing below moves as one comes', async () => {
    const host = fixture.componentInstance;
    const details = [
      '0.0 bar',
      'Ist sie an und im selben WLAN wie dieses Telefon?',
    ];
    const row = () =>
      (fixture.nativeElement as HTMLElement)
        .querySelector('li')
        .getBoundingClientRect().height;
    host.width.set(220);
    host.steps.set([{ ...RUNNING, key: 'READ', details }]);
    await fixture.whenStable();
    // Until they are there, the widths and so the lines are those of another font.
    await document.fonts.ready;
    const before = row();
    for (const detail of details) {
      host.steps.set([{ ...DONE, detail, details }]);
      await fixture.whenStable();
      await document.fonts.ready;
      expect(Math.abs(row() - before)).toBeLessThanOrEqual(1);
    }
  });
});
