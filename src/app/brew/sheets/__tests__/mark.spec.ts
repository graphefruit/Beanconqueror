import { TestBed, type ComponentFixture } from '@angular/core/testing';

import type { ClockTime } from '../../../../brew-session/rules/timer-status';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { buttonsIn, tap } from '../../../../test-utils/tap';
import { OpenedForm } from '../../brew-form/__tests__/opened-form';
import { BrewFormChart } from '../../brew-form/brew-form-chart';
import { BrewFormSheets } from '../../brew-form/brew-form-sheets';
import { BrewNewPage } from '../../brew-form/brew-new.page';
import { MarkSheetComponent, type MarkControls } from '../mark-sheet.component';

const at = (seconds: number, milliseconds = 0): ClockTime => ({
  seconds,
  milliseconds,
});

describe('the sheet of a mark', () => {
  let form: OpenedForm<BrewNewPage>;
  let sheet: ComponentFixture<MarkSheetComponent>;
  let heard: string[];

  beforeEach(async () => {
    runFramesAtOnce();
    form = new OpenedForm(BrewNewPage, {
      loadSpecificLastPreparation: { config: { uuid: 'espresso' } },
    });
    heard = [];
    spyOn(TestBed.inject(Announcer), 'announce').and.callFake((text) => {
      heard.push(text);
      return true;
    });
    await form.filled();
    form.session.start();
    form.session.measured.set({ firstDrip: at(6), bloom: at(3) });
    form.session.clock.set(at(24));
  });

  afterEach(() => {
    sheet?.destroy();
    form.close();
  });

  const open = async (
    field: 'coffee_first_drip_time' | 'coffee_blooming_time',
  ): Promise<void> => {
    void form.get(BrewFormSheets).open('mark', { field });
    const { componentProps } = await form.questions.nextSheet();
    const { controls } = componentProps as { controls: MarkControls };
    sheet = TestBed.createComponent(MarkSheetComponent);
    sheet.componentRef.setInput('controls', controls);
    document.body.append(element());
    await sheet.whenStable();
  };
  const element = () => sheet.nativeElement as HTMLElement;
  const field = () => element().querySelector('input');
  const names = () => buttonsIn(element()).map(({ name }) => name);
  const press = async (name: string) => {
    tap(element(), name);
    await sheet.whenStable();
  };
  /** Where the mark stands in the chart by now. */
  const marked = () =>
    form
      .get(BrewFormChart)
      .marks()
      .map(({ label, figure }) => `${label} ${figure}`);

  it('is named as the mark is in the bar and in the chart', async () => {
    await open('coffee_first_drip_time');
    expect(element().querySelector('h1').textContent).toBe('First drip');
    expect(form.questions.sheets[0].htmlAttributes['aria-label']).toBe(
      'First drip',
    );
    expect(field().value).toBe('0:06,0');
    expect(field().ariaLabel).toBe('First drip');
    expect(element().textContent).toContain('after the start');
  });

  it('has its name also at the very start, where the chart has no mark', async () => {
    form.session.measured.set({ firstDrip: at(0), bloom: at(3) });
    await open('coffee_first_drip_time');

    expect(element().querySelector('h1').textContent).toBe('First drip');
  });

  it('ends at what the clock says, not at its last whole second', async () => {
    form.session.clock.set(at(24, 700));
    await open('coffee_first_drip_time');
    await press('Set to now');
    await press('First drip 24,7 seconds, increase');

    expect(field().value).toBe('0:24,7');
  });

  it('moves the mark by a second, at once', async () => {
    await open('coffee_first_drip_time');
    await press('First drip 6 seconds, increase');
    expect(field().value).toBe('0:07,0');
    expect(marked()).toContain('First drip 0:07');
    expect(heard).toEqual(['First drip 7 seconds']);
  });

  it('takes a time that is typed, but none that is still to come', async () => {
    await open('coffee_first_drip_time');
    for (const [typed, taken] of [
      ['12', '0:12,0'],
      ['12,4', '0:12,4'],
      ['1:30', '0:24,0'],
    ]) {
      field().value = typed;
      field().dispatchEvent(new Event('change'));
      await sheet.whenStable();
      expect(field().value).withContext(typed).toBe(taken);
      const [clock] = taken.split(',');
      expect(marked()).withContext(typed).toContain(`First drip ${clock}`);
    }
  });

  it('sets it to now, and back to what was measured', async () => {
    await open('coffee_first_drip_time');
    expect(names()).not.toContain('Back to 0:06,0');

    await press('Set to now');
    expect(field().value).toBe('0:24,0');
    expect(heard).toEqual(['First drip 24 seconds']);

    await press('Back to 0:06,0');
    expect(field().value).toBe('0:06,0');
    expect(names()).not.toContain('Back to 0:06,0');
    expect(marked()).toContain('First drip 0:06');
  });

  it('is there for the bloom as well, which an espresso calls its pre-infusion', async () => {
    await open('coffee_blooming_time');
    expect(element().querySelector('h1').textContent).toBe('Pre-infusion');
    await press('Set to now');
    expect(marked()).toContain('Pre-infusion 0:24');
    expect(marked()).toContain('First drip 0:06');
  });
});
