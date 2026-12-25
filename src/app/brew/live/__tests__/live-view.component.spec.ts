import {
  Component,
  computed,
  signal,
  ViewEncapsulation,
  type WritableSignal,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Settings } from '../../../../classes/settings/settings';
import { FlowSeriesBuffer } from '../../../../components/brews/graph/flow-series-buffer';
import type { ISettings } from '../../../../interfaces/settings/iSettings';
import { ThemeService } from '../../../../services/theme/theme.service';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import type { DeviceWarning } from '../../../../stores/brews/device-warning-rules';
import {
  livePlate,
  type BrewTarget,
} from '../../../../stores/brews/live-view-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { useScreen } from '../../../../test-utils/screen-size';
import { sourcesWith } from '../../../../test-utils/sources-with';
import { StandInSession } from '../../../../test-utils/stand-in-session';
import { stepFrames } from '../../../../test-utils/stepped-frames';
import { buttonsIn, tap } from '../../../../test-utils/tap';
import type { Told } from '../../brew-form/told';
import type { LiveParts } from '../live-parts';
import { LiveViewComponent } from '../live-view.component';

const ESPRESSO = { scale: true, pressureSensor: true, thermometer: true };
const AT_36: BrewTarget = { grams: 36, by: 'webhook' };
const NO_SENSOR: DeviceWarning = {
  devices: ['pressureSensor'],
  text: 'Pressure sensor not connected',
};

