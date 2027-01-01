import {
  afterEveryRender,
  Component,
  computed,
  signal,
  viewChild,
  ViewEncapsulation,
  type WritableSignal,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../../assets/i18n/de.json';
import en from '../../../../../assets/i18n/en.json';
import type {
  BrewAction,
  BrewReading,
  BrewState,
} from '../../../../../brew-session/brew-session';
import type {
  BrewDevices,
  ConnectedForBrew,
} from '../../../../../brew-session/rules/measure-sources';
import { Settings } from '../../../../../classes/settings/settings';
import { PreparationDeviceType } from '../../../../../enums/preparationDevice/preparationDeviceType';
import type { ISettings } from '../../../../../interfaces/settings/iSettings';
import { REDUCE_MOTION_ATTRIBUTE } from '../../../../../services/a11y/reduced-motion.service';
import type { DeviceWarning } from '../../../../../stores/brews/device-warning-rules';
import {
  brewTarget,
  livePlate,
  type BrewTargetFacts,
} from '../../../../../stores/brews/live-view-rules';
import { SettingsStore } from '../../../../../stores/settings/settings.store';
import { accessibleName } from '../../../../../test-utils/accessible-name';
import { setScreen, useScreen } from '../../../../../test-utils/screen-size';
import { sourcesWith } from '../../../../../test-utils/sources-with';
import { shotOf } from '../../../../../test-utils/stand-in-session';
import {
  stepFrames,
  type SteppedFrames,
} from '../../../../../test-utils/stepped-frames';
import { ReadingComponent } from '../../readings/reading.component';
import { LivePlateComponent } from '../live-plate.component';

const SANREMO = {
  machine: PreparationDeviceType.SANREMO_YOU,
  scale: true,
} as const;
const NO_MACHINE = { machine: undefined } as const;
const RUNNING: BrewState = {
  phase: 'running',
  startedBy: 'button',
  weightIgnored: false,
};
const AT_36: BrewTargetFacts = {
  stopsAt: { grams: 36, by: 'machine' },
  water: 0,
};
const POUR: BrewTargetFacts = { stopsAt: null, water: 250 };
const SHOT: BrewReading = {
  seconds: 24,
  weight: 31.7,
  counted: 31.7,
  flow: 1.66,
  pressure: 7.02,
  temperature: 92.8,
};
const weighing = (weight: number, rest: Partial<BrewReading> = {}) => ({
  ...SHOT,
  weight,
  counted: weight,
  ...rest,
});
const noScale = ({ BREW_DEVICE: texts }: typeof de | typeof en) => ({
  devices: ['scale'] as const,
  text: texts.GONE.SCALE,
  more: texts.NO_SCALE_NO_STOP,
  lacks: texts.LACKS.STOP,
});
const NO_SCALE: DeviceWarning = noScale(de);
const SILENT: DeviceWarning = {
  devices: ['scale'],
  text: 'Die Waage ist verbunden, sendet aber kein Gewicht.',
  more: 'Ohne Gewicht stoppt die App nicht. Schalte die Waage aus und wieder ein, BeanConqueror verbindet sich dann von selbst neu.',
  lacks: 'Ohne Gewicht kein Stopp',
};
const NO_SENSOR: DeviceWarning = {
  devices: ['pressureSensor'],
  text: 'Drucksensor nicht verbunden',
  more: 'Der Druck fehlt in der Kurve.',
};

/** The lines of the chart below: each name has a dash in the colour of its own. */
const CURVES = (
  ['weight', 'flowPerSecond', 'pressure', 'temperature'] as const
).map((key) => ({ key, color: 'rgb(3, 134, 99)', visible: true }));

/** On the dark head of a page with the tokens and shared classes of the app. */
@Component({
  imports: [LivePlateComponent],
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
  template: `<div
    class="page bq-on-head"
    [dir]="dir()"
    [style.width.px]="width()"
  >
    <app-live-plate
      [layout]="layout()"
      [sources]="sources()"
      [state]="state()"
      [target]="target()"
      [dose]="18"
      [result]="result()"
      [curves]="curves"
      [warnings]="warnings()"
      [brief]="brief()"
      [offers]="offers()"
      (pressed)="pressed.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly width = signal(358);
  public readonly devices = signal<Partial<ConnectedForBrew>>(SANREMO);
  public readonly later = signal<Partial<BrewDevices> | undefined>(undefined);
  public readonly state = signal(RUNNING);
  public readonly leadsTo = signal(AT_36);
  public readonly result = signal<number | undefined>(undefined);
  public readonly warnings = signal<readonly DeviceWarning[]>([]);
  public readonly offers = signal<ReadonlySet<BrewAction>>(new Set());
  public readonly brief = signal(false);
  public readonly pressed: string[] = [];
  public readonly plate = viewChild.required(LivePlateComponent);

  protected readonly curves = CURVES;
  protected readonly sources = computed(() =>
    sourcesWith(this.devices(), this.later()),
  );
  protected readonly target = computed(() =>
    brewTarget(this.sources(), this.leadsTo()),
  );
  protected readonly layout = computed(() =>
    livePlate(this.sources(), {
      phase: this.state().phase,
      target: this.target(),
      dose: 18,
      firstDrip: undefined,
      result: this.result(),
    }),
  );
}

describe('LivePlateComponent', () => {
  useScreen(390, 844);

  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let frames: SteppedFrames;
  let settings: WritableSignal<Partial<ISettings>>;

  const page = () => fixture.nativeElement as HTMLElement;
  const find = (selector: string) => {
    const found = page().querySelector<HTMLElement>(selector);
    if (!found) {
      throw new Error(`There is no ${selector}`);
    }
    return found;
  };
  const box = (selector: string) => find(selector).getBoundingClientRect();
  /** Its edges as plain numbers, as two boxes of a browser count as equal whatever they are. */
  const place = (selector: string) => {
    const { left, top, right, bottom } = box(selector);
    return [left, top, right, bottom].map((edge) => Math.round(edge * 10) / 10);
  };
  const text = (selector: string) =>
    find(selector).textContent.replaceAll('\u00a0', ' ').trim();
  const share = () =>
    find('app-rest-bar').style.getPropertyValue('--bq-rest').slice(0, 5);
  const plateHeight = () => box('app-live-plate').height;
  /** The bar answers with one, and a browser finds any two of them equal. */
  const answer = () => {
    const answers = find('app-rest-bar').getAnimations();
    expect(answers.length).toBeLessThan(2);
    return answers.at(0);
  };

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function create(changes: Partial<ISettings> = {}): Promise<void> {
    settings = signal(Object.assign(new Settings(), changes));
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService({ lang: 'de' }),
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.setTranslation('en', en);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(page());
    await document.fonts.load('600 1rem "BQ Digits"');
    await document.fonts.load('400 1rem Inter');
    await settle();
    frames = stepFrames();
  }

  function measure(reading: BrewReading): void {
    host.plate().write(reading);
    frames.next();
  }

  function tick(seconds: number, milliseconds = 0): void {
    host.plate().writeTime({ seconds, milliseconds });
    frames.next();
  }

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    page().remove();
  });

  describe('in the shot', () => {
    it('shows weight, time and the smaller values, and fills the bar', async () => {
      await create();
      measure(SHOT);
      tick(24);
      expect(text('.weight .digits')).toBe('31,7');
      expect(text('.time .digits')).toBe('0:24');
      expect(text('li.flow .digits')).toBe('1,7');
      expect(text('li.pressure .digits')).toBe('7,0');
      expect(text('li.temperature .digits')).toBe('92,8');
      expect(text('li.ratio .digits')).toBe('1 : 1,8');
      expect(share()).toBe('0.880');
      expect(text('.target')).toBe('von 36 g');
    });

    it('has the milliseconds small behind the seconds, if the settings ask for them', async () => {
      await create({
        brew_milliseconds: true,
        brew_milliseconds_leading_digits: 2,
      });
      tick(24, 370);
      expect(text('.time .digits')).toBe('0:24,37');
      const size = (selector: string) =>
        parseFloat(getComputedStyle(find(selector)).fontSize);
      expect(size('.time .rest')).toBeCloseTo(
        size('.time .digits > span') / 2,
        1,
      );
    });

    it('holds the last weight of the brew while the user ignores the scale', async () => {
      await create();
      host.state.set({ ...RUNNING, weightIgnored: true });
      await settle();
      measure(weighing(24.4, { weight: 31.7 }));
      expect(text('.weight .digits')).toBe('24,4');
      expect(share()).toBe('0.677');
      expect(text('.target')).toBe('ignoriert');
    });

    it('has the bar as full as before once its scale is back, without another answer', async () => {
      await create();
      measure(weighing(35.2));
      measure(weighing(36.4));
      const first = answer();
      expect(first).toBeDefined();

      host.later.set({ scale: false });
      host.warnings.set([NO_SCALE]);
      host.plate().write({ seconds: 25, pressure: 7 });
      await settle();
      frames.next();
      expect(getComputedStyle(find('app-rest-bar')).visibility).toBe('hidden');

      host.later.set(undefined);
      host.warnings.set([]);
      host.plate().write(weighing(36.8));
      await settle();
      frames.next();
      expect(share()).toBe('1.000');
      expect(answer()).toBe(first);
    });

    it('fills a bar that is new in the page, without seeing it arrive', async () => {
      await create();
      host.leadsTo.set({ stopsAt: null, water: 0 });
      await settle();
      measure(weighing(36.4));
      expect(page().querySelector('app-rest-bar')).toBeNull();
      host.leadsTo.set(AT_36);
      await settle();
      expect(share()).toBe('1.000');
      expect(find('app-rest-bar').className).not.toContain('arrives');
    });

    it('lets the full bar answer once, not with each reading that fills it', async () => {
      await create();
      const bar = find('app-rest-bar');
      measure(weighing(35.2));
      expect(bar.className).not.toContain('arrives');
      measure(weighing(36.1));
      const first = answer();
      expect(first).toBeDefined();
      for (const grams of [36.4, 35.9, 36.1]) {
        measure(weighing(grams));
        expect(answer()).withContext(`${grams} g`).toBe(first);
      }
      measure(weighing(0));
      expect(bar.className)
        .withContext('of the next brew')
        .not.toContain('arrives');
    });
  });

  describe('what a brew costs', () => {
    /** Half a minute with scale and machine at 10 Hz each and a frame every 16 ms. */
    async function brew(): Promise<void> {
      for (let ms = 0; ms < 30_000; ms += 16) {
        if (ms % 100 < 16) {
          const grams = ms / 900;
          host.plate().write(weighing(grams));
          host.plate().write(weighing(grams, { pressure: ms / 3300 }));
        }
        host.plate().writeTime({
          seconds: Math.floor(ms / 1000),
          milliseconds: ms % 1000,
        });
        frames.next();
        await Promise.resolve();
      }
      await fixture.whenStable();
    }

    it('is no render pass for a reading, nor for a tick with its milliseconds', async () => {
      await create({
        brew_milliseconds: true,
        brew_milliseconds_leading_digits: 2,
      });
      let passes = 0;
      TestBed.runInInjectionContext(() => afterEveryRender(() => passes++));
      await settle();
      passes = 0;
      await brew();
      expect(text('.weight .digits')).toBe('33,2');
      expect(text('.time .digits')).toBe('0:29,98');
      expect(passes).toBe(0);
    });

    it('is one text for each number that is another one, and that once a frame', async () => {
      await create();
      measure(SHOT);
      tick(24);
      const watch = new MutationObserver(() => undefined);
      watch.observe(page(), {
        childList: true,
        characterData: true,
        subtree: true,
      });
      const texts = () => watch.takeRecords().map((it) => it.target.nodeValue);

      for (const pressure of [7.1, 7.2, 7.3]) {
        host.plate().write({ ...SHOT, pressure });
      }
      host.plate().writeTime({ seconds: 24, milliseconds: 90 });
      frames.next();
      expect(texts()).toEqual(['7,3']);

      host.plate().write({ ...SHOT, pressure: 7.34 });
      host.plate().writeTime({ seconds: 25, milliseconds: 10 });
      frames.next();
      expect(texts()).toEqual(['0:25']);
      watch.disconnect();
    });
  });

  it('gives its parts nothing new for a setting that it does not ask for', async () => {
    await create();
    const placesOf = () =>
      fixture.debugElement
        .queryAll(By.directive(ReadingComponent))
        .map(({ componentInstance }) =>
          (componentInstance as ReadingComponent).place(),
        );
    const before = placesOf();
    settings.update((now) => ({ ...now, brew_rating: 10 }));
    await settle();
    placesOf().forEach((place, at) => expect(place).toBe(before[at]));
    settings.update((now) => ({ ...now, brew_milliseconds: true }));
    await settle();
    expect(placesOf()[0]).not.toBe(before[0]);
  });

  describe('once the shot is over', () => {
    beforeEach(async () => {
      await create();
      measure(weighing(36.4));
      host.state.set({ phase: 'done', shot: shotOf() });
      host.result.set(36.4);
      await settle();
    });

    it('goes by what has come of it, not by the cup that is lifted', () => {
      measure(weighing(0));
      expect(text('.weight .digits')).toBe('36,4');
      expect(text('li.ratio .digits')).toBe('1 : 2,0');
      expect(share()).toBe('1.000');
    });

    it('keeps it also as its scale switches itself off', async () => {
      host.later.set({ scale: false });
      await settle();
      measure({ seconds: 28, pressure: 0.3, temperature: 92.8 });
      expect(text('.weight .digits')).toBe('36,4');
      expect(text('li.ratio .digits')).toBe('1 : 2,0');
      expect(text('li.flow .digits')).withContext('nobody sends it').toBe('–');
      expect(share()).toBe('1.000');
    });

    it('follows a correction without another reading', async () => {
      host.result.set(34.2);
      await settle();
      expect(text('.weight .digits')).toBe('34,2');
      expect(text('li.ratio .digits')).toBe('1 : 1,9');
      expect(share()).toBe('0.950');
    });
  });

  describe('stands still', () => {
    it('beside a weight that gets another digit', async () => {
      await create();
      const places = () => [
        place('.weight small'),
        place('.time .digits'),
        place('app-rest-bar'),
        place('li.pressure'),
      ];
      const end = () => box('.weight .digits > span').right;
      measure(weighing(0));
      tick(1);
      const [before, edge] = [places(), end()];
      for (const grams of [9.9, 10, 36.4]) {
        measure(weighing(grams));
        expect(places()).withContext(`${grams} g`).toEqual(before);
        expect(end()).withContext(`${grams} g`).toBeCloseTo(edge, 1);
      }
    });

    it('beside a cup that was put on the scale before the start', async () => {
      await create();
      host.state.set({ phase: 'before' });
      await settle();
      measure({ seconds: 0, weight: 0 });
      const [unit, height] = [place('.weight small'), plateHeight()];
      measure({ seconds: 0, weight: 120.4 });
      expect(place('.weight small')).toEqual(unit);
      expect(plateHeight()).toBe(height);
      const number = box('.weight .digits > span');
      expect(number.left).toBeGreaterThanOrEqual(box('.numbers').left - 0.5);
      expect(number.right).toBeLessThanOrEqual(box('.weight small').left + 0.5);
    });

    it('as ten minutes are over', async () => {
      await create();
      measure(SHOT);
      tick(599);
      const [weight, height] = [place('.weight .digits'), plateHeight()];
      tick(754);
      expect(text('.time .digits')).toBe('12:34');
      expect(place('.weight .digits')).toEqual(weight);
      expect(plateHeight()).toBe(height);
      const time = box('.time .digits > span');
      expect(time.right).toBeLessThanOrEqual(box('.numbers').right + 0.5);
      expect(time.left).toBeGreaterThan(box('.weight small').right);
    });

    it('as the weight is ignored, and as its scale is gone', async () => {
      await create({ bluetooth_scale_ignore_weight_button_active: true });
      host.offers.set(new Set<BrewAction>(['ignoreWeight']));
      await settle();
      measure(SHOT);
      const [height, cells] = [plateHeight(), place('li.pressure')];
      host.state.set({ ...RUNNING, weightIgnored: true });
      host.offers.set(new Set<BrewAction>(['countWeight']));
      await settle();
      expect(place('li.pressure')).toEqual(cells);

      host.state.set(RUNNING);
      host.later.set({ scale: false });
      host.warnings.set([NO_SCALE]);
      host.offers.set(new Set());
      await settle();
      expect(text('.weight .digits')).toBe('–');
      expect(plateHeight()).toBeCloseTo(height, 0);
      expect(accessibleName(find('.lost'))).toBe(
        'Waage nicht verbunden Ohne Waage stoppt die App nicht.',
      );
    });

    /** Where the smaller values stand: below all that the scale can change. */
    const below = () => place('.small')[1];
    const NARROW = [296, 336, 358];
    const SIZES = ['16px', '17px', '19px', '24px', '32px'];

    /** From before the start until the weight is ignored: a key comes, and other words. */
    const ignore = async (leadsTo: BrewTargetFacts, name: string) => {
      host.leadsTo.set(leadsTo);
      host.state.set({ phase: 'before' });
      host.offers.set(new Set());
      await settle();
      const before = below();
      for (const offer of ['ignoreWeight', 'countWeight'] as const) {
        const weightIgnored = offer === 'countWeight';
        host.state.set({ ...RUNNING, weightIgnored });
        host.offers.set(new Set<BrewAction>([offer]));
        await settle();
        expect(below()).withContext(`${name} ${offer}`).toBeCloseTo(before, 0);
      }
    };

    for (const language of ['de', 'en']) {
      it(`at any width and text size as the weight is ignored, with a target and without: ${language}`, async () => {
        await create({ bluetooth_scale_ignore_weight_button_active: true });
        TestBed.inject(TranslateService).use(language);
        for (const width of NARROW) {
          host.width.set(width);
          for (const size of SIZES) {
            document.documentElement.style.fontSize = size;
            await ignore(AT_36, `${width} ${size}`);
            await ignore({ stopsAt: null, water: 0 }, `${width} ${size}, none`);
          }
        }
      });
    }

    it('at any width and text size as its scale is gone or silent, however long the language says it', async () => {
      await create();
      const lost: DeviceWarning[] = [
        noScale(de),
        noScale(en),
        SILENT,
        { ...SILENT, lacks: undefined },
      ];
      for (const width of NARROW) {
        host.width.set(width);
        for (const size of SIZES) {
          document.documentElement.style.fontSize = size;
          host.later.set(undefined);
          host.warnings.set([]);
          await settle();
          const before = below();
          for (const warning of lost) {
            host.later.set({ scale: false });
            host.warnings.set([warning]);
            await settle();
            const name = `${width} ${size} ${warning.text} ${warning.lacks}`;
            expect(below()).withContext(name).toBeCloseTo(before, 0);
            const isBrief = box('.lost .short').width > 0;
            const words = box(isBrief ? '.lost .short' : '.lost .long');
            expect(words.right)
              .withContext(name)
              .toBeLessThanOrEqual(box('app-live-plate').right + 0.5);
            expect(words.bottom).withContext(name).toBeLessThan(before);
          }
        }
      }
    });

    it('as the first weight ends the wait', async () => {
      await create();
      host.devices.set({ scale: true, espresso: false });
      host.leadsTo.set(POUR);
      host.state.set({ phase: 'waiting', for: 'scale' });
      await settle();
      const height = plateHeight();
      expect(accessibleName(find('.waits p'))).toBe(
        'Wartet auf 0,1 g Mit dem ersten Gewicht startet die Uhr.',
      );
      expect(getComputedStyle(find('app-readings')).visibility).toBe('hidden');
      host.state.set(RUNNING);
      await settle();
      expect(plateHeight()).toBe(height);
      expect(getComputedStyle(find('app-readings')).visibility).toBe('visible');
    });
  });

  it('hides the bar of a wait where less motion is asked for, and moves nothing', async () => {
    await create();
    host.devices.set({ scale: true, espresso: false });
    host.leadsTo.set(POUR);
    host.state.set({ phase: 'waiting', for: 'scale' });
    await settle();
    const bar = find('app-rest-bar');
    const before = [place('app-rest-bar'), plateHeight()];
    expect(getComputedStyle(bar).visibility).toBe('visible');

    const root = document.documentElement;
    root.setAttribute(REDUCE_MOTION_ATTRIBUTE, 'true');
    try {
      expect(getComputedStyle(bar).visibility).toBe('hidden');
      expect([place('app-rest-bar'), plateHeight()]).toEqual(before);
      expect(accessibleName(find('.waits p'))).toContain('Wartet auf');
    } finally {
      root.removeAttribute(REDUCE_MOTION_ATTRIBUTE);
    }
  });

  describe('without a scale', () => {
    beforeEach(async () => {
      await create();
      host.devices.set({ ...SANREMO, scale: false });
      host.warnings.set([NO_SCALE]);
      await settle();
    });

    it('leads with the time, the pressure beside it', () => {
      measure({ seconds: 24, pressure: 7.02, temperature: 92.8 });
      tick(24);
      expect(text('.numbers')).toMatch(/0:24.*7,0 bar/s);
      expect(page().querySelector('app-target-bar')).toBeNull();
      expect(accessibleName(find('app-note-line'))).toBe(
        'Waage nicht verbunden Ohne Waage stoppt die App nicht.',
      );
    });

    it('moves nothing as the pressure gets a second digit', () => {
      measure({ seconds: 24, pressure: 9.9 });
      tick(24);
      const [time, unit] = [place('.time'), place('.pressure small')];
      measure({ seconds: 24, pressure: 10.1 });
      expect(place('.time')).toEqual(time);
      expect(place('.pressure small')).toEqual(unit);
      expect(
        parseFloat(getComputedStyle(find('.pressure .digits > span')).fontSize),
      ).toBeGreaterThan(60);
    });

    it('is a clock where nothing else measures either', async () => {
      host.devices.set({ ...NO_MACHINE, scale: false, espresso: false });
      host.warnings.set([]);
      await settle();
      tick(72);
      expect(text('app-live-plate')).toMatch(/1:12/);
      expect(page().querySelector('app-readings')).toBeNull();
      expect(box('.time .digits > span').height).toBeGreaterThan(140);
    });

    it('has that clock in the middle, also on a tablet and on a phone that lies on its side', async () => {
      host.devices.set({ ...NO_MACHINE, scale: false, espresso: false });
      host.warnings.set([]);
      for (const [width, height] of [
        [390, 844],
        [1024, 768],
        [844, 390],
      ]) {
        setScreen(width, height);
        host.width.set(width - 32);
        await settle();
        tick(72);
        const [number, plate] = [
          box('.time .digits > span'),
          box('app-live-plate'),
        ];
        expect((number.left + number.right) / 2)
          .withContext(`${width}`)
          .toBeCloseTo((plate.left + plate.right) / 2, 0);
        expect(number.height)
          .withContext(`${width}`)
          .toBeLessThan(height / 2);
      }
    });
  });

  describe('as one short line', () => {
    beforeEach(async () => {
      await create();
      host.brief.set(true);
      await settle();
    });

    /** What is seen of it; the rest is for a screen reader. */
    const line = () => {
      const seen = find('.brief').cloneNode(true) as HTMLElement;
      seen
        .querySelectorAll('.visually-hidden')
        .forEach((said) => said.remove());
      return seen.textContent.replaceAll(/\s+/g, ' ').trim();
    };

    it('has weight, target and time, and follows both numbers', () => {
      measure(SHOT);
      tick(24);
      expect(line()).toBe('31,7 g von 36 g · 0:24');
      measure(weighing(32.4));
      tick(25);
      expect(line()).toBe('32,4 g von 36 g · 0:25');
      expect(page().querySelector('app-readings, app-target-bar')).toBeNull();
    });

    it('says what the brew waits for, and that its scale is gone', async () => {
      host.state.set({ phase: 'waiting', for: 'scale' });
      await settle();
      expect(line()).toBe('Wartet auf 0,1 g');

      host.state.set(RUNNING);
      host.later.set({ scale: false });
      host.warnings.set([NO_SCALE]);
      await settle();
      tick(24);
      expect(line()).toBe('Waage nicht verbunden · 0:24');
    });

    it('is the time alone where nothing weighs the brew', async () => {
      host.devices.set({ ...SANREMO, scale: false });
      await settle();
      tick(24);
      expect(line()).toBe('0:24');
    });
  });

  it('has reading and time at once as it comes into sight, not with the next frame', async () => {
    await create();
    host.plate().show(SHOT, { seconds: 24, milliseconds: 0 });
    expect(text('.weight .digits')).toBe('31,7');
    expect(text('.time .digits')).toBe('0:24');
    expect(share()).toBe('0.880');
  });

  describe('can be told', () => {
    it('to leave the scale out, and to count it again, with one key that stays', async () => {
      await create({ bluetooth_scale_ignore_weight_button_active: true });
      host.offers.set(new Set<BrewAction>(['ignoreWeight']));
      await settle();
      const key = find('app-target-bar button');
      expect(key.getAttribute('aria-label')).toBe(
        'Gewicht der Waage ignorieren',
      );
      key.click();
      host.state.set({ ...RUNNING, weightIgnored: true });
      host.offers.set(new Set<BrewAction>(['countWeight']));
      await settle();
      expect(find('app-target-bar button')).toBe(key);
      key.click();
      expect(host.pressed).toEqual(['ignoreWeight', 'countWeight']);
    });

    it('to set the pressure to zero before the start, large or small', async () => {
      await create();
      host.state.set({ phase: 'before' });
      host.offers.set(new Set<BrewAction>(['zeroPressure']));
      const devices = { ...NO_MACHINE, pressureSensor: true };
      for (const scale of [true, false]) {
        host.devices.set({ ...devices, scale });
        await settle();
        const key = find('.pressure button');
        expect(accessibleName(key)).toContain(de.A11Y.ZERO_PRESSURE);
        key.click();
      }
      expect(host.pressed).toEqual(['zeroPressure', 'zeroPressure']);
    });
  });

  describe('to a screen reader', () => {
    it('says each number with its name, in the order of the plate, and none as it changes', async () => {
      await create();
      measure(SHOT);
      tick(24);
      expect(accessibleName(find('app-live-plate'))).toBe(
        [
          'Gewicht 31,7 Gramm Brühzeit 0:24',
          'Ziel 36 Gramm',
          'Fluss 1,7 Gramm pro Sekunde',
          'Druck 7,0 Bar',
          'Temperatur 92,8 Grad Celsius',
          'Verhältnis 1 zu 1,8, Ziel 1 zu 2',
        ].join(' '),
      );
      expect(
        page().querySelectorAll('[aria-live], [role=status], [role=timer]')
          .length,
      ).toBe(0);
    });
  });

  it('says before the start what has no value yet', async () => {
    await create();
    host.state.set({ phase: 'before' });
    await settle();
    measure({ seconds: 0, weight: 0 });
    expect(accessibleName(find('app-readings'))).toBe(
      [
        'Fluss 0,0 Gramm pro Sekunde',
        'Druck kein Wert',
        'Temperatur kein Wert',
        'Verhältnis kein Wert, Ziel 1 zu 2',
      ].join(' '),
    );
  });

  describe('finds room', () => {
    /** Nothing reaches beyond the plate, but for what is hidden on purpose. */
    function expectInside(): void {
      const { left, right } = box('app-live-plate');
      for (const element of page().querySelectorAll(
        '.digits, small, .named, app-target-bar, app-note-line, .waits b',
      )) {
        const { left: from, right: to } = element.getBoundingClientRect();
        const name = `${element.className} ${element.textContent.trim()}`;
        expect(from)
          .withContext(name)
          .toBeGreaterThanOrEqual(left - 0.5);
        expect(to)
          .withContext(name)
          .toBeLessThanOrEqual(right + 0.5);
      }
    }

    it('at 320, with large text, and from right to left', async () => {
      await create({ bluetooth_scale_ignore_weight_button_active: true });
      host.warnings.set([NO_SENSOR]);
      host.offers.set(new Set<BrewAction>(['ignoreWeight']));
      measure(SHOT);
      tick(754);
      for (const width of [358, 296]) {
        host.width.set(width);
        for (const size of ['16px', '21px', '32px']) {
          document.documentElement.style.fontSize = size;
          for (const dir of ['ltr', 'rtl'] as const) {
            host.dir.set(dir);
            await settle();
            expectInside();
          }
        }
      }
    });

    it('for the word that the weight is ignored, and for what a lost scale means, also at large text', async () => {
      await create();
      const isSeen = (selector: string) => box(selector).width > 60;
      for (const [width, size] of [
        [358, '24px'],
        [358, '32px'],
        [296, '21px'],
        [296, '32px'],
      ] as const) {
        const name = `${width} ${size}`;
        host.width.set(width);
        document.documentElement.style.fontSize = size;
        host.state.set({ ...RUNNING, weightIgnored: true });
        await settle();
        expect(text('.target')).toBe('ignoriert');
        expect(isSeen('.target')).withContext(name).toBeTrue();
        expectInside();

        host.state.set(RUNNING);
        host.later.set({ scale: false });
        host.warnings.set([NO_SCALE]);
        await settle();
        expect(text('.lost .short')).toBe('Ohne Waage kein Stopp');
        expect(isSeen('.lost .short')).withContext(name).toBeTrue();
        expect(isSeen('.lost .long')).withContext(name).toBeFalse();
        expect(accessibleName(find('.lost')))
          .withContext('said whole all the same')
          .toBe('Waage nicht verbunden Ohne Waage stoppt die App nicht.');
        expect(getComputedStyle(find('.lost .long')).display).not.toBe('none');
        host.later.set(undefined);
        host.warnings.set([]);
      }
    });

    it('for the sentence of a wait at large text, of which one half is only said then', async () => {
      await create();
      host.devices.set({ scale: true, espresso: false });
      host.leadsTo.set(POUR);
      host.state.set({ phase: 'waiting', for: 'scale' });
      document.documentElement.style.fontSize = '32px';
      await settle();
      const [note, first, second] = ['p', 'p b', 'p span'].map(
        (part) => `.waits ${part}`,
      );
      expect(box(first).bottom).toBeLessThanOrEqual(box(note).bottom + 0.5);
      expect(box(second).left)
        .withContext('beside the plate, cut off')
        .toBeGreaterThanOrEqual(box(note).right - 0.5);
      expect(accessibleName(find(note))).toContain('startet die Uhr');
    });

    it('for the values beside the large numbers on a tablet', async () => {
      setScreen(1024, 768);
      await create();
      host.width.set(976);
      await settle();
      measure(SHOT);
      tick(24);
      expect(box('li.flow').left).toBeGreaterThan(box('.time').right);
      expect(box('app-target-bar').top).toBeGreaterThan(box('li.flow').bottom);
      const cells = box('li.flow').left;
      tick(754);
      expect(box('li.flow').left).toBe(cells);
    });

    it('from right to left as the picture in a mirror, its digits as ever', async () => {
      await create();
      host.dir.set('rtl');
      await settle();
      measure(SHOT);
      tick(24);
      const plate = box('app-live-plate');
      expect(box('.time .digits > span').left).toBeCloseTo(plate.left, 0);
      expect(plate.right - box('.weight small').right).toBeLessThan(2);
      expect(box('.weight .digits').right).toBeLessThanOrEqual(
        box('.weight small').left + 0.5,
      );
    });
  });
});
