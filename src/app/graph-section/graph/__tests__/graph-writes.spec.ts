import { TestBed } from '@angular/core/testing';
import { NgForm } from '@angular/forms';

import { ModalController, Platform } from '@ionic/angular';

import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Graph } from '../../../../classes/graph/graph';
import { GraphInformationCardComponent } from '../../../../components/graph-information-card/graph-information-card.component';
import { IGraph } from '../../../../interfaces/graph/iGraph';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { UIGraphStorage } from '../../../../services/uiGraphStorage.service';
import { UIHelper } from '../../../../services/uiHelper';
import { UIToast } from '../../../../services/uiToast';
import { GraphStore } from '../../../../stores/graphs/graph.store';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { GraphAddComponent } from '../graph-add/graph-add.component';
import { GraphEditComponent } from '../graph-edit/graph-edit.component';

function storedGraph(uuid: string, fields: Partial<IGraph> = {}): IGraph {
  const graph = new Graph();
  Object.assign(graph, fields);
  graph.config.uuid = uuid;
  graph.config.unix_timestamp = 1_700_000_000;
  return JSON.parse(JSON.stringify(graph)) as IGraph;
}

const FLOW = { weight: [] } as unknown as BrewFlow;
const valid = { valid: true } as NgForm;

/**
 * The writes of the graph forms and card, through the graph commands into
 * the real graph storage. A failed save leaves the stored graph and the one
 * in memory as they were, the user gets one message and no success, and a
 * form stays open.
 */
