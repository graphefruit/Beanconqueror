import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Brew } from '../../../../../classes/brew/brew';
import { BrewFlow } from '../../../../../classes/brew/brewFlow';
import { Settings } from '../../../../../classes/settings/settings';
import { BrewShareComponent } from '../../../../../components/brew-share/brew-share.component';
import { BrewGraphViewComponent } from '../../../../../components/brews/graph/brew-graph-view/brew-graph-view.component';
import { ReferenceChoiceSheetComponent } from '../../../../../components/brews/reference-choice/reference-choice-sheet.component';
import { BREW_GRAPH_TYPE } from '../../../../../enums/brews/brewGraphType';
import { REFERENCE_GRAPH_TYPE } from '../../../../../enums/brews/referenceGraphType';
import type { IBrew } from '../../../../../interfaces/brew/iBrew';
import type { IGraph } from '../../../../../interfaces/graph/iGraph';
import { Announcer } from '../../../../../services/a11y/announcer.service';
import { BrewBeanNames } from '../../../../../services/brewBeanNames/brew-bean-names';
import { ThemeService } from '../../../../../services/theme/theme.service';
import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../../../services/uiGraphHelper';
import { UIGraphStorage } from '../../../../../services/uiGraphStorage.service';
import { UILog } from '../../../../../services/uiLog';
import { UISettingsStorage } from '../../../../../services/uiSettingsStorage';
import { LiveViewSheetComponent } from '../../../../brew/brew-flow/live-view-sheet.component';
import { GraphDetailComponent } from '../graph-detail.component';

function flow(seconds = 5): BrewFlow {
  const brew = new BrewFlow();
  for (let s = 0; s < seconds; s++) {
    brew.pressureFlow.push({
      timestamp: `10:00:0${s}.000`,
      brew_time: String(s),
      actual_pressure: 9,
      old_pressure: 0,
    });
  }
  return brew;
}

function brew(reference: { type: REFERENCE_GRAPH_TYPE; uuid: string }): IBrew {
  return {
    flow_profile: 'brews/b1_flow_profile.json',
    config: { uuid: 'b1' },
    reference_flow_profile: reference,
  } as unknown as IBrew;
}

