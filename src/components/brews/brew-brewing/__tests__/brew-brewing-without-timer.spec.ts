import { signal } from '@angular/core';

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
    const component = Object.assign(
      Object.create(BrewBrewingComponent.prototype),
      {
        data: new Brew(),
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

  for (const event of [
    'AUTO_START_PRESSURE',
    'AUTO_START_TEMPERATURE',
    'AUTO_LISTEN_SCALE',
    undefined,
  ]) {
    it(`starts no recording on ${event ?? 'a button'}`, async () => {
      const { component, graph } = brewing(undefined);

      await expectAsync(component.timerStartPressed(event)).toBeResolved();
      expect(graph.timerStartPressed).not.toHaveBeenCalled();
      expect(graph.timerStarted).not.toHaveBeenCalled();
    });
  }

  it('starts the hidden timer of the barista mode', async () => {
    const timer = { startTimer: jasmine.createSpy('startTimer') };
    const { component, graph } = brewing(timer);

    await component.timerStartPressed('AUTO_START_PRESSURE');

    expect(graph.timerStarted).toHaveBeenCalledOnceWith('AUTO_START_PRESSURE');
    expect(timer.startTimer).toHaveBeenCalledTimes(1);
  });
});
