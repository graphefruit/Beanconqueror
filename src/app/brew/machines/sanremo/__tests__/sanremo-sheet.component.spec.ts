import { Component, signal, ViewEncapsulation } from '@angular/core';

import { SanremoYOUParams } from '../../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { SanremoYOUMode } from '../../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ISanremoYOUParams } from '../../../../../interfaces/preparationDevices/sanremoYOU/iSanremoYOUParams';
import { Announcer } from '../../../../../services/a11y/announcer.service';
import { SanremoLibraryStore } from '../../../../../stores/sanremo/sanremo-library.store';
import { SanremoProfileStore } from '../../../../../stores/sanremo/sanremo-profile.store';
import type { SanremoSlotRecord } from '../../../../../stores/sanremo/slot-journal-rules';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { runFramesAtOnce } from '../../../../../test-utils/frames-at-once';
import type {
  ChooseAtMachine,
  MachineChoice,
  MachineErrand,
  MachineFacts,
} from '../../machine-face';
import { SanremoSheetComponent } from '../sanremo-sheet.component';

const {
  LISTENING,
  MANUAL_CONTROLLING: MANUAL,
  PROFILE_P1_CONTROLLING: P1,
  PROFILE_P2_CONTROLLING: P2,
  SLOT_CONTROLLING: PLACE,
} = SanremoYOUMode;

/** What the app has loaded onto a place of the machine at this method. */
function loaded(slot: number, name: string): SanremoSlotRecord {
  return {
    config: { uuid: name, unix_timestamp: 1 },
    kind: 'slot',
    machine: 'lever',
    slot,
    state: 'sent',
    profile: 'own',
    name,
    data: 'packed',
    at: 1,
  };
}

const AT: MachineFacts = {
  method: 'lever',
  connected: true,
  phase: 'before',
  isGone: false,
  isWeighed: true,
  stopFrom: 'bean',
  hasFirstDrip: true,
};
/** With YOUmod; the app knows the profiles of some places. */
const YOUMOD = new Map([
  [1, 'Damian LRv3'],
  [12, 'Gentle & Sweet'],
]);

@Component({
  imports: [SanremoSheetComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-sanremo-sheet
      [params]="params()"
      [at]="at()"
      [choose]="choose"
      (changed)="keep($event)"
      (asked)="errands.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly params = signal<ISanremoYOUParams>({
    ...new SanremoYOUParams(),
    selectedMode: P1,
    stopAtWeight: 36,
  });
  public readonly at = signal(AT);
  public readonly changes: ISanremoYOUParams[] = [];
  public readonly errands: MachineErrand[] = [];
  /** What was to be chosen from, and what somebody takes there; undefined for nothing. */
  public readonly choices: MachineChoice<unknown>[] = [];
  public takes: number | undefined;
  public readonly choose: ChooseAtMachine = <T>(choice: MachineChoice<T>) => {
    this.choices.push(choice);
    return Promise.resolve(this.takes as T | undefined);
  };

  public keep(params: ISanremoYOUParams): void {
    this.changes.push(params);
    this.params.set(params);
  }
}

