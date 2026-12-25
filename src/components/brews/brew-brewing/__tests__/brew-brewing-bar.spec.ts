import { signal } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import type { StartCause } from '../../../../brew-session/rules/start-rules';
import { Brew } from '../../../../classes/brew/brew';
import { BrewBrewingComponent } from '../brew-brewing.component';

/**
 * The bar "Brewing" of the form drives the brew timer: each button does what
 * the timer's own button did, and a time taken is said with its value.
 */
describe('BrewBrewingComponent bar', () => {
  let component: BrewBrewingComponent;
  let timer: jasmine.SpyObj<{
    __startTimer: (_event: unknown, _cause?: StartCause) => void;
    startListening: () => void;
    pauseTimer: (_type: string) => void;
    __resumeTimer: () => void;
    reset: (_resetButtons: boolean) => void;
    __tareScale: () => void;
    ignoreScaleWeight: () => void;
    unignoreScaleWeight: () => void;
    bloomTime: () => void;
    dripTime: () => void;
  }>;
  let graph: jasmine.SpyObj<{
    deattachToScaleListening: () => void;
    giveUpScaleWait: () => void;
    awaitsShot: () => boolean;
    beginShot: () => void;
  }>;
  let announce: jasmine.Spy;
  const ignored = signal(false);
  const range = signal<{ nativeElement: HTMLElement } | undefined>(undefined);

  beforeEach(() => {
    timer = jasmine.createSpyObj('BrewTimerComponent', [
      '__startTimer',
      'startListening',
      'pauseTimer',
      '__resumeTimer',
      'reset',
      '__tareScale',
      'ignoreScaleWeight',
      'unignoreScaleWeight',
      'bloomTime',
      'dripTime',
    ]);
    const data = {} as Brew;
    timer.bloomTime.and.callFake(() => (data.coffee_blooming_time = 40));
    timer.dripTime.and.callFake(() => (data.coffee_first_drip_time = 52));
    graph = jasmine.createSpyObj('BrewBrewingGraphComponent', [
      'deattachToScaleListening',
      'giveUpScaleWait',
      'awaitsShot',
      'beginShot',
    ]);
    announce = jasmine.createSpy('announce');
    ignored.set(false);
    range.set(undefined);
    component = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data,
      timer,
      brewBrewingGraphEl: graph,
      announcer: { announce },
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

  it('starts, stops, resumes, resets and tares through the timer', () => {
    component.barPressed('start');
    expect(timer.__startTimer).toHaveBeenCalledTimes(1);
    component.barPressed('finish');
    expect(timer.pauseTimer).toHaveBeenCalledWith('button');
    component.barPressed('resume');
    expect(timer.__resumeTimer).toHaveBeenCalledTimes(1);
    component.barPressed('reset');
    expect(timer.reset).toHaveBeenCalledWith(true);
    component.barPressed('tare');
    expect(timer.__tareScale).toHaveBeenCalledTimes(1);
  });

  it('waits for the scale, and starts at once without waiting any longer', () => {
    component.barPressed('waitForScale');
    expect(timer.startListening).toHaveBeenCalledTimes(1);

    component.barPressed('startNow');
    expect(graph.deattachToScaleListening).toHaveBeenCalledTimes(1);
    expect(timer.__startTimer).toHaveBeenCalledOnceWith(undefined, 'startNow');
  });

  it('stops waiting for the scale, which the timer has no part in, and says so', () => {
    component.barPressed('stopWaiting');
    expect(graph.giveUpScaleWait).toHaveBeenCalledTimes(1);
    expect(timer.reset).not.toHaveBeenCalled();
    expect(announce).toHaveBeenCalledOnceWith(
      'BREW_BAR.WAITING_FOR_SCALE_STOPPED',
    );
  });

  it('ignores the weight of the scale, and takes it again', () => {
    component.barPressed('ignore');
    expect(timer.ignoreScaleWeight).toHaveBeenCalledTimes(1);

    expect(announce).toHaveBeenCalledWith('LIVE.WEIGHT_IGNORED');

    ignored.set(true);
    component.barPressed('ignore');
    expect(timer.unignoreScaleWeight).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('LIVE.WEIGHT_TAKEN');
  });

  it('takes the first drip the scale detects and says so', () => {
    const setDrip = spyOn(component, 'setCoffeeDripTime');

    component.firstDripDetected();

    expect(setDrip).toHaveBeenCalledOnceWith(undefined, 'scale');
    expect(announce).toHaveBeenCalledOnceWith('LIVE.FIRST_DRIP');
  });

  it('takes the bloom and the first drip time and says each with its value', () => {
    component.barPressed('bloom');
    expect(timer.bloomTime).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Blooming-Zeit, 0:40');

    component.barPressed('drip');
    expect(timer.dripTime).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Erster Kaffeetropfen, 0:52');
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

  it('opens the import and starts the timer by hand beside it', () => {
    const importShot = jasmine.createSpy('importShot').and.resolveTo();
    Object.assign(component, {
      brewBrewingPreparationDeviceEl: { importShot },
    });

    component.barPressed('import');
    expect(importShot).toHaveBeenCalledTimes(1);

    component.barPressed('timer');
    expect(timer.__startTimer).toHaveBeenCalledTimes(1);
  });

  it('times a shot by hand that the machine does not report, and stops waiting for it', () => {
    graph.awaitsShot.and.returnValue(true);

    component.barPressed('timer');
    expect(graph.beginShot).toHaveBeenCalledTimes(1);
    expect(timer.__startTimer).not.toHaveBeenCalled();
    expect(announce).toHaveBeenCalledOnceWith('BREW_BAR.TIMER_STARTED');

    announce.calls.reset();
    component.barPressed('stopWaiting');
    expect(timer.reset).toHaveBeenCalledOnceWith(true);
    expect(announce).toHaveBeenCalledOnceWith('BREW_BAR.WAITING_STOPPED');
  });

  it('opens the import also without a timer', () => {
    const importShot = jasmine.createSpy('importShot').and.resolveTo();
    Object.assign(component, {
      timer: undefined,
      brewBrewingPreparationDeviceEl: { importShot },
    });

    component.barPressed('import');
    expect(importShot).toHaveBeenCalledTimes(1);
  });

  it('does nothing without a timer', () => {
    Object.assign(component, { timer: undefined });
    expect(() => component.barPressed('start')).not.toThrow();
  });
});
