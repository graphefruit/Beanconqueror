import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { IBean } from '../../../interfaces/bean/iBean';
import { AppClock } from '../../../stores/core/app-clock';
import { DeepReadonly } from '../../../stores/core/read-only';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { RoastRow } from '../../../stores/roasts/roast-history-rules';
import { RoastRowsComponent } from '../roast-rows.component';

type Bean = DeepReadonly<IBean>;

const NOW = new Date(2026, 11, 17, 12).getTime();

const row = (fields: Partial<RoastRow<Bean>>): RoastRow<Bean> => ({
  date: new Date(2026, 11, 12, 10).toISOString(),
  green: 250,
  roasted: 212,
  loss: 15.2,
  greenBean: 'kenia',
  machine: 'nano',
  portions: 1,
  bean: { config: { uuid: 'bean-1' } } as Bean,
  ...fields,
});

describe('RoastRowsComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        {
          provide: RoastingMachineStore,
          useValue: {
            entries: signal([
              { config: { uuid: 'nano' }, name: 'Kaffelogic Nano 7' },
            ]),
          },
        },
        { provide: AppClock, useValue: { today: signal(NOW) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(
    rows: RoastRow<Bean>[],
    inputs: { total?: number; withoutGreen?: number } = {},
  ) {
    const fixture = TestBed.createComponent(RoastRowsComponent);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('total', inputs.total ?? rows.length);
    fixture.componentRef.setInput('withoutGreen', inputs.withoutGreen ?? 0);
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('shows day, amounts, loss and machine of a roast, said in words', async () => {
    const { element } = await render([row({})]);
    const button = element.querySelector<HTMLButtonElement>('li button');
    expect(button.textContent?.replace(/\s+/g, ' ')).toContain('250 g → 212 g');
    expect(button.textContent).toContain('15.2');
    expect(button.textContent).toContain('Kaffelogic Nano 7');
    expect(button.getAttribute('aria-label')).toBe(
      '12 December, 250 g green coffee roasted to 212 g, weight loss 15.2 %, Kaffelogic Nano 7',
    );
  });

  it('counts the portions of a bag, leaves out an unknown machine and writes "? g" for a weight not recorded', async () => {
    const { element } = await render([
      row({ portions: 3, machine: 'gone', green: null, loss: null }),
    ]);
    const button = element.querySelector('li button');
    expect(button.textContent).toContain('3 portions');
    expect(button.textContent).toContain('? g');
    expect(button.textContent).not.toContain('undefined');
    expect(button.getAttribute('aria-label')).toContain('no weight');
  });

  it('opens the bean of a row, and offers all roasts only beyond the rows', async () => {
    const { fixture, element } = await render([row({})], { total: 7 });
    const opened = jasmine.createSpy('opened');
    const all = jasmine.createSpy('all');
    fixture.componentInstance.opened.subscribe(opened);
    fixture.componentInstance.all.subscribe(all);

    element.querySelector<HTMLButtonElement>('li button').click();
    expect(opened).toHaveBeenCalledOnceWith(row({}).bean);
    const more = element.querySelector<HTMLButtonElement>('.all');
    expect(more.getAttribute('aria-label')).toBe('All 7 roasts');
    more.click();
    expect(all).toHaveBeenCalled();

    const { element: whole } = await render([row({})]);
    expect(whole.querySelector('.all')).toBeNull();
  });

  it('counts the roasts without a green bean weight below the rows', async () => {
    const { element } = await render([row({})], { withoutGreen: 1 });
    expect(element.querySelector('.note')?.textContent).toBe(
      '1 roast without green bean weight',
    );
  });
});
