import { TestBed } from '@angular/core/testing';

import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { FakeScale } from '../../../../stores/devices/__tests__/fake-devices';
import { UplotRenderer } from '../../graph/uplot-renderer';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { configureGraph, graphOn } from './graph-on';

/** What the graph draws of the devices of its brew, from the first render on. */
describe('BrewBrewingGraphComponent devices on the first render', () => {
  let hand: SessionByHand;
  let setAwaited: jasmine.Spy;

  beforeEach(() => {
    spyOn(UplotRenderer.prototype, 'mount').and.resolveTo();
    setAwaited = spyOn(UplotRenderer.prototype, 'setAwaited');
    hand = new SessionByHand();
    configureGraph(() => hand);
  });

  afterEach(() => hand.run.dispose());

  const awaited = () => setAwaited.calls.mostRecent().args[0] as Set<string>;

  it('hands the series of the connected scale to the graph before the start', async () => {
    hand.connect(new FakeScale());
    const fixture = graphOn(hand);
    fixture.componentInstance.redrawGraph();
    await fixture.whenStable();

    expect(awaited()).toEqual(
      new Set(['weight', 'flowPerSecond', 'realtimeFlow']),
    );
  });

  it('makes no room any more for a scale that goes before the brew', async () => {
    hand.connect(new FakeScale());
    const fixture = graphOn(hand);
    fixture.componentInstance.redrawGraph();
    await fixture.whenStable();

    hand.connect(null);
    TestBed.tick();
    expect(awaited()).toEqual(new Set());
  });

  describe('a machine that connects after the graph was drawn', () => {
    let component: BrewBrewingGraphComponent;
    let redraw: jasmine.Spy;

    beforeEach(() => {
      component = graphOn(hand).componentInstance;
      redraw = spyOn(component, 'redrawGraph').and.callThrough();
    });

    async function connectSanremo(): Promise<void> {
      // The Sanremo YOU answers its connection check after the graph is drawn.
      await Promise.resolve(true);
      hand.connectMachine({
        type: PreparationDeviceType.SANREMO_YOU,
        connected: true,
        driver: {},
      });
      TestBed.tick();
    }

    it('has its series drawn', async () => {
      expect(redraw).not.toHaveBeenCalled();
      await connectSanremo();
      expect(redraw).toHaveBeenCalledTimes(1);
    });

    it('draws anew when the machine goes, but not for the same machine again', async () => {
      await connectSanremo();
      await connectSanremo();
      expect(redraw).toHaveBeenCalledTimes(1);

      hand.connectMachine({
        type: PreparationDeviceType.SANREMO_YOU,
        connected: false,
      });
      TestBed.tick();

      expect(redraw).toHaveBeenCalledTimes(2);
    });

    it('keeps the graph of a running brew', async () => {
      hand.run.clock.start();

      await connectSanremo();

      expect(redraw).not.toHaveBeenCalled();
    });

    it('hands the machine series to the graph before the start, and takes them back as it goes', async () => {
      component.redrawGraph();
      await connectSanremo();
      expect(awaited()).toEqual(
        new Set([
          'pressure',
          'temperature',
          'waterDispensed',
          'waterDispensedFlowSecond',
        ]),
      );

      hand.connectMachine(undefined);
      TestBed.tick();
      expect(awaited()).toEqual(new Set());
    });
  });

  describe('when another method is chosen', () => {
    let redraw: jasmine.Spy;
    let component: BrewBrewingGraphComponent;

    beforeEach(() => {
      component = graphOn(hand).componentInstance;
      redraw = spyOn(component, 'redrawGraph');
    });

    it('draws the empty graph anew, whose pressure is there for an espresso only', () => {
      component.redrawUnlessRuns();
      expect(redraw).toHaveBeenCalledTimes(1);
    });

    it('keeps drawing a running brew as it is', () => {
      hand.run.clock.start();
      component.redrawUnlessRuns();
      expect(redraw).not.toHaveBeenCalled();
    });
  });
});