describe('GraphDetailComponent', () => {
  let fixture: ComponentFixture<GraphDetailComponent>;
  let capacitor: boolean;
  let files: Record<string, BrewFlow>;
  let brews: Map<string, unknown>;
  let graphs: Map<string, unknown>;
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let logError: jasmine.Spy;
  let announce: jasmine.Spy;
  let create: jasmine.Spy;
  let addGraph: jasmine.Spy;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function graphView(): BrewGraphViewComponent | undefined {
    return fixture.debugElement.query(
      (each) => each.componentInstance instanceof BrewGraphViewComponent,
    )?.componentInstance as BrewGraphViewComponent | undefined;
  }

  async function open(
    props: Partial<{ graph: IGraph; brew: IBrew; flowProfileData: BrewFlow }>,
  ): Promise<void> {
    fixture = TestBed.createComponent(GraphDetailComponent);
    document.body.appendChild(element());
    for (const [key, value] of Object.entries(props)) {
      fixture.componentRef.setInput(key, value);
    }
    await shown();
  }

  /** Reading files, and the bundled samples in the browser, takes a few tasks. */
  async function shown(): Promise<void> {
    for (let i = 0; i < 50 && !graphView(); i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  }

  beforeEach(() => {
    capacitor = true;
    files = {};
    brews = new Map();
    graphs = new Map();
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    logError = jasmine.createSpy('error');
    announce = jasmine.createSpy('announce');
    create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
      querySelector: () => null,
    });
    addGraph = jasmine.createSpy('addGraph').and.resolveTo();
    const readInternalJSONFile = (path: string) =>
      path in files
        ? Promise.resolve(files[path])
        : Promise.reject(new Error(`missing ${path}`));
    TestBed.configureTestingModule({
      imports: [GraphDetailComponent],
      providers: [
        provideTranslateService(),
        { provide: Platform, useValue: { is: () => capacitor } },
        { provide: ModalController, useValue: { dismiss, create } },
        { provide: Announcer, useValue: { announce } },
        {
          provide: BrewBeanNames,
          useValue: { view: (b: Brew) => ({ name: b.getBean()?.name ?? '' }) },
        },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: UILog, useValue: { error: logError } },
        { provide: UIFileHelper, useValue: { readInternalJSONFile } },
        {
          provide: UIBrewStorage,
          useValue: { getEntryByUUID: (uuid: string) => brews.get(uuid) },
        },
        {
          provide: UIGraphStorage,
          useValue: { getEntryByUUID: (uuid: string) => graphs.get(uuid) },
        },
        { provide: ThemeService, useValue: { dark: () => false } },
        { provide: UIGraphHelper, useValue: { addGraph } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    document
      .querySelectorAll('app-graph-detail')
      .forEach((each) => each.remove());
  });

  it('shows a stored graph and tracks the view', async () => {
    files['graphs/g1.json'] = flow();
    await open({
      graph: { flow_profile: 'graphs/g1.json' } as unknown as IGraph,
    });

    expect(trackEvent).toHaveBeenCalled();
    expect(graphView().flow()).toBe(files['graphs/g1.json']);
    expect(graphView().reference()).toBeNull();
    expect(graphView().interactive()).toBeTrue();
    expect(graphView().values()).toBeFalse();
    expect(element().querySelector('[role="status"]')).toBeNull();
  });

  it('says that it waits while the file of the graph is read', async () => {
    let arrive: (read: BrewFlow) => void = () => undefined;
    spyOn(TestBed.inject(UIFileHelper), 'readInternalJSONFile').and.returnValue(
      new Promise((resolve) => (arrive = resolve)),
    );
    fixture = TestBed.createComponent(GraphDetailComponent);
    fixture.componentRef.setInput('graph', { flow_profile: 'graphs/g1.json' });
    fixture.detectChanges();

    const status = element().querySelector('[role="status"]');
    expect(status?.textContent?.trim()).toBe('PLEASE_WAIT');
    expect(
      status?.querySelector('app-busy-mark[data-size="large"]'),
    ).not.toBeNull();

    arrive(flow());
    await shown();
    expect(element().querySelector('[role="status"]')).toBeNull();
    expect(graphView()).toBeDefined();
  });

  it('shows flow data that is not stored yet', async () => {
    const data = flow();
    await open({ flowProfileData: data });

    expect(graphView().flow()).toBe(data);
  });

  it('shows a brew with the reference brew it was made against', async () => {
    files['brews/b1_flow_profile.json'] = flow();
    files['brews/ref.json'] = flow(3);
    brews.set('b1', brew({ type: REFERENCE_GRAPH_TYPE.BREW, uuid: 'r1' }));
    const getGraphPath = jasmine
      .createSpy('getGraphPath')
      .and.returnValue('brews/ref.json');
    brews.set('r1', { getGraphPath });
    await open({ brew: brews.get('b1') as IBrew });

    expect(getGraphPath).toHaveBeenCalledWith(BREW_GRAPH_TYPE.BREW);
    expect(graphView().reference()).toBe(files['brews/ref.json']);
    expect(element().querySelector('.hint')).toBeNull();
  });

  it('takes the graph file of an imported or stored reference graph', async () => {
    files['brews/b1_flow_profile.json'] = flow();
    files['brews/imported.json'] = flow(2);
    const getGraphPath = jasmine
      .createSpy('getGraphPath')
      .and.returnValue('brews/imported.json');
    brews.set(
      'b1',
      brew({
        type: REFERENCE_GRAPH_TYPE.IMPORTED_GRAPH,
        uuid: 'r1',
      }),
    );
    brews.set('r1', { getGraphPath });
    await open({ brew: brews.get('b1') as IBrew });
    expect(getGraphPath).toHaveBeenCalledWith(BREW_GRAPH_TYPE.IMPORTED_GRAPH);
    expect(graphView().reference()).toBe(files['brews/imported.json']);
    fixture.destroy();

    files['graphs/g1.json'] = flow(4);
    graphs.set('g1', { getGraphPath: () => 'graphs/g1.json' });
    brews.set('b1', brew({ type: REFERENCE_GRAPH_TYPE.GRAPH, uuid: 'g1' }));
    await open({ brew: brews.get('b1') as IBrew });
    expect(graphView().reference()).toBe(files['graphs/g1.json']);
  });

  it('says so when the reference has been deleted or cannot be read', async () => {
    files['brews/b1_flow_profile.json'] = flow();
    brews.set('b1', brew({ type: REFERENCE_GRAPH_TYPE.BREW, uuid: 'gone' }));
    await open({ brew: brews.get('b1') as IBrew });

    expect(graphView().flow()).toBe(files['brews/b1_flow_profile.json']);
    expect(element().querySelector('.hint').textContent.trim()).toBe(
      'GRAPH_REFERENCE_CANNOT_BE_SHOWN',
    );
    fixture.destroy();

    brews.set('r1', { getGraphPath: () => 'brews/broken.json' });
    brews.set('b1', brew({ type: REFERENCE_GRAPH_TYPE.BREW, uuid: 'r1' }));
    await open({ brew: brews.get('b1') as IBrew });
    expect(logError).toHaveBeenCalled();
    expect(element().querySelector('.hint')).not.toBeNull();
  });

  it('shows a brew without reference, also when the brew itself is gone', async () => {
    files['brews/b1_flow_profile.json'] = flow();
    brews.set('b1', brew({ type: REFERENCE_GRAPH_TYPE.NONE, uuid: '' }));
    await open({ brew: brews.get('b1') as IBrew });
    expect(graphView().reference()).toBeNull();
    expect(element().querySelector('.hint')).toBeNull();
    fixture.destroy();

    brews.delete('b1');
    await open({ brew: brew(undefined) });
    expect(graphView().flow()).toBe(files['brews/b1_flow_profile.json']);
    expect(element().querySelector('.hint')).toBeNull();
  });

  it('shows a hint for a missing or damaged flow file', async () => {
    await open({
      graph: { flow_profile: 'graphs/missing.json' } as unknown as IGraph,
    });
    expect(logError).toHaveBeenCalled();
    expect(graphView().flow()).toBeNull();
    expect(element().textContent).toContain('GRAPH_CANNOT_BE_SHOWN');
    fixture.destroy();

    await open({ graph: { flow_profile: '' } as unknown as IGraph });
    expect(graphView().flow()).toBeNull();
  });

  it('reads the bundled sample profiles in the browser', async () => {
    capacitor = false;
    await open({ brew: brew(undefined) });

    expect(graphView().flow()?.weight.length).toBeGreaterThan(0);
    expect(graphView().reference()?.weight.length).toBeGreaterThan(0);
    fixture.destroy();

    await open({ graph: { flow_profile: 'x' } as unknown as IGraph });
    expect(graphView().flow()?.weight.length).toBeGreaterThan(0);
  });

  it('closes with its button', async () => {
    await open({ flowProfileData: flow() });

    element().querySelector<HTMLElement>('.head .close').click();

    expect(dismiss).toHaveBeenCalledWith(
      { dismissed: true },
      undefined,
      GraphDetailComponent.COMPONENT_ID,
    );
  });

  it('offers the close button while it loads', () => {
    fixture = TestBed.createComponent(GraphDetailComponent);
    fixture.componentRef.setInput('graph', {
      flow_profile: 'graphs/slow.json',
    });
    files['graphs/slow.json'] = flow();
    fixture.detectChanges();

    expect(element().querySelector('.loading app-busy-mark')).not.toBeNull();
    expect(element().querySelector('.head .close')).not.toBeNull();
    expect(element().querySelector('.head .actions')).toBeNull();
  });

  function heading(): { title: string; sub: string } {
    return {
      title: element().querySelector('.head h1').textContent.trim(),
      sub:
        element()
          .querySelector('.head .sub')
          ?.textContent.replace(/\s+/g, ' ')
          .trim() ?? '',
    };
  }

  function appBrew(): Brew {
    const made = new Brew();
    made.config.uuid = 'b1';
    made.config.unix_timestamp = 1_766_000_000;
    made.flow_profile = 'brews/b1_flow_profile.json';
    spyOn(made, 'getBean').and.returnValue({ name: 'Kiambu AA' } as never);
    spyOn(made, 'getPreparation').and.returnValue({
      name: 'Sanremo YOU',
    } as never);
    files['brews/b1_flow_profile.json'] = flow();
    return made;
  }

  it('heads a brew with its bean, day, time and method, and offers to share it', async () => {
    await open({ brew: appBrew() });

    expect(heading().title).toBe('Kiambu AA');
    // Seen "·", said ",".
    expect(heading().sub).toMatch(/\d · , Sanremo YOU$/);
    // The dot is only seen; a screen reader pauses at a comma.
    expect(
      element().querySelector('.head .sub [aria-hidden="true"]').textContent,
    ).toContain('·');
    const share = element().querySelector<HTMLElement>('.head .share');
    expect(share).not.toBeNull();

    share.click();
    await fixture.whenStable();
    expect(create.calls.mostRecent().args[0].component).toBe(
      BrewShareComponent,
    );
  });

  it('heads a stored graph with its name and shares nothing', async () => {
    files['graphs/g1.json'] = flow();
    await open({
      graph: {
        name: 'Turbo',
        flow_profile: 'graphs/g1.json',
        config: { unix_timestamp: 1_766_000_000 },
      } as unknown as IGraph,
    });

    expect(heading().title).toBe('Turbo');
    expect(heading().sub).toMatch(/^GRAPH_REFERENCE_CURVE · /);
    expect(element().querySelector('.head .share')).toBeNull();
    fixture.destroy();

    await open({ flowProfileData: flow() });
    expect(heading()).toEqual({ title: 'A11Y.FLOW_PROFILE_GRAPH', sub: '' });
    expect(element().querySelector('.head .share')).toBeNull();
  });

  it('says when it opens and closes', async () => {
    await open({ flowProfileData: flow() });
    expect(announce).toHaveBeenCalledWith('GRAPH_FULLSCREEN_OPENED');

    fixture.destroy();
    expect(announce).toHaveBeenCalledWith('GRAPH_FULLSCREEN_CLOSED');
  });

  it('shows and hides the values with its pressed button', async () => {
    await open({ flowProfileData: flow() });
    const toggle = element().querySelector<HTMLElement>('.values-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(graphView().values()).toBeTrue();
    await new Promise((resolve) => requestAnimationFrame(resolve));

    toggle.click();
    await fixture.whenStable();
    expect(graphView().values()).toBeFalse();
  });

  it('goes back to the values button after the × of the values bar', async () => {
    await open({ flowProfileData: flow() });
    // The title takes the focus first, once it has rendered.
    for (let i = 0; i < 35; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    expect(document.activeElement).toBe(element().querySelector('.head h1'));
    graphView().values.set(true);
    await fixture.whenStable();

    graphView().values.set(false);
    graphView().valuesHidden.emit();
    await fixture.whenStable();
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }

    expect(announce).toHaveBeenCalledWith('GRAPH_VALUES_HIDDEN');
    expect(document.activeElement).toBe(
      element().querySelector('.values-toggle'),
    );
  });

  it('opens the sheet "View" with the curves of the graph', async () => {
    await open({ flowProfileData: flow() });

    element().querySelector<HTMLElement>('.head .view').click();
    await fixture.whenStable();

    const options = create.calls.mostRecent().args[0];
    expect(options.component).toBe(LiveViewSheetComponent);
    const controls = options.componentProps.controls;
    expect(controls.curves()).toEqual(graphView().curves());
    expect(controls.graphOnly).toBeUndefined();
    const key = controls.curves()[0].key;
    controls.toggleCurve(key);
    expect(graphView().curves()[0].visible).toBeFalse();
  });

  describe('the line "Choose reference curve" of "View"', () => {
    async function value(): Promise<string> {
      element().querySelector<HTMLElement>('.head .view').click();
      await fixture.whenStable();
      const options = create.calls.mostRecent().args[0];
      expect(options.cssClass)
        .withContext('dims only')
        .toContain('bq-sheet--see-through');
      expect(options.componentProps.controls.referenceFirst).toBeTrue();
      return options.componentProps.controls.reference() as string;
    }

    it('says "None" while the brew has no reference', async () => {
      files['brews/b1_flow_profile.json'] = flow();
      brews.set('b1', brew({ type: REFERENCE_GRAPH_TYPE.NONE, uuid: '' }));
      await open({ brew: brews.get('b1') as IBrew });

      expect(await value()).toBe('GRAPH_NONE');
    });

    it('names the stored reference curve or brew', async () => {
      files['brews/b1_flow_profile.json'] = flow();
      files['graphs/g1.json'] = flow(3);
      graphs.set('g1', { name: 'Turbo', getGraphPath: () => 'graphs/g1.json' });
      brews.set('b1', brew({ type: REFERENCE_GRAPH_TYPE.GRAPH, uuid: 'g1' }));
      await open({ brew: brews.get('b1') as IBrew });
      expect(await value()).toBe('Turbo');
      fixture.destroy();

      files['brews/ref.json'] = flow(3);
      brews.set('r1', {
        getGraphPath: () => 'brews/ref.json',
        getBean: () => ({ name: 'Kiambu' }),
      });
      brews.set('b1', brew({ type: REFERENCE_GRAPH_TYPE.BREW, uuid: 'r1' }));
      await open({ brew: brews.get('b1') as IBrew });
      expect(await value()).toBe('Kiambu');
    });

    it('says when the reference cannot be read', async () => {
      files['brews/b1_flow_profile.json'] = flow();
      brews.set('b1', brew({ type: REFERENCE_GRAPH_TYPE.BREW, uuid: 'gone' }));
      await open({ brew: brews.get('b1') as IBrew });

      expect(await value()).toBe('GRAPH_REFERENCE_UNREADABLE');
    });
  });

  describe('choosing a reference curve only to look at', () => {
    let sheet: jasmine.Spy;

    beforeEach(() => {
      sheet = spyOn(ReferenceChoiceSheetComponent, 'open');
    });

    async function choose(
      answer: Awaited<ReturnType<typeof ReferenceChoiceSheetComponent.open>>,
    ): Promise<jasmine.Spy> {
      sheet.and.resolveTo(answer);
      element().querySelector<HTMLElement>('.head .view').click();
      await fixture.whenStable();
      const controls = create.calls.mostRecent().args[0].componentProps
        .controls as { chooseReference(): void };
      controls.chooseReference();
      for (let i = 0; i < 5; i++) {
        await fixture.whenStable();
        await new Promise((resolve) => setTimeout(resolve));
      }
      fixture.detectChanges();
      return sheet;
    }

    it('shows the curve chosen behind the brew, names it and saves nothing', async () => {
      files['brews/b1_flow_profile.json'] = flow();
      files['graphs/g1.json'] = flow(3);
      brews.set('b1', brew({ type: REFERENCE_GRAPH_TYPE.NONE, uuid: '' }));
      graphs.set('g1', { getGraphPath: () => 'graphs/g1.json' });
      const shown = brew({ type: REFERENCE_GRAPH_TYPE.NONE, uuid: '' });
      await open({ brew: shown });

      const sheet = await choose({
        role: 'chosen',
        key: 'graph:g1',
        name: 'Turbo',
      });

      expect(sheet.calls.mostRecent().args[2]).toEqual(
        jasmine.objectContaining({ viewOnly: true, current: undefined }),
      );
      expect(graphView().reference()).toBe(files['graphs/g1.json']);
      expect(element().querySelector('.viewed')?.textContent).toContain(
        'GRAPH_REFERENCE_VIEWED',
      );
      expect(shown.reference_flow_profile.type).toBe(REFERENCE_GRAPH_TYPE.NONE);
      const controls = create.calls.mostRecent().args[0].componentProps
        .controls as { reference(): string };
      expect(controls.reference()).toBe('GRAPH_REFERENCE_VIEWED_VALUE');
    });

    it('shows none after "None"', async () => {
      files['graphs/g1.json'] = flow();
      await open({ graph: { flow_profile: 'graphs/g1.json' } as IGraph });

      await choose({ role: 'chosen', key: 'none', name: '' });

      expect(graphView().reference()).toBeNull();
      expect(element().querySelector('.viewed')).toBeNull();
    });

    it('goes back to "View" with "‹" and shows nothing new', async () => {
      await open({ flowProfileData: flow() });
      const sheet = await choose({ role: 'back' });

      expect(sheet.calls.mostRecent().args[2]).toEqual(
        jasmine.objectContaining({ fromView: true }),
      );
      expect(create).toHaveBeenCalledTimes(2);
      expect(create.calls.mostRecent().args[0].component).toBe(
        LiveViewSheetComponent,
      );
      expect(graphView().reference()).toBeNull();
    });

    it('adds a curve in its form', async () => {
      await open({ flowProfileData: flow() });
      await choose({ role: 'add' });

      expect(addGraph).toHaveBeenCalledTimes(1);
    });
  });
});
