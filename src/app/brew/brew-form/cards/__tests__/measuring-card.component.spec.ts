import {
  afterEveryRender,
  Component,
  computed,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../../assets/i18n/de.json';
import type { BrewReading } from '../../../../../brew-session/brew-session';
import type { ConnectedForBrew } from '../../../../../brew-session/rules/measure-sources';
import { PreparationDeviceType } from '../../../../../enums/preparationDevice/preparationDeviceType';
import type { ChosenReference } from '../../../../../stores/brews/brew-entry';
import {
  cellsNamedBy,
  readingCells,
} from '../../../../../stores/brews/device-line-rules';
import type { DeviceFacts } from '../../../../../stores/brews/device-standing-rules';
import { deviceWarnings } from '../../../../../stores/brews/device-warning-rules';
import { accessibleName } from '../../../../../test-utils/accessible-name';
import { useScreen } from '../../../../../test-utils/screen-size';
import { sourcesWith } from '../../../../../test-utils/sources-with';
import { StandInSession } from '../../../../../test-utils/stand-in-session';
import {
  stepFrames,
  type SteppedFrames,
} from '../../../../../test-utils/stepped-frames';
import { fileTranslator } from '../../../../../test-utils/translator';
import type { Told } from '../../told';
import { MeasuringCardComponent } from '../measuring-card.component';

type Device = 'scale' | 'pressureSensor' | 'thermometer';
const NAMES: Readonly<Record<Device, string>> = {
  scale: 'Bookoo Themis',
  pressureSensor: 'Popsicle',
  thermometer: 'Combustion',
};
const SCALE = { scale: true } as const;
const ALL = { ...SCALE, pressureSensor: true, thermometer: true } as const;
const FILTER = { espresso: false } as const;
const WORDS = { t: fileTranslator(de), language: 'de' };

/** A brew by its devices; `missing` are set up and not connected. */
interface Setup {
  readonly devices: Partial<ConnectedForBrew>;
  readonly missing?: readonly Device[];
  readonly silent?: DeviceFacts['silent'];
}

function factsOf(
  { devices, missing = [], silent = {} }: Setup,
  session: StandInSession,
): DeviceFacts {
  const { machine } = devices;
  const known = Object.entries(NAMES)
    .map(([role, name]) => {
      const connected = devices[role as Device] === true;
      return [role, { name, connected }] as const;
    })
    .filter(
      ([role, { connected }]) => connected || missing.includes(role as Device),
    );
  return {
    state: session.state(),
    offers: session.offers(),
    sources: sourcesWith(devices),
    silent,
    stopsAt: null,
    ...(machine && {
      machine: { type: machine, name: 'Xenia', connected: true },
    }),
    devices: Object.fromEntries(known),
    readsTds: false,
  };
}

/** On a page with the tokens and shared classes of the app. */
@Component({
  imports: [MeasuringCardComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
  ],
  // Of the styles that tests do not load: the class of the app, its font and the reset of
  // Ionic.
  styles: `
    .page {
      font-family: Inter;
    }
    .visually-hidden {
      position: absolute;
    }
    * {
      box-sizing: border-box;
    }
  `,
  template: `<div class="page bq-page" [dir]="dir()" [style.width.px]="width()">
    <app-measuring-card
      [cells]="cells()"
      [names]="names()"
      [readings]="session().readings"
      [warnings]="warnings()"
      [reference]="reference()"
      [state]="session().state()"
      [importsCurve]="importsCurve()"
      [covered]="covered()"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly width = signal(358);
  public readonly session = signal(new StandInSession());
  public readonly setup = signal<Setup>({ devices: ALL });
  public readonly reference = signal<ChosenReference | undefined>(undefined);
  public readonly importsCurve = signal(false);
  public readonly covered = signal(false);
  public readonly told: Told[] = [];
  public readonly card = viewChild.required(MeasuringCardComponent);

  private readonly facts = computed(() =>
    factsOf(this.setup(), this.session()),
  );
  protected readonly cells = computed(() => readingCells(this.facts(), WORDS));
  protected readonly names = computed(() => cellsNamedBy(this.cells()));
  protected readonly warnings = computed(() =>
    deviceWarnings(this.facts(), WORDS),
  );
}

describe('MeasuringCardComponent', () => {
  useScreen(390, 844);

  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let frames: SteppedFrames;

  const page = () => fixture.nativeElement as HTMLElement;
  const all = (selector: string) => [
    ...page().querySelectorAll<HTMLElement>(selector),
  ];
  const seen = (element: Element) =>
    [...element.querySelectorAll('.figure, app-line-name, .state')]
      .map((part) => part.textContent.replaceAll('\u00a0', ' ').trim())
      .join(' ');
  /** Values, warnings and keys of the card from top to bottom. */
  const card = () =>
    all('li, .import, app-note-line, .lead-on > button').map((part) =>
      part.matches('li') ? seen(part) : accessibleName(part),
    );
  const keyNamed = (name: string) =>
    all('button').find((button) => accessibleName(button).startsWith(name));

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function measure(reading: Partial<BrewReading>): void {
    host.session().send(reading);
    frames.next();
  }

  async function show(
    setup: Setup,
    reading: Partial<BrewReading> = {},
  ): Promise<void> {
    host.setup.set(setup);
    await settle();
    measure(reading);
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService({ lang: 'de' })],
    });
    TestBed.inject(TranslateService).setTranslation('de', de);
    frames = stepFrames();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(page());
    await document.fonts.load('600 1rem "BQ Digits"');
    await document.fonts.load('600 1rem Inter');
    await settle();
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    host.session().dispose();
    page().remove();
  });

  describe('before the shot', () => {
    const LEADS_ON = ['Referenzkurve wählen', 'Live-Ansicht'];

    it('shows three devices by their values', async () => {
      await show(
        { devices: ALL },
        { weight: 0, pressure: 0.2, temperature: 92.8 },
      );
      expect(card()).toEqual([
        '0,0 g Gewicht',
        '0,2 bar Druck',
        '92,8 °C Temperatur',
        ...LEADS_ON,
      ]);
    });

    it('shows one device by its name and how it stands, two by their names', async () => {
      await show({ devices: { ...FILTER, ...SCALE } }, { weight: 12.4 });
      expect(card()).toEqual(['12,4 g Bookoo Themis verbunden', ...LEADS_ON]);
      await show(
        { devices: { ...SCALE, pressureSensor: true } },
        { weight: 0, pressure: 0.2 },
      );
      expect(card().slice(0, 2)).toEqual([
        '0,0 g Bookoo Themis',
        '0,2 bar Popsicle',
      ]);
    });

    it('takes what the machine measures as well', async () => {
      const machine = PreparationDeviceType.XENIA;
      await show(
        { devices: { machine, ...SCALE } },
        { weight: 0, pressure: 0, temperature: 92.8 },
      );
      expect(card().slice(0, 3)).toEqual([
        '0,0 g Gewicht',
        '0,0 bar Druck',
        '92,8 °C Temperatur',
      ]);
    });

    it('tells water and coffee apart where the scale has two cells', async () => {
      await show(
        { devices: { ...FILTER, ...SCALE, twoWeights: true } },
        { weight: 0, secondWeight: 0 },
      );
      expect(card().slice(0, 2)).toEqual(['0,0 g Wasser', '0,0 g Kaffee']);
    });

    it('has a dash for what is gone, says so below, and tries it again', async () => {
      await show(
        {
          devices: { ...SCALE, thermometer: true },
          missing: ['pressureSensor'],
        },
        { weight: 0, temperature: 92.8 },
      );
      expect(card()).toEqual([
        '0,0 g Gewicht',
        '– bar Druck',
        '92,8 °C Temperatur',
        'Drucksensor nicht verbunden Erneut versuchen',
        ...LEADS_ON,
      ]);
      const [again] = all('app-note-line button');
      expect(again.getAttribute('aria-label')).toBe(
        'Erneut versuchen, Drucksensor',
      );
      again.click();
      expect(host.told).toEqual([
        { do: 'device', device: 'pressureSensor', press: 'again' },
      ]);
    });

    it('says of a scale that is connected and silent what helps', async () => {
      await show(
        { devices: ALL, silent: { scale: 'DEVICE_SILENCE_HINT.SCALE' } },
        { pressure: 0.2, temperature: 92.8 },
      );
      const [weight, , , warning] = card();
      expect(weight).toBe('– g Gewicht');
      expect(warning).toMatch(
        /^Die Waage ist verbunden, sendet aber kein Gewicht\. Schalte die Waage aus/,
      );
      expect(all('app-note-line button').length).toBe(0);
    });

    it('says at a machine without live values where the curve comes from', async () => {
      host.importsCurve.set(true);
      await show({ devices: { ...SCALE } });
      expect(card()).toEqual(['Die Kurve kommt mit dem Import', ...LEADS_ON]);
    });

    it('leads nowhere while nothing would be seen there', async () => {
      await show({ devices: FILTER, missing: ['scale'] });
      expect(card()).toEqual([
        '– g Bookoo Themis',
        'Waage nicht verbunden Erneut versuchen',
      ]);
    });
  });

  describe('in the shot', () => {
    beforeEach(() => host.session().start());

    it('has the values alone', async () => {
      await show(
        { devices: ALL },
        { weight: 31.7, pressure: 7, temperature: 93 },
      );
      expect(card()).toEqual([
        '31,7 g Gewicht',
        '7,0 bar Druck',
        '93,0 °C Temperatur',
      ]);
    });

    it('holds the last weight of the brew while the user ignores the scale, as the plate does', async () => {
      await show({ devices: { ...FILTER, ...SCALE } }, { weight: 24.4 });
      host.session().ignoreWeight(true);
      await settle();
      measure({ weight: 462 });
      expect(card()).toEqual(['24,4 g Bookoo Themis Gewicht ignoriert']);
      host.session().ignoreWeight(false);
      await settle();
      expect(card()).toEqual(['462,0 g Bookoo Themis verbunden']);
    });
  });

  describe('its keys', () => {
    it('lead to the devices, to the curves and into the live view', async () => {
      await show({ devices: ALL });
      all('li button')[1].click();
      keyNamed('Referenzkurve').click();
      keyNamed('Live-Ansicht').click();
      expect(host.told).toEqual([
        { do: 'open', sheet: 'devices' },
        { do: 'open', sheet: 'reference' },
        { do: 'live' },
      ]);
      expect(keyNamed('Referenzkurve').getAttribute('aria-haspopup')).toBe(
        'dialog',
      );
    });

    it('name the curve that was chosen', async () => {
      host.reference.set({
        kind: 'graph',
        uuid: 'curve',
        name: 'Langer Bloom',
        at: 0,
        seconds: 0,
        grams: 0,
      });
      await settle();
      expect(accessibleName(all('.reference')[0])).toBe(
        'Referenz · Langer Bloom',
      );
      host.reference.set({ kind: 'imported' });
      await settle();
      expect(accessibleName(all('.reference')[0])).toBe('Referenzkurve');
    });
  });

  describe('what is measured', () => {
    const pressed = (pressure: number) => ({
      weight: 0,
      pressure,
      temperature: 92.8,
    });

    it('changes digits alone, however many there are, and renders nothing', async () => {
      host.session().start();
      const weighed = (weight: number) => ({ ...pressed(7), weight });
      await show({ devices: ALL }, weighed(0));
      let passes = 0;
      TestBed.runInInjectionContext(() => afterEveryRender(() => passes++));
      await settle();
      passes = 0;
      const changed: string[] = [];
      const note = (records: MutationRecord[]) =>
        changed.push(
          ...records.map(({ type, target }) => `${type} ${target.nodeValue}`),
        );
      const watch = new MutationObserver(note);
      watch.observe(page(), {
        attributes: true,
        childList: true,
        characterData: true,
        subtree: true,
      });
      for (const weight of [9.9, 10, 36.4, 36.4]) {
        measure(weighed(weight));
        await Promise.resolve();
      }
      note(watch.takeRecords());
      watch.disconnect();
      expect(changed).toEqual([
        'characterData 9,9',
        'characterData 10,0',
        'characterData 36,4',
      ]);
      expect(passes).toBe(0);
    });

    it('moves nothing beside it, whatever is put on the scale or lifted', async () => {
      const edges = () =>
        all('li small, li .named, li').map((part) => {
          const { left, top, right, bottom } = part.getBoundingClientRect();
          return [left, top, right, bottom].map((edge) => Math.round(edge));
        });
      for (const devices of [ALL, { ...FILTER, ...SCALE }]) {
        for (const size of ['16px', '32px']) {
          document.documentElement.style.fontSize = size;
          await show({ devices }, { weight: 0 });
          const before = edges();
          for (const weight of [9.9, 10, 99.9, 100, 462, -118.6]) {
            measure({ weight });
            expect(edges()).withContext(`${size} ${weight} g`).toEqual(before);
          }
        }
      }
    });

    it('stands there as the card opens, also what came before', async () => {
      const session = new StandInSession();
      session.send(pressed(0.7));
      host.session().dispose();
      host.session.set(session);
      await settle();
      frames.next();
      expect(card()[1]).toBe('0,7 bar Druck');
    });

    it('is not written while the live view lies over the form, and then the newest is', async () => {
      await show({ devices: ALL }, pressed(0.2));
      host.covered.set(true);
      await settle();
      const watch = new MutationObserver(() => undefined);
      watch.observe(page(), { characterData: true, subtree: true });
      for (const pressure of [3, 5, 9]) {
        measure(pressed(pressure));
      }
      expect(watch.takeRecords()).toEqual([]);
      expect(frames.asked()).toBe(0);
      watch.disconnect();
      host.covered.set(false);
      await settle();
      frames.next();
      expect(card()[1]).toBe('9,0 bar Druck');
    });
  });

  describe('to a screen reader', () => {
    it('is a part of the form with a name, each value whole in its key', async () => {
      await show(
        { devices: ALL },
        { weight: 0, pressure: 0.2, temperature: 92.8 },
      );
      expect(all('section')[0].getAttribute('aria-label')).toBe('Messen');
      expect(all('li button').map(accessibleName)).toEqual([
        'Gewicht 0,0 Gramm, Bookoo Themis, verbunden',
        'Druck 0,2 Bar, Popsicle, verbunden',
        'Temperatur 92,8 Grad Celsius, Combustion, verbunden',
      ]);
      expect(all('[aria-live], [role=status]').length).toBe(0);
    });
  });

  describe('finds room', () => {
    it('as drawn: 58 for the values and 50 for what leads on', async () => {
      await show({ devices: ALL }, { weight: 0 });
      const height = all('section')[0].getBoundingClientRect().height;
      expect(Math.abs(height - 108)).toBeLessThan(2);
      const live = keyNamed('Live-Ansicht').getBoundingClientRect();
      expect(live.height).toBeGreaterThanOrEqual(44);
    });

    it('for the arrow behind the last word, wherever the name of a curve breaks', async () => {
      await show({ devices: ALL });
      host.reference.set({
        kind: 'graph',
        uuid: 'curve',
        name: 'Langer Bloom',
        at: 0,
        seconds: 0,
        grams: 0,
      });
      await settle();
      const [words] = all('.reference span');
      const [arrow] = all('.reference ion-icon');
      const lines = new Set<number>();
      for (let width = 296; width <= 400; width += 4) {
        page().querySelector<HTMLElement>('.page').style.width = `${width}px`;
        const boxes = [...words.getClientRects()];
        const last = boxes.at(-1);
        const box = arrow.getBoundingClientRect();
        lines.add(boxes.length);
        expect(box.top + box.height / 2)
          .withContext(`${width}`)
          .toBeGreaterThan(last.top);
        expect(box.right - last.left)
          .withContext(`${width}`)
          .toBeGreaterThan(box.width + 10);
      }
      expect([...lines]).toEqual([2, 1]);
    });

    it('for a name as a whole, which a browser would else part between its syllables', async () => {
      await show({ devices: ALL }, { temperature: 92.8 });
      for (const name of all('app-line-name, .reference, .live')) {
        expect(getComputedStyle(name).hyphens)
          .withContext(name.textContent)
          .toBe('manual');
      }
    });

    it('at 320, with large text, and from right to left', async () => {
      await show(
        { devices: SCALE, missing: ['pressureSensor', 'thermometer'] },
        { weight: 0 },
      );
      for (const width of [358, 296]) {
        host.width.set(width);
        for (const size of ['16px', '21px', '32px']) {
          document.documentElement.style.fontSize = size;
          for (const dir of ['ltr', 'rtl'] as const) {
            host.dir.set(dir);
            await settle();
            const { left, right } = all('section')[0].getBoundingClientRect();
            for (const part of all('button, small, .digits, .words, li')) {
              const box = part.getBoundingClientRect();
              const name = `${width} ${size} ${dir} ${part.textContent.trim()}`;
              expect(box.left)
                .withContext(name)
                .toBeGreaterThanOrEqual(left - 0.5);
              expect(box.right)
                .withContext(name)
                .toBeLessThanOrEqual(right + 0.5);
            }
          }
        }
      }
    });
  });
});