describe('Saving graphs', () => {
  let db: MemoryDatabase;
  let storage: UIGraphStorage;
  let showInfoToast: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let replaceInternalFileFromText: jasmine.Spy;
  let replaceInternalFileKeepingCopy: jasmine.Spy;
  let chooseFlowProfile: jasmine.Spy;
  let readInternalJSONFile: jasmine.Spy;

  const stored = () => db.values.get('GRAPH') as IGraph[];
  /** Messages the user got: from the storage and from the caller. */
  const messages = () =>
    (UIAlert.getInstance().showMessage as jasmine.Spy).calls.count() +
    showMessage.calls.count();
  const entry = (uuid: string) =>
    TestBed.inject(GraphStore)
      .entries()
      .find((graph) => graph.config.uuid === uuid);

  beforeEach(async () => {
    db = new MemoryDatabase();
    showInfoToast = jasmine.createSpy('showInfoToast');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    dismiss = jasmine.createSpy('dismiss');
    trackEvent = jasmine.createSpy('trackEvent');
    replaceInternalFileFromText = jasmine
      .createSpy('replaceInternalFileFromText')
      .and.resolveTo();
    replaceInternalFileKeepingCopy = jasmine
      .createSpy('replaceInternalFileKeepingCopy')
      .and.resolveTo();
    chooseFlowProfile = jasmine
      .createSpy('chooseFlowProfile')
      .and.resolveTo({ flow: FLOW, name: 'Shared', note: 'From a friend' });
    readInternalJSONFile = jasmine
      .createSpy('readInternalJSONFile')
      .and.resolveTo(FLOW);
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: ModalController, useValue: { dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: Platform, useValue: { is: () => true } },
        { provide: UIGraphHelper, useValue: { chooseFlowProfile } },
        {
          provide: UIFileHelper,
          useValue: {
            readInternalJSONFile,
            deleteInternalFile: () => Promise.resolve(),
            statInternalFile: () => Promise.resolve({}),
            replaceInternalFileFromText,
            replaceInternalFileKeepingCopy,
          },
        },
        { provide: UIHelper, useValue: {} },
      ],
    });
    // Not rendered: saving does not go through the template.
    for (const component of [
      GraphAddComponent,
      GraphEditComponent,
      GraphInformationCardComponent,
    ]) {
      TestBed.overrideComponent(component, {
        set: { template: '', imports: [] },
      });
    }
    db.values.set('GRAPH', [
      storedGraph('a', {
        name: 'Turbo',
        note: 'Fast',
        flow_profile: 'graphs/a_flow_profile.json',
      }),
    ]);
    storage = TestBed.inject(UIGraphStorage);
    await storage.initializeStorage();
    // The store has read the collection.
    TestBed.inject(GraphStore);
    await Promise.resolve();
  });

  describe('in the add form', () => {
    async function form(): Promise<GraphAddComponent> {
      const fixture = TestBed.createComponent(GraphAddComponent);
      fixture.detectChanges();
      const add = fixture.componentInstance;
      expect(add.saveDisabled()).toBeTrue();
      await add.uploadGraph();
      add.graphName.set('Slayer');
      expect(add.saveDisabled()).toBeFalse();
      return add;
    }

    it('stores the graph with its profile, tells of it and closes', async () => {
      const add = await form();

      await add.addGraph(valid);

      expect(stored().length).toBe(2);
      expect(stored()[1]).toEqual(
        jasmine.objectContaining({
          name: 'Slayer',
          note: 'From a friend',
          flow_profile: jasmine.stringMatching(
            /^graphs\/.+_flow_profile\.json$/,
          ),
        }),
      );
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_GRAPH_ADD_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('stores nothing, tells once and stays open when the profile is not written', async () => {
      replaceInternalFileFromText.and.rejectWith(new Error('disk full'));
      const add = await form();

      await add.addGraph(valid);

      expect(stored().length).toBe(1);
      expect(storage.getAllEntries().length).toBe(1);
      expect(messages()).toBe(1);
      expect(showMessage).toHaveBeenCalledOnceWith(
        'GRAPH_FLOW_PROFILE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('tells once and stays open when the graph is not saved', async () => {
      db.failingWrites.add('GRAPH');
      const add = await form();

      await add.addGraph(valid);

      expect(storage.getAllEntries().length).toBe(1);
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('saves nothing from an invalid form, and takes the profile back', async () => {
      const add = await form();

      await add.addGraph({ valid: false } as NgForm);
      add.deleteGraph();

      expect(add.saveDisabled()).toBeTrue();
      expect(stored().length).toBe(1);
    });

    it('keeps the form as it is when no profile was chosen', async () => {
      const fixture = TestBed.createComponent(GraphAddComponent);
      chooseFlowProfile.and.resolveTo(undefined);

      await fixture.componentInstance.uploadGraph();

      expect(fixture.componentInstance.flowData()).toBeUndefined();
      expect(fixture.componentInstance.graphName()).toBe('');
    });
  });

  describe('in the edit form', () => {
    async function form(): Promise<GraphEditComponent> {
      const fixture = TestBed.createComponent(GraphEditComponent);
      fixture.componentRef.setInput('graph', entry('a'));
      fixture.detectChanges();
      await fixture.whenStable();
      const edit = fixture.componentInstance;
      expect(edit.graphName()).toBe('Turbo');
      expect(edit.flowData()).toBe(FLOW);
      return edit;
    }

    it('stores name and note, tells of it and closes', async () => {
      const edit = await form();
      edit.graphName.set('Turbo 2');

      await edit.editGraph(valid);

      expect(stored()[0]).toEqual(
        jasmine.objectContaining({
          name: 'Turbo 2',
          note: 'Fast',
          flow_profile: 'graphs/a_flow_profile.json',
        }),
      );
      expect(replaceInternalFileFromText).not.toHaveBeenCalled();
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_GRAPH_EDITED_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('replaces the profile at the path of the graph', async () => {
      const edit = await form();
      edit.deleteGraph();
      expect(edit.saveDisabled()).toBeTrue();
      await edit.uploadGraph();

      await edit.editGraph(valid);

      expect(replaceInternalFileKeepingCopy).toHaveBeenCalledOnceWith(
        JSON.stringify(FLOW),
        'graphs/a_flow_profile.json',
        'graphs/a_flow_profile.before-edit.json',
      );
      expect(stored()[0].name).toBe('Shared');
      expect(stored()[0].flow_profile).toBe('graphs/a_flow_profile.json');
    });

    it('keeps the graph, tells once and stays open when it is not saved', async () => {
      db.failingWrites.add('GRAPH');
      const edit = await form();
      edit.graphName.set('Lost');

      await edit.editGraph(valid);

      expect(storage.getByUUID('a').name).toBe('Turbo');
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('keeps the graph, tells once and stays open when the new profile is not written', async () => {
      replaceInternalFileKeepingCopy.and.rejectWith(new Error('disk full'));
      const edit = await form();
      await edit.uploadGraph();

      await edit.editGraph(valid);

      expect(storage.getByUUID('a').name).toBe('Turbo');
      expect(storage.getByUUID('a').flow_profile).toBe(
        'graphs/a_flow_profile.json',
      );
      expect(messages()).toBe(1);
      expect(showMessage).toHaveBeenCalledOnceWith(
        'GRAPH_FLOW_PROFILE_SAVE_FAILED',
        undefined,
        undefined,
        true,
      );
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('cannot be saved while the profile cannot be read', async () => {
      readInternalJSONFile.and.rejectWith(new Error('no file'));
      const fixture = TestBed.createComponent(GraphEditComponent);
      fixture.componentRef.setInput('graph', entry('a'));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fixture.componentInstance.saveDisabled()).toBeTrue();
    });
  });

  describe('on the card', () => {
    function card(): GraphInformationCardComponent {
      const fixture = TestBed.createComponent(GraphInformationCardComponent);
      fixture.componentRef.setInput('graph', entry('a'));
      return fixture.componentInstance;
    }

    it('archives the graph and tells of it', async () => {
      await card().archive();

      expect(stored()[0].finished).toBeTrue();
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_GRAPH_ARCHIVED_SUCCESSFULLY',
      );
    });

    it('keeps the graph current and tells once when archiving is not saved', async () => {
      db.failingWrites.add('GRAPH');

      await card().archive();

      expect(storage.getByUUID('a').finished).toBeFalse();
      expect(entry('a')?.finished).toBeFalse();
      expect(messages()).toBe(1);
      expect(showInfoToast).not.toHaveBeenCalled();
    });
  });
});
