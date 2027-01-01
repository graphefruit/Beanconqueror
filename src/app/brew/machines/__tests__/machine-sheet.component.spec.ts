import {
  Component,
  input,
  output,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Announcer } from '../../../../services/a11y/announcer.service';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import type { MachineSheetView } from '../../brew-form/machine-sheet-view';
import type {
  ChooseAtMachine,
  MachineErrand,
  MachineFacts,
  MachineSheet,
} from '../machine-face';
import {
  MachineSheetComponent,
  type MachineSheetHost,
} from '../machine-sheet.component';

interface Choice {
  readonly program: string;
}

/** What a machine has to choose, made up. */
@Component({
  selector: 'app-choose-here',
  template: `<button type="button" (click)="next()">
      {{ params().program }}, {{ at().isWeighed ? 'weighed' : 'by hand' }}
    </button>
    <button type="button" class="way" (click)="asked.emit('profiles')">
      Profiles
    </button>`,
})
class ChooseHereComponent implements MachineSheet<Choice> {
  public readonly params = input.required<Choice>();
  public readonly at = input.required<MachineFacts>();
  public readonly choose = input.required<ChooseAtMachine>();
  public readonly changed = output<Choice>();
  public readonly asked = output<MachineErrand>();

  protected next(): void {
    this.changed.emit({ program: 'P2' });
  }
}

const AT: MachineFacts = {
  method: 'lever',
  connected: true,
  phase: 'before',
  isGone: false,
  isWeighed: true,
  hasFirstDrip: true,
};
const TO_CHOOSE: MachineSheetView = {
  title: 'Sanremo YOU',
  parts: [],
  choice: { params: { program: 'P1' }, at: AT },
};
const TO_READ: MachineSheetView = {
  title: 'Sanremo YOU',
  parts: [
    { name: 'Programm', value: 'P1' },
    { name: 'Stopp bei Gewicht', value: [{ number: '36', unit: 'g' }] },
  ],
};
const AWAY: MachineSheetView = {
  ...TO_READ,
  away: [{ strong: 'Nicht erreichbar.' }, ' Ist die Maschine eingeschaltet?'],
};

/** What the sheet opens with. */
let first: MachineSheetView;

@Component({
  imports: [MachineSheetComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-machine-sheet [view]="view" [by]="by" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly view = signal<MachineSheetView | undefined>(first);
  public readonly changes: unknown[] = [];
  public readonly errands: MachineErrand[] = [];
  public readonly by: MachineSheetHost = {
    part: ChooseHereComponent as Type<MachineSheet<unknown>>,
    choose: () => Promise.resolve(undefined),
    change: (params) => this.changes.push(params),
    ask: (errand) => this.errands.push(errand),
  };
}

describe('MachineSheetComponent', () => {
  let page: DrawnPart<HostComponent>;
  let said: string[];

  beforeEach(() => runFramesAtOnce());
  afterEach(() => {
    page.close();
    document.body.style.fontSize = '';
  });

  async function open(view: MachineSheetView): Promise<void> {
    first = view;
    said = [];
    page = new DrawnPart<HostComponent>();
    await page.open(HostComponent, [
      {
        provide: Announcer,
        useValue: { announce: (text: string) => said.push(text) },
      },
    ]);
  }
  async function show(view: MachineSheetView | undefined): Promise<void> {
    page.host.view.set(view);
    await page.drawn();
  }
  const key = () => page.find('app-choose-here button');
  const read = () =>
    page
      .all('dt, dd')
      .map((part) => part.textContent?.replace(/\s+/g, ' ').trim());

  it('is titled with the machine, and has what can be chosen there', async () => {
    await open(TO_CHOOSE);

    expect(page.find('h1').textContent).toBe('Sanremo YOU');
    expect(key().textContent?.trim()).toBe('P1, weighed');
    expect(read()).toEqual([]);
  });

  it('has the line of any sheet of a brew where its head cuts it off', async () => {
    for (const view of [TO_CHOOSE, AWAY]) {
      await open(view);
      expect(page.find('ion-content').firstElementChild?.localName).toBe(
        'app-sheet-edge',
      );
      page.close();
      TestBed.resetTestingModule();
    }
    await open(TO_READ);
  });

  it('hands on what is chosen and where somebody wants to go', async () => {
    await open(TO_CHOOSE);
    key().click();
    page.find('.way').click();

    expect(page.host.changes).toEqual([{ program: 'P2' }]);
    expect(page.host.errands).toEqual(['profiles']);
  });

  it('follows the brew behind it, with the same part', async () => {
    await open(TO_CHOOSE);
    const before = page.find('app-choose-here');
    await show({
      ...TO_CHOOSE,
      choice: { params: { program: 'P3' }, at: { ...AT, isWeighed: false } },
    });

    expect(key().textContent?.trim()).toBe('P3, by hand');
    expect(page.find('app-choose-here')).toBe(before);
  });

  it('is a list of what is chosen where nothing can be', async () => {
    await open(TO_READ);

    expect(page.all('app-choose-here')).toEqual([]);
    expect(read()).toEqual(['Programm', 'P1', 'Stopp bei Gewicht', '36 g']);
    expect(page.all('.away')).toEqual([]);
  });

  it('says what to look at once the machine is away, and leads the focus there', async () => {
    await open(TO_CHOOSE);
    key().focus();
    await show(AWAY);

    expect(page.find('.away').textContent?.trim()).toBe(
      'Nicht erreichbar. Ist die Maschine eingeschaltet?',
    );
    expect(document.activeElement).toBe(page.find('h1'));
    expect(said).toEqual(['Nicht erreichbar. Ist die Maschine eingeschaltet?']);
  });

  it('says it by itself only then, and leaves the focus alone where it opens like that', async () => {
    await open(AWAY);

    expect(said).toEqual([]);
    expect(document.activeElement).toBe(document.body);
  });

  it('stays as it was while it leaves, once there is nothing left to say of the machine', async () => {
    await open(AWAY);
    await show(undefined);

    expect(page.find('h1').textContent).toBe('Sanremo YOU');
    expect(page.all('.away').length).toBe(1);
    expect(read()).toEqual(['Programm', 'P1', 'Stopp bei Gewicht', '36 g']);
  });

  it('has its numbers in the digits of values, larger than the words', async () => {
    await open(TO_READ);

    const [words, figure] = ['dd app-sentence', 'dd .bq-figure'].map((part) =>
      getComputedStyle(page.find(part)),
    );
    expect(figure.fontFamily).toContain('BQ Digits');
    expect(figure.fontSize).toBe('19px');
    expect(words.fontSize).toBe('15px');
    expect(figure.color).not.toBe(words.color);
  });

  it('lets the keys reach the words where they can scroll, at large text', async () => {
    await open(AWAY);
    expect(page.find('.read').tabIndex).toBe(-1);
    page.close();
    TestBed.resetTestingModule();

    document.body.style.fontSize = '32px';
    await open(AWAY);
    await page.drawn();
    const words = page.find('.read');
    expect(words.tabIndex).toBe(0);
    expect([words.role, words.ariaLabel]).toEqual(['region', 'Sanremo YOU']);
  });

  it('breaks between a name and its value where both do not fit', async () => {
    await open(TO_READ);
    await page.resize(320, 200);

    expect(page.all('dl > div').length).toBe(2);
    for (const row of page.all('dl > div')) {
      for (const part of row.children) {
        const { from, to } = page.place(part);
        expect(from).toBeGreaterThanOrEqual(16);
        expect(to).toBeLessThanOrEqual(304);
      }
    }
  });
});
