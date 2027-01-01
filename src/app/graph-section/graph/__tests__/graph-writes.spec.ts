import { TestBed } from '@angular/core/testing';
import { NgForm } from '@angular/forms';

import {
  AlertController,
  IonModalToken,
  ModalController,
  Platform,
} from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Graph } from '../../../../classes/graph/graph';
import { IGraph } from '../../../../interfaces/graph/iGraph';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { UIGraphStorage } from '../../../../services/uiGraphStorage.service';
import { UIHelper } from '../../../../services/uiHelper';
import { UIToast } from '../../../../services/uiToast';
import { GraphCommands } from '../../../../stores/graphs/graph-commands';
import { GraphStore } from '../../../../stores/graphs/graph.store';
import { AskedQuestions } from '../../../../test-utils/asked-questions';
import { FakeDisk } from '../../../../test-utils/fake-disk';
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
 * The writes of the graph forms and of archiving, through the graph commands into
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
  let asked: AskedQuestions;
  let trackEvent: jasmine.Spy;
  let disk: FakeDisk;
  let chooseFlowProfile: jasmine.Spy;
  let readInternalJSONFile: jasmine.Spy;

  const stored = () => db.entries<IGraph>('GRAPH');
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
    asked = new AskedQuestions();
    trackEvent = jasmine.createSpy('trackEvent');
    disk = new FakeDisk();
    disk.files.set('graphs/a_flow_profile.json', 'old');
    chooseFlowProfile = jasmine
      .createSpy('chooseFlowProfile')
      .and.resolveTo({ flow: FLOW, name: 'Shared', note: 'From a friend' });
    readInternalJSONFile = spyOn(disk, 'readInternalJSONFile').and.resolveTo(
      FLOW,
    );
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: ModalController, useValue: asked },
        {
          provide: IonModalToken,
          useValue: { dismiss, addEventListener: () => undefined },
        },
        { provide: AlertController, useValue: {} },
        provideTranslateService(),
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: Platform, useValue: { is: () => true } },
        { provide: UIGraphHelper, useValue: { chooseFlowProfile } },
        { provide: UIFileHelper, useValue: disk },
        { provide: UIHelper, useValue: {} },
      ],
    });
    // Not rendered: saving does not go through the template.
    for (const component of [GraphAddComponent, GraphEditComponent]) {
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
      disk.refuses = (action) => action === 'write';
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

    it('asks before it closes with a name or a file, and keeps both on "Keep editing"', async () => {
      const add = await form();

      void add.close();
      await Promise.resolve();
      expect(asked.title).toBe('FORM_DISCARD_TITLE');
      await asked.answer('FORM_DISCARD_KEEP');
      expect(add.graphName()).toBe('Slayer');
      expect(add.flowData()).toBe(FLOW);
      expect(dismiss).not.toHaveBeenCalled();

      void add.close();
      await Promise.resolve();
      await asked.answer('FORM_DISCARD_YES');
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(stored().length).toBe(1);
    });

    it('closes untouched without a question', async () => {
      await TestBed.createComponent(
        GraphAddComponent,
      ).componentInstance.close();

      expect(asked.title).toBeUndefined();
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('stores one graph on a double tap', async () => {
      const add = await form();

      await Promise.all([add.addGraph(valid), add.addGraph(valid)]);

      expect(stored().length).toBe(2);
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
      // The form is there before its profile has been read.
      await new Promise((resolve) => setTimeout(resolve));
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
      expect(disk.files.get('graphs/a_flow_profile.json')).toBe('old');
      expect(showInfoToast).toHaveBeenCalledOnceWith(
        'TOAST_GRAPH_EDITED_SUCCESSFULLY',
      );
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it('closes unchanged without a question', async () => {
      const edit = await form();

      await edit.close();

      expect(asked.title).toBeUndefined();
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    for (const [what, change] of [
      ['name', (edit) => edit.graphName.set('Turbo 2')],
      ['note', (edit) => edit.graphNote.set('Faster')],
      ['file', (edit) => edit.deleteGraph()],
    ] as [string, (edit: GraphEditComponent) => void][]) {
      it(`asks before it closes with a changed ${what}`, async () => {
        const edit = await form();
        change(edit);

        void edit.close();
        await Promise.resolve();

        expect(asked.title).toBe('FORM_DISCARD_TITLE');
        await asked.close();
        expect(dismiss).not.toHaveBeenCalled();
      });
    }

    it('replaces the profile at the path of the graph', async () => {
      const edit = await form();
      edit.deleteGraph();
      expect(edit.saveDisabled()).toBeTrue();
      await edit.uploadGraph();

      await edit.editGraph(valid);

      expect([...disk.files]).toEqual([
        ['graphs/a_flow_profile.json', JSON.stringify(FLOW)],
      ]);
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
      disk.refuses = (action) => action === 'write';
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

  describe('archived and restored', () => {
    it('archives the graph and brings it back', async () => {
      const commands = TestBed.inject(GraphCommands);

      expect(await commands.archive('a')).toBeTrue();
      expect(stored()[0].finished).toBeTrue();
      expect(await commands.unarchive('a')).toBeTrue();
      expect(stored()[0].finished).toBeFalse();
    });

    it('keeps the graph current when archiving is not saved', async () => {
      db.failingWrites.add('GRAPH');

      expect(await TestBed.inject(GraphCommands).archive('a')).toBeFalse();

      expect(storage.getByUUID('a').finished).toBeFalse();
      expect(entry('a')?.finished).toBeFalse();
    });
  });
});