/** The screen of a phone, with the tokens and shared classes of the app. */
@Component({
  imports: [LiveViewComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  // Of the styles that tests do not load: the font of the app, its reset and what only a screen
  // reader reads.
  styles: `
    .screen {
      display: grid;
      font-family: Inter;
    }
    .visually-hidden {
      position: absolute;
      clip-path: inset(50%);
      width: 1px;
      overflow: hidden;
      white-space: nowrap;
    }
    * {
      box-sizing: border-box;
    }
  `,
  template: `<div
    class="screen"
    [style.width.px]="width()"
    [style.height.px]="height()"
  >
    <app-live-view
      title="Sanremo YOU · P1"
      [session]="session"
      [parts]="parts()"
      [layout]="layout()"
      [target]="target()"
      [dose]="18"
      [result]="result()"
      [warnings]="warnings()"
      [buffer]="buffer"
      [reference]="reference()"
      [open]="open()"
      [rests]="rests()"
      (room)="room.set($event)"
      (closed)="closed = closed + 1"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly session = new StandInSession();
  public readonly buffer = new FlowSeriesBuffer();
  public readonly width = signal(390);
  public readonly height = signal(700);
  public readonly parts = signal<LiveParts>('both');
  public readonly target = signal<BrewTarget | null>(AT_36);
  public readonly result = signal<number | undefined>(undefined);
  public readonly warnings = signal<readonly DeviceWarning[]>([]);
  public readonly reference = signal<FlowSeriesBuffer | null>(null);
  public readonly open = signal(true);
  public readonly rests = signal(false);
  public readonly room = signal(4);
  public readonly layout = computed(() =>
    livePlate(this.session.sources(), {
      phase: this.session.state().phase,
      target: this.target(),
      dose: 18,
      firstDrip: undefined,
      result: this.result(),
      room: this.room(),
    }),
  );
  public readonly told: Told[] = [];
  public closed = 0;
}

describe('the live view of a brew', () => {
  useScreen(390, 844);

  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let settings: WritableSignal<ISettings>;

  const view = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      'app-live-view',
    );
  const find = (selector: string) => {
    const found = view().querySelector<HTMLElement>(selector);
    if (!found) {
      throw new Error(`There is no ${selector}`);
    }
    return found;
  };
  const has = (selector: string) => view().querySelector(selector) !== null;
  const box = (selector: string) => find(selector).getBoundingClientRect();
  const keys = () => buttonsIn(view()).map(({ name }) => name);
  /** A value as it stands there, without its name and its unit. */
  const digits = (value: string) =>
    find(`.${value} .digits`).textContent.replaceAll('\u00a0', ' ').trim();
  /** The smaller ones, in their order. */
  const values = () =>
    [...view().querySelectorAll('app-readings li')].map(
      ({ className }) => className,
    );
  /** What is measured goes into the page with the next frame. */
  const drawn = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => requestAnimationFrame(resolve));
  };
  const set = async (change: () => void) => {
    change();
    await drawn();
  };

  beforeEach(async () => {
    runFramesAtOnce();
    settings = signal(new Settings());
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService({ lang: 'en' }),
        { provide: SettingsStore, useValue: { settings } },
        { provide: ThemeService, useValue: { dark: signal(false) } },
        { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
      ],
    });
    TestBed.inject(TranslateService).setTranslation('en', en);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    host.session.sources.set(sourcesWith(ESPRESSO));
    document.body.append(fixture.nativeElement as HTMLElement);
    await drawn();
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    host.session.dispose();
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('is a part of the page with a name, and has the brew as its heading', () => {
    expect(view().getAttribute('role')).toBe('region');
    expect(view().ariaLabel).toBe('Live view');
    expect(find('h1').textContent).toBe('Sanremo YOU · P1');
  });

  it('is ready before the start, with a way to choose a curve to brew against', async () => {
    host.session.send({ weight: 0, pressure: 0, temperature: 93 });
    await drawn();
    expect(digits('weight')).toBe('0.0');
    expect(digits('time')).toBe('0:00');
    expect(digits('temperature')).toBe('93.0');

    tap(view(), 'Choose reference curve');
    expect(host.told).toEqual([{ do: 'open', sheet: 'reference' }]);

    await set(() => host.reference.set(new FlowSeriesBuffer()));
    expect(keys()).not.toContain('Choose reference curve');
  });

  it('has its chart one task after the rest, unless somebody is quicker', async () => {
    const frames = stepFrames();
    const made = async (open: boolean) => {
      const other = TestBed.createComponent(HostComponent);
      other.componentInstance.open.set(open);
      const charts = () =>
        (other.nativeElement as HTMLElement).querySelectorAll('app-live-chart')
          .length;
      other.detectChanges();
      const atOnce = charts();
      frames.next();
      await new Promise((resolve) => setTimeout(resolve));
      other.detectChanges();
      const later = charts();
      other.componentInstance.session.dispose();
      other.destroy();
      return [atOnce, later];
    };
    expect(await made(false)).toEqual([0, 1]);
    expect(await made(true)).toEqual([1, 1]);
  });

  it('leads back, and to what can be set in it', () => {
    tap(view(), 'Back to the brew');
    expect(host.closed).toBe(1);

    tap(view(), 'View');
    expect(host.told).toEqual([{ do: 'open', sheet: 'view' }]);
  });

  it('says what it waits for in place of the smaller values', async () => {
    await set(() => host.session.wait('scale'));
    expect(find('.waits p').textContent).toContain('Waiting for 0.1');
    expect(keys()).not.toContain('Choose reference curve');
  });

  it('is the clock alone where nothing measures the brew', async () => {
    host.session.sources.set(sourcesWith({}));
    host.target.set(null);
    await set(() => host.parts.set('clock'));
    await set(() => host.session.start());
    await set(() => host.session.clock.set({ seconds: 72, milliseconds: 0 }));

    expect(digits('time')).toBe('1:12');
    expect(has('app-live-chart')).toBeFalse();
    expect(values()).toEqual([]);
    expect(keys()).toEqual(['Back to the brew']);
  });

  it('keeps the place of a value whose device has gone, and says what is missing', async () => {
    host.session.start();
    host.session.send({ weight: 31.7, flow: 1.7, temperature: 92.8 });
    host.session.sources.set(sourcesWith(ESPRESSO, { pressureSensor: false }));
    await set(() => host.warnings.set([NO_SENSOR]));

    expect(values()).toEqual(['flow', 'pressure', 'temperature', 'ratio']);
    expect(digits('pressure')).toBe('–');
    expect(digits('weight')).toBe('31.7');
    expect(find('app-note-line').textContent).toContain(NO_SENSOR.text);
  });

  it('has a place for each weight of a scale with two', async () => {
    host.session.sources.set(
      sourcesWith({ scale: true, twoWeights: true, espresso: false }),
    );
    host.session.start();
    host.session.send({
      weight: 163.2,
      flow: 1.9,
      secondWeight: 122.4,
      secondFlow: 1.3,
    });
    await drawn();

    expect(digits('weight')).toBe('163.2');
    expect(digits('secondWeight')).toBe('122.4');
    expect(values()).toEqual(['flow', 'secondWeight', 'secondFlow', 'ratio']);
  });

  it('gives the weight of the shot once it is over, not that of the lifted cup', async () => {
    host.session.start();
    host.session.send({ weight: 36.2 });
    host.session.stop();
    await set(() => host.result.set(36.2));
    host.session.send({ weight: 0, counted: 0 });
    await drawn();
    expect(digits('weight')).toBe('36.2');
  });

  describe('closed', () => {
    beforeEach(async () => {
      await set(() => host.open.set(false));
    });

    const changesOf = async (change: () => Promise<void> | void) => {
      const watch = new MutationObserver(() => undefined);
      watch.observe(view(), {
        attributes: true,
        characterData: true,
        childList: true,
        subtree: true,
      });
      await change();
      await drawn();
      const changes = watch.takeRecords().length;
      watch.disconnect();
      return changes;
    };

    it('is out of sight and out of reach', () => {
      expect(view().inert).toBeTrue();
      expect(getComputedStyle(view()).visibility).toBe('hidden');
    });

    it('takes in what is changed before the brew, so the start has nothing left to build', async () => {
      const weightOnly = sourcesWith({ scale: true });
      await set(() => host.session.sources.set(weightOnly));
      expect(has('li.pressure')).toBeFalse();

      const atStart = await changesOf(() => host.open.set(true));
      // Its own two attributes, and the numbers of the moment.
      expect(atStart).toBeLessThan(4);
    });

    it('rests in a brew that is followed elsewhere, and is up to date as it opens', async () => {
      host.session.start();
      await set(() => host.rests.set(true));
      const changes = await changesOf(() => {
        for (let grams = 1; grams < 30; grams++) {
          host.session.send({ weight: grams, flow: 2, pressure: 9 });
        }
        host.session.ignoreWeight(true);
        host.session.clock.set({ seconds: 14, milliseconds: 0 });
      });
      expect(changes).toBe(0);

      host.rests.set(false);
      await set(() => host.open.set(true));
      expect(digits('weight')).toBe('29.0');
      expect(digits('pressure')).toBe('9.0');
      expect(digits('time')).toBe('0:14');
    });
  });

  describe('on its screen', () => {
    it('gives the chart what title and numbers leave', () => {
      const [head, panel, graph] = ['app-header', '.panel', '.graph'].map(box);
      expect(panel.top).toBeCloseTo(head.bottom, 0);
      expect(graph.top).toBeCloseTo(panel.bottom, 0);
      expect(graph.bottom).toBeCloseTo(
        view().getBoundingClientRect().bottom,
        0,
      );
      expect(view().scrollHeight).toBe(view().clientHeight);
    });

    it('scrolls below its title where the text leaves the chart no room', async () => {
      document.documentElement.style.fontSize = '200%';
      host.width.set(320);
      await set(() => host.height.set(480));
      expect(view().scrollHeight).toBeGreaterThan(view().clientHeight);
      expect(box('.graph').height).toBeGreaterThan(150);

      const { top } = box('app-header');
      view().scrollTop = 100;
      expect(box('app-header').top).toBe(top);
      expect(view().scrollWidth).toBe(view().clientWidth);
    });
  });
});
