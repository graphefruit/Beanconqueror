import { signal, type DestroyRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import german from '../../../../../assets/i18n/de.json';
import { SanremoApiError } from '../../../../../classes/preparationDevice/sanremo/sanremo-api';
import type { YoumodState } from '../../../../../classes/preparationDevice/sanremo/youmod-telemetry';
import { Announcer } from '../../../../../services/a11y/announcer.service';
import type { SanremoTelemetry } from '../../../../../stores/sanremo/sanremo-machine-rules';
import { SanremoMachines } from '../../../../../stores/sanremo/sanremo-machines.service';
import { SanremoTemperaturesComponent } from '../sanremo-temperatures.component';

/** What the machine holds; a value that it refuses to give is an error. */
type Held = Record<
  'coffeeBoiler' | 'group' | 'steam',
  number | SanremoApiError
>;

interface Writes {
  readonly write: (key: string, value: number) => Promise<unknown>;
}

describe('SanremoTemperaturesComponent', () => {
  let fixture: ComponentFixture<SanremoTemperaturesComponent>;
  let held: Held;
  let sent: string[];
  let released: number;
  let isThere: boolean;
  let mayWrite = true;
  const telemetry = signal<SanremoTelemetry | undefined>(undefined);

  const read = (key: keyof Held): Promise<number> => {
    const value = held[key];
    return typeof value === 'number'
      ? Promise.resolve(value)
      : Promise.reject(value);
  };
  const device = {
    getApiTemperature: (target: 'coffeeBoiler' | 'group') => read(target),
    getSteamPressure: () => read('steam'),
    setApiTemperature: (target: 'coffeeBoiler' | 'group', value: number) => {
      sent.push(`${target} ${value}`);
      held[target] = value;
      return Promise.resolve();
    },
    setSteamPressure: (value: number) => {
      sent.push(`steam ${value}`);
      held.steam = value;
      return Promise.resolve();
    },
  };

  beforeEach(() => {
    held = { coffeeBoiler: 93, group: 92, steam: 1.5 };
    sent = [];
    released = 0;
    isThere = true;
    telemetry.set({ coffeeCelsius: 93.1, steamBar: 1.4 } as SanremoTelemetry);
    TestBed.configureTestingModule({
      imports: [SanremoTemperaturesComponent],
      providers: [
        provideTranslateService(),
        { provide: Announcer, useValue: { announce: () => undefined } },
        {
          provide: SanremoMachines,
          useValue: {
            use: (uuid: string, end: DestroyRef) => {
              if (!isThere || uuid !== 'lever') {
                return undefined;
              }
              end.onDestroy(() => released++);
              const youmod = signal<YoumodState>({ detected: false });
              return { device, telemetry, youmod };
            },
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', german);
    translate.use('de');
  });
  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(SanremoTemperaturesComponent);
    fixture.componentRef.setInput('method', 'lever');
    fixture.componentRef.setInput('mayWrite', () => mayWrite);
    document.body.append(element());
    await settled();
  }
  async function settled(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }
  }
  const element = () => fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    [...element().querySelectorAll(selector)].map((part) =>
      part.textContent?.trim(),
    );
  // In the language of the page, which a test does not set.
  const fields = () =>
    [...element().querySelectorAll<HTMLInputElement>('app-stepper input')].map(
      ({ value }) => Number(value),
    );

  it('has what the machine is set to, each with its range and what it is right now', async () => {
    await open();

    expect(texts('h1')).toEqual(['Temperaturen und Dampf']);
    expect(texts('.sr-label')).toEqual([
      'Kaffeeboiler',
      'Brühgruppe',
      'Dampfdruck',
    ]);
    expect(texts('.sr-value')).toEqual([
      '80–110\u00a0°C · ist 93,1\u00a0°C',
      '80–110\u00a0°C',
      '0,5–2,5\u00a0bar · ist 1,4\u00a0bar',
    ]);
    expect(fields()).toEqual([93, 92, 1.5]);
  });

  it('says that it asks the machine until that has answered', async () => {
    let answer: (value: number) => void = () => undefined;
    spyOn(device, 'getSteamPressure').and.returnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    await open();
    expect(texts('[role="status"]')).toEqual(['Fragt die Maschine …']);
    expect(fields()).toEqual([]);

    answer(1.5);
    await settled();
    expect(fields().length).toBe(3);
  });

  it('leaves out what the machine does not tell', async () => {
    held.coffeeBoiler = new SanremoApiError('REJECTED');
    await open();

    expect(texts('.sr-label')).toEqual(['Brühgruppe', 'Dampfdruck']);
  });

  it('says so where the machine answers nothing, or is none any more', async () => {
    const away = new SanremoApiError('UNREACHABLE');
    held = { coffeeBoiler: away, group: away, steam: away };
    await open();
    expect(texts('[role="status"]')).toEqual(['Maschine nicht erreichbar']);

    element().remove();
    isThere = false;
    await open();
    expect(texts('[role="status"]')).toEqual(['Maschine nicht erreichbar']);
  });

  it('sends what was changed, and nothing else', async () => {
    await open();
    element()
      .querySelector<HTMLButtonElement>('app-stepper button:last-of-type')
      ?.click();
    await settled();
    element().querySelector<HTMLElement>('ion-footer ion-button')?.click();
    await settled();

    expect(sent).toEqual(['coffeeBoiler 93.1']);
  });

  it('sends nothing more once it may not, or is closed', async () => {
    for (const ends of [() => (mayWrite = false), () => fixture.destroy()]) {
      sent = [];
      mayWrite = true;
      await open();
      const write = (fixture.componentInstance as unknown as Writes).write;

      await write('coffee', 94);
      ends();
      await expectAsync(write('group', 93)).toBeRejected();

      expect(sent).toEqual(['coffeeBoiler 94']);
      element().remove();
    }
  });

  it('gives the machine back as it closes', async () => {
    await open();
    expect(released).toBe(0);

    fixture.destroy();
    expect(released).toBe(1);
  });
});
