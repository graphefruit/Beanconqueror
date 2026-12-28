import type { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { TranslateService } from '@ngx-translate/core';

import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import type { Brew } from '../../../../classes/brew/brew';
import type { Box, ChartAnnotation } from '../../graph/brew-chart-port';
import { GraphMarkButtonComponent } from '../../graph/graph-mark-button/graph-mark-button.component';
import { UplotRenderer } from '../../graph/uplot-renderer';
import type { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';
import { configureGraph, espressoOf, graphOn, wordsOf } from './graph-on';

const TEXTS: Record<string, string> = {
  BREW_DATA_COFFEE_FIRST_DRIP_TIME: 'First drip time',
  GRAPH_MARK_STOP_AT_WEIGHT: 'Stop at weight {{weight}} g',
  'A11Y.FLOW_PROFILE_GRAPH': 'Flow profile graph',
  'A11Y.GRAPH_VALUES_AS_TEXT': '{{graph}}.',
  'A11Y.GRAPH_MARKS': 'Marked: {{marks}}.',
  'A11Y.GRAPH_MARK_AT': '{{name}} at {{time}}',
  'A11Y.GRAPH_MARK_STOP_AT_WEIGHT': 'Stop at weight {{weight}} grams',
  'A11Y.GRAPH_MARK_CHANGE': '{{name}} {{time}}, change',
};

/** The marks of the brew form's graph: blooming, first drip, stop weight. */
describe('BrewBrewingGraphComponent marks', () => {
  let hand: SessionByHand;
  let fixture: ComponentFixture<BrewBrewingGraphComponent>;
  let component: BrewBrewingGraphComponent;
  let data: Brew;
  let setAnnotations: jasmine.Spy;
  let changeFirstDrip: jasmine.Spy;
  let hasField: boolean;
  /** Where each graph has the label of the first drip. */
  let boxes: Map<unknown, Box>;

  beforeEach(async () => {
    boxes = new Map();
    hasField = true;
    changeFirstDrip = jasmine.createSpy('changeFirstDrip');
    spyOn(UplotRenderer.prototype, 'mount').and.resolveTo();
    spyOn(UplotRenderer.prototype, 'markBox').and.callFake(function (
      this: UplotRenderer,
    ) {
      return boxes.get(this) ?? null;
    });
    hand = new SessionByHand();
    data = espressoOf();
    configureGraph(
      () => hand,
      [
        {
          provide: TranslateService,
          useValue: wordsOf((key, params = {}) =>
            (TEXTS[key] ?? key).replace(/{{(\w+)}}/g, (_, n) => params[n]),
          ),
        },
      ],
    );
    fixture = graphOn(hand, {
      data,
      stop: () => ({ machineEnds: false, webhookTarget: 36 }),
      hasFirstDripField: () => hasField,
      changeFirstDrip,
    });
    component = fixture.componentInstance;
    component.redrawGraph();
    await component.showMaximized(document.createElement('div'), 300, 200);
    setAnnotations = spyOn(UplotRenderer.prototype, 'setAnnotations');
  });

  afterEach(() => hand.run.dispose());

  const dripAt = (seconds: number) => {
    data.coffee_first_drip_time = seconds;
    component.ngDoCheck();
  };
  const handed = () =>
    setAnnotations.calls
      .allArgs()
      .map(([marks]) => marks as readonly ChartAnnotation[]);

  it('go to both graphs only when they change', () => {
    dripAt(7);
    dripAt(7);
    expect(handed().length).withContext('one for each graph').toBe(2);
    expect(new Set(setAnnotations.calls.all().map(({ object }) => object)).size)
      .withContext('different graphs')
      .toBe(2);
    expect(handed()[0][0]).toEqual({
      id: 'firstDrip',
      kind: 'vline',
      t: 7,
      label: 'First drip time',
      symbol: 'drop',
      tappable: true,
    });

    dripAt(8);
    expect(handed().length).toBe(4);
  });

  it('are named for screen readers, with a button for the first drip', () => {
    dripAt(7);
    expect(component.graphLabel()).toBe(
      'Flow profile graph. Marked: First drip time at 0:07, Stop at weight 36.0 grams.',
    );
    expect(component.firstDripButton()).toBe('First drip time 0:07, change');
  });

  it('have the weight at which the brew stops, as the form says it', () => {
    dripAt(7);
    expect(handed()[0][1]).toEqual(
      jasmine.objectContaining({ id: 'target', y: 36 }),
    );
  });

  it('have no button where the first drip has no field to change it', () => {
    hasField = false;
    dripAt(7);
    expect(component.firstDripButton()).toBeNull();
    expect(handed()[0][0].tappable).toBeUndefined();
  });

  it('have the form change the first drip with a tap', () => {
    dripAt(7);
    fixture.detectChanges();
    const tap = new MouseEvent('click');
    fixture.debugElement
      .query(By.directive(GraphMarkButtonComponent))
      .triggerEventHandler('pressed', tap);
    expect(changeFirstDrip).toHaveBeenCalledOnceWith(tap);
  });

  it('have the label of the first drip in the graph that is shown', () => {
    dripAt(7);
    const [ofForm, ofView] = setAnnotations.calls
      .all()
      .map(({ object }) => object as unknown);
    boxes.set(ofForm, { x: 1, y: 2, w: 44, h: 44 });
    boxes.set(ofView, { x: 5, y: 6, w: 44, h: 44 });
    expect(component.firstDripBox(false)).toEqual(boxes.get(ofForm));
    expect(component.firstDripBox(true)).toEqual(boxes.get(ofView));
    component.closeMaximized();
    expect(component.firstDripBox(true)).toBeNull();
  });
});
