import { signal } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import type {
  BrewAction,
  BrewBusy,
} from '../../../../brew-session/brew-session';
import { Brew } from '../../../../classes/brew/brew';
import type { BrewBarAction } from '../../../../interfaces/brew/brew-bar';
import { BrewBrewingComponent } from '../brew-brewing.component';

/**
 * The bar "Brewing" of the form asks its session for all that the brew offers, and says what a
 * screen reader has to know of it. What each action does is in brew-actions.spec.ts.
 */
describe('BrewBrewingComponent bar', () => {
  let component: BrewBrewingComponent;
  let asked: BrewAction[];
  let awaitsShot: boolean;
  let busy: BrewBusy | null;
  let announce: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  const ignored = signal(false);
  const range = signal<{ nativeElement: HTMLElement } | undefined>(undefined);

  beforeEach(() => {
    const data = {} as Brew;
    [asked, awaitsShot, busy] = [[], false, null];
    const session = {
      offers: () => new Set([awaitsShot ? 'startNow' : 'start']),
      press: (action: BrewAction) => {
        asked.push(action);
        if (action === 'bloom') {
          data.coffee_blooming_time = 40;
        }
        if (action === 'firstDrip') {
          data.coffee_first_drip_time = 52;
        }
      },
      busy: () => busy,
      progress: { awaitsShot: () => awaitsShot },
    };
    announce = jasmine.createSpy('announce');
    showInfoToast = jasmine.createSpy('showInfoToast');
    ignored.set(false);
    range.set(undefined);
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data,
      timer: {},
      session: () => session,
      announcer: { announce },
      uiToast: { showInfoToast },
      translate: {
        instant: (key: string) =>
          ({
            BREW_DATA_COFFEE_BLOOMING_TIME: 'Blooming-Zeit',
            BREW_DATA_COFFEE_FIRST_DRIP_TIME: 'Erster Kaffeetropfen',
          })[key] ?? key,
      } as unknown as TranslateService,
      barIgnored: ignored,
      ratingRange: range,
    }) as BrewBrewingComponent;
  });

  it('asks for what each of its buttons says', () => {
    const buttons: readonly BrewBarAction[] = [
      'start',
      'waitForMachine',
      'waitForScale',
      'startNow',
      'finish',
      'resume',
      'reset',
      'tare',
    ];
    buttons.forEach((button) => component.barPressed(button));

    expect(asked).toEqual(buttons as readonly BrewAction[] as BrewAction[]);
    expect(announce).not.toHaveBeenCalled();
  });

  it('says that the machine is still looked for, where a start is asked for by then', () => {
    busy = { why: 'machine' };
    component.barPressed('start');
    component.barPressed('timer');

    expect(asked).toEqual([]);
    expect(showInfoToast.calls.allArgs()).toEqual([
      ['BREW_BAR.LOOKING_FOR_MACHINE'],
      ['BREW_BAR.LOOKING_FOR_MACHINE'],
    ]);

    component.barPressed('tare');
    expect(asked).toEqual(['tare']);
  });

  it('stops waiting for the scale and says so', () => {
    component.barPressed('stopWaiting');
    expect(asked).toEqual(['stopWaiting']);
    expect(announce).toHaveBeenCalledOnceWith(
      'BREW_BAR.WAITING_FOR_SCALE_STOPPED',
    );
  });

  it('ignores the weight of the scale, and takes it again', () => {
    component.barPressed('ignore');
    expect(announce).toHaveBeenCalledWith('LIVE.WEIGHT_IGNORED');

    ignored.set(true);
    component.barPressed('ignore');
    expect(announce).toHaveBeenCalledWith('LIVE.WEIGHT_TAKEN');
    expect(asked).toEqual(['ignoreWeight', 'countWeight']);
  });

  it('takes the bloom and the first drip time and says each with its value', () => {
    component.barPressed('bloom');
    expect(announce).toHaveBeenCalledWith('Blooming-Zeit, 0:40');

    component.barPressed('drip');
    expect(announce).toHaveBeenCalledWith('Erster Kaffeetropfen, 0:52');
    expect(asked).toEqual(['bloom', 'firstDrip']);
  });

  it('takes the focus to the rating', () => {
    component.barPressed('rate');

    const rating = document.createElement('div');
    rating.tabIndex = -1;
    const scrolled = jasmine.createSpy('scrollIntoView');
    rating.scrollIntoView = scrolled;
    document.body.appendChild(rating);
    range.set({ nativeElement: rating });
    try {
      component.barPressed('rate');
      expect(document.activeElement).toBe(rating);
      expect(scrolled).toHaveBeenCalled();
    } finally {
      rating.remove();
    }
  });

  it('opens the import, also without a timer, and starts the timer by hand beside it', () => {
    const importShot = jasmine.createSpy('importShot').and.resolveTo();
    Object.assign(component, {
      brewBrewingPreparationDeviceEl: { importShot },
    });

    component.barPressed('timer');
    expect(asked).toEqual(['start']);
    Object.assign(component, { timer: undefined });
    component.barPressed('import');
    expect(importShot).toHaveBeenCalledTimes(1);
  });

  it('times a shot by hand that the machine does not report, and stops waiting for it', () => {
    awaitsShot = true;

    component.barPressed('timer');
    expect(announce).toHaveBeenCalledOnceWith('BREW_BAR.TIMER_STARTED');

    announce.calls.reset();
    component.barPressed('stopWaiting');
    expect(announce).toHaveBeenCalledOnceWith('BREW_BAR.WAITING_STOPPED');
    expect(asked).toEqual(['startNow', 'stopWaiting']);
  });
});
