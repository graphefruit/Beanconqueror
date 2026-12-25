import { signal } from '@angular/core';

import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { Brew } from '../../../../classes/brew/brew';
import { NO_SUPPLIERS } from '../../../../test-utils/no-suppliers';
import { BrewBrewingComponent } from '../brew-brewing.component';

describe('BrewBrewingComponent without the brew time parameter', () => {
  function brewing(timer: { startTimer: jasmine.Spy } | undefined) {
    const graph = jasmine.createSpyObj('BrewBrewingGraphComponent', [
      'timerStartPressed',
      'timerStarted',
      'awaitsShot',
    ]);
    graph.sources = () => NO_SUPPLIERS;
    graph.timerStartPressed.and.resolveTo(true);
    const { run } = new SessionByHand();
    graph.timerStarted.and.callFake(() => run.progress.begins());
    const component = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      {
        data: new Brew(),
        session: () => run,
        measured: new Map(),
        settings: { brew_timer_start_delay_active: false },
        platform: { is: () => true },
        brewBrewingGraphEl: graph,
        scaleRecording: signal(false),
        timer: timer && {
          ...timer,
          isTimerRunning: () => false,
        },
      },
    ) as BrewBrewingComponent;
    spyOn(component, 'checkChanges').and.stub();
    return { component, graph };
  }

  for (const cause of [
    'pressure',
    'temperature',
    'scaleWeight',
    'button',
  ] as const) {
    it(`starts no recording on ${cause}`, async () => {
      const { component, graph } = brewing(undefined);

      await expectAsync(component.timerStartPressed(cause)).toBeResolved();
      expect(graph.timerStartPressed).not.toHaveBeenCalled();
      expect(graph.timerStarted).not.toHaveBeenCalled();
    });
  }

  it('starts the hidden timer of the barista mode', async () => {
    const timer = { startTimer: jasmine.createSpy('startTimer') };
    const { component, graph } = brewing(timer);

    await component.timerStartPressed('pressure');

    expect(graph.timerStarted).toHaveBeenCalledOnceWith('pressure');
    expect(timer.startTimer).toHaveBeenCalledTimes(1);
  });
});