describe('SanremoSheetComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    runFramesAtOnce();
    page = new DrawnPart<HostComponent>();
    await page.open(HostComponent, [
      { provide: Announcer, useValue: { announce: () => undefined } },
      {
        provide: SanremoLibraryStore,
        useValue: { builtinNames: signal(['Damian LRv3', 'PSPH', 'ExDos']) },
      },
      {
        provide: SanremoProfileStore,
        useValue: { slots: signal([loaded(11, 'Gentle & Sweet')]) },
      },
    ]);
  });
  afterEach(() => page.close());

  async function has(
    params: Partial<ISanremoYOUParams>,
    at: Partial<MachineFacts> = {},
  ): Promise<void> {
    page.host.params.update((now) => ({ ...now, ...params }));
    page.host.at.set({ ...AT, ...at });
    await page.drawn();
  }
  /** As it is heard: a dot between two words is a comma. */
  const text = (element: Element) =>
    element.textContent?.replace(/\s+/g, ' ').trim();
  const programs = () => page.all('app-segment [role="radio"]');
  const chosen = () =>
    programs()
      .filter((program) => program.ariaChecked === 'true')
      .map(text);
  const control = async (isControlled: boolean) => {
    page
      .find('ion-radio-group')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: isControlled } }),
      );
    await page.drawn();
  };
  const tap = async (words: string) => {
    const button = page.all('button').find((one) => text(one) === words);
    if (!button) {
      throw new Error(`There is no button "${words}"`);
    }
    button.click();
    await page.drawn();
  };

  describe('controls or records', () => {
    it('and says what either means', () => {
      expect(page.find('ion-radio-group').ariaLabel).toBe('Modus');
      expect(page.all('ion-radio span').map(text)).toEqual([
        'Steuern',
        'Die App startet und stoppt bei Gewicht.',
        'Nur aufzeichnen',
        'Start und Stopp an der Maschine.',
      ]);
    });

    it('and has nothing more to choose where it only records', async () => {
      await control(false);

      expect(page.host.params()).toEqual(
        jasmine.objectContaining({ selectedMode: LISTENING, stopAtWeight: 0 }),
      );
      expect(page.all('app-segment, app-stop-at-weight')).toEqual([]);
    });

    it('and goes back to the program that was chosen before', async () => {
      await has({ selectedMode: P2 });
      await control(false);
      await control(true);
      expect(page.host.params().selectedMode).toBe(P2);
    });

    it('and has the weight again that somebody has typed', async () => {
      await has({ stopAtWeight: 42 }, { stopFrom: 'own' });
      await control(false);
      await control(true);
      expect(page.host.params().stopAtWeight).toBe(42);

      // One of the app is looked up anew for the program.
      await has({ stopAtWeight: 36 }, { stopFrom: 'bean' });
      await control(false);
      await control(true);
      expect(page.host.params().stopAtWeight).toBe(0);
    });

    it('and begins with P1 where there was none', async () => {
      await has({ selectedMode: LISTENING });
      await control(true);
      expect(page.host.params().selectedMode).toBe(P1);
    });
  });

  describe('has the programs of the machine', () => {
    it('P1 to P3 and manual, the chosen one marked', async () => {
      expect(programs().map(text)).toEqual(['P1', 'P2', 'P3', 'Manuell']);
      expect(chosen()).toEqual(['P1']);

      await tap('Manuell');
      expect(page.host.changes).toEqual([
        jasmine.objectContaining({ selectedMode: MANUAL, stopAtWeight: 36 }),
      ]);
      expect(chosen()).toEqual(['Manuell']);
    });

    it('and a place only with YOUmod, or where the brew has one already', async () => {
      const names = () => programs().map(text);

      await has({}, { names: YOUMOD });
      expect(names()).toContain('Platz');

      await has({ selectedMode: PLACE, slot: 12 }, { names: undefined });
      expect(names()).toContain('Platz');

      await has({ selectedMode: P1 });
      expect(names()).not.toContain('Platz');
    });
  });

  describe('has the places of YOUmod', () => {
    const box = () => page.find('.bq-pick');

    beforeEach(() => has({}, { names: YOUMOD, stopFrom: 'last' }));

    it('which are asked for with the program, and none leaves the program as it was', async () => {
      await tap('Platz');
      expect(page.host.choices.length).toBe(1);
      expect(page.host.changes).toEqual([]);
      expect(chosen()).toEqual(['P1']);

      page.host.takes = 14;
      await tap('Platz');
      expect(page.host.changes).toEqual([
        jasmine.objectContaining({ selectedMode: PLACE, slot: 14 }),
      ]);
      expect(chosen()).toEqual(['Platz']);
    });

    it('and lead the focus on from the sheet that asked for one', async () => {
      const focused = () => document.activeElement;
      await tap('Platz');
      expect(text(focused())).toBe('P1');

      page.host.takes = 14;
      await tap('Platz');
      expect(focused()).toBe(box());
    });

    it('and does not ask for one again that was chosen before', async () => {
      await has({ slot: 12 }, { names: YOUMOD });
      await tap('Platz');

      expect(page.host.choices).toEqual([]);
      expect(page.host.params().selectedMode).toBe(PLACE);
    });

    it('and keeps the weight that stood there', async () => {
      page.host.takes = 14;
      await has({ stopAtWeight: 38 }, { names: YOUMOD });
      await tap('Platz');

      expect(page.host.params().stopAtWeight).toBe(38);
    });

    it('with what is on it, and since when', async () => {
      const says = () =>
        ['.bq-pick-label', '.bq-pick-value'].map((part) =>
          text(page.find(part)),
        );

      await has({ selectedMode: PLACE, slot: 12 }, { names: YOUMOD });
      expect(says()).toEqual([
        'aus BeanConqueror geladen',
        'Platz 12, Gentle & Sweet',
      ]);
      await has({ slot: 2 }, { names: YOUMOD });
      expect(says()).toEqual(['eingebaut', 'Platz 2, PSPH']);
      await has({ slot: 14 }, { names: YOUMOD });
      expect(says()).toEqual([
        'eigener Platz, startet nur aus der App',
        'Platz 14, ohne Namen',
      ]);
      expect(box().ariaHasPopup).toBe('dialog');
      // Named by what it shows.
      expect(box().ariaLabel).toBeNull();
    });

    it('and asks for one in a brew that has none, as an older version could store it', async () => {
      await has({ selectedMode: PLACE, slot: undefined }, { names: YOUMOD });
      expect(text(page.find('.bq-pick-value'))).toBe('Platz wählen');

      page.host.takes = 14;
      box().click();
      await page.drawn();
      expect(page.host.params().slot).toBe(14);
    });

    it('with their numbers, those of your own first, to choose another one', async () => {
      await has({ selectedMode: PLACE, slot: 12 }, { names: YOUMOD });
      page.host.takes = 1;
      box().click();
      await page.drawn();

      const [{ title, intro, options, value }] = page.host.choices;
      expect([title, value]).toEqual(['Platz wählen', 12]);
      expect(intro).toContain('Die Maschine sagt nicht, was auf einem Platz');
      expect(options.map((option) => option.value)).toEqual([
        12, 13, 14, 15, 16, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
      ]);
      expect([options[0], options[2], options[5]]).toEqual([
        {
          value: 12,
          label: 'Platz 12 · Gentle & Sweet',
          hint: 'aus BeanConqueror geladen',
          head: 'Weitere Plätze',
        },
        {
          value: 14,
          label: 'Platz 14',
          hint: 'eigener Platz, startet nur aus der App',
        },
        {
          value: 1,
          label: 'Platz 1 · Damian LRv3',
          hint: 'eingebaut',
          head: 'Eingebaute Plätze',
        },
      ]);
      expect(page.host.params().slot).toBe(1);
      expect(document.activeElement).toBe(box());
    });
  });

  describe('stops at a weight', () => {
    it('that has its source and its program beside it', async () => {
      const source = () => text(page.find('app-stepper .source'));

      expect(source()).toBe('Je Bohne, P1');
      await has({ selectedMode: MANUAL }, { stopFrom: 'own' });
      expect(source()).toBe('von dir, Manuell');
      await has({ selectedMode: PLACE, slot: 14 }, { stopFrom: 'last' });
      expect(source()).toBe('Wie zuletzt, Platz 14');
    });

    it('or says what the shot does without one', async () => {
      const off = async (params: Partial<ISanremoYOUParams>) => {
        await has({ ...params, stopAtWeight: 0 });
        return text(page.find('app-stop-at-weight .off'));
      };

      expect(await off({ selectedMode: P2 })).toBe(
        'Aus heißt: P2 läuft vollständig durch.',
      );
      expect(await off({ selectedMode: MANUAL })).toBe(
        'Aus heißt: Du stoppst von Hand.',
      );
      expect(await off({ selectedMode: PLACE, slot: 12 })).toBe(
        'Aus heißt: Das Profil läuft vollständig durch.',
      );
    });

    it('which goes into the settings, and is asked for where it is switched on', async () => {
      const turn = async (checked: boolean) => {
        page
          .find('ion-toggle')
          .dispatchEvent(new CustomEvent('ionChange', { detail: { checked } }));
        await page.drawn();
      };

      await turn(false);
      expect(page.host.params()).toEqual(
        jasmine.objectContaining({ selectedMode: P1, stopAtWeight: 0 }),
      );
      await turn(true);
      expect(page.host.errands).toEqual(['stopAgain']);
    });

    it('takes a weight that an older version has stored as a text', async () => {
      await has({ stopAtWeight: '36,5' as unknown as number });

      expect(page.find<HTMLInputElement>('app-stepper input').value).toBe(
        '36,5',
      );
    });
  });

  describe('leads on', () => {
    const ways = () => page.all('.way').map(text);

    it('to the temperatures of a machine that is there, and to the profiles with YOUmod', async () => {
      expect(ways()).toEqual(['Temperaturen und Dampf']);

      await has({}, { names: YOUMOD });
      expect(ways()).toEqual([
        'Profile ansehen und bearbeiten',
        'Temperaturen und Dampf',
      ]);
      await tap('Profile ansehen und bearbeiten');
      await tap('Temperaturen und Dampf');
      expect(page.host.errands).toEqual(['profiles', 'temperatures']);
    });

    it('to none of them as long as nobody has reached it', async () => {
      await has({}, { connected: undefined });
      expect(ways()).toEqual([]);
    });
  });

  /** Until the segment was told of its new size, as the browser does with a picture, and fits it. */
  async function fitted(): Promise<void> {
    await new Promise<void>((resolve) => {
      // Told after the segment, whose observer was there before.
      const sizes = new ResizeObserver(() => {
        sizes.disconnect();
        resolve();
      });
      sizes.observe(page.find('app-segment .track'));
    });
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }

  it('keeps every word whole and within the sheet on a narrow phone and at large text', async () => {
    await has({ selectedMode: PLACE, slot: 12 }, { names: YOUMOD });
    for (const [width, size] of [
      [390, 100],
      [320, 100],
      [320, 200],
    ]) {
      await page.resize(width, size);
      await fitted();
      const parts = page.all('app-segment button, .bq-pick, app-stepper, .way');
      expect(parts.length).toBe(9);
      for (const part of parts) {
        const { from, to } = page.place(part);
        const where = `${text(part)} at ${width}, ${size} %`;
        expect(from).withContext(where).toBeGreaterThanOrEqual(6);
        expect(to)
          .withContext(where)
          .toBeLessThanOrEqual(width - 6);
        expect(part.scrollWidth)
          .withContext(where)
          .toBeLessThanOrEqual(part.clientWidth + 1);
      }
    }
  });
});
