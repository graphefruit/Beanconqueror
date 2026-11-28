import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Graph } from '../../../classes/graph/graph';
import GRAPH_TRACKING from '../../../data/tracking/graphTracking';
import { GRAPH_ACTION } from '../../../enums/graph/graphAction';
import { IGraph } from '../../../interfaces/graph/iGraph';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIGraphStorage } from '../../../services/uiGraphStorage.service';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UIToast } from '../../../services/uiToast';
import { DeepReadonly, freezeInDev } from '../../../stores/core/read-only';
import {
  ActionsPopoverComponent,
  PopoverAction,
} from '../../actions-popover/actions-popover.component';
import { GraphInformationCardComponent } from '../graph-information-card.component';

describe('deleting a graph on its card', () => {
  /** What happened, in order. */
  let steps: string[];
  let removeByObject: jasmine.Spy;
  let deleteInternalFile: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let warn: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let graph: Graph;
  let component: GraphInformationCardComponent;

  let storageRead: boolean;
  let stillStored: boolean;

  beforeEach(() => {
    steps = [];
    storageRead = true;
    stillStored = true;
    const step = (name: string, result?: unknown) =>
      jasmine.createSpy(name).and.callFake(() => {
        steps.push(name);
        return result;
      });
    removeByObject = step('entry deleted', Promise.resolve(true));
    deleteInternalFile = step('file deleted', Promise.resolve());
    showMessage = step('message', Promise.resolve());
    showInfoToast = step('toast');
    warn = step('warned');
    trackEvent = step('tracked');
    const alert = {
      showConfirm: jasmine.createSpy('showConfirm').and.resolveTo('YES'),
      showMessage,
      withLoadingSpinner: async <T>(work: () => Promise<T>) => {
        steps.push('spinner shown');
        try {
          return await work();
        } finally {
          steps.push('spinner hidden');
        }
      },
    };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: UIAlert, useValue: alert },
        {
          provide: UIGraphStorage,
          useValue: {
            removeByObject,
            isRead: () => storageRead,
            getByUUID: (uuid: string) => (stillStored ? { uuid } : undefined),
          },
        },
        { provide: UIFileHelper, useValue: { deleteInternalFile } },
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UILog, useValue: { warn } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        ...[ModalController, UIGraphHelper, UIHelper].map((provide) => ({
          provide,
          useValue: {},
        })),
      ],
    });
    graph = new Graph();
    graph.config.uuid = 'graph-1';
    graph.flow_profile = 'importedGraphs/graph-1_flow_profile.json';
    // Not rendered: deleting does not go through the template.
    const fixture = TestBed.createComponent(GraphInformationCardComponent);
    fixture.componentRef.setInput('graph', graph);
    component = fixture.componentInstance;
  });

  it('deletes the entry first, then its file, and shows the toast', async () => {
    await component.delete();

    expect(steps).toEqual([
      'spinner shown',
      'tracked',
      'entry deleted',
      'file deleted',
      'spinner hidden',
      'toast',
    ]);
    expect(trackEvent).toHaveBeenCalledOnceWith(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.DELETE,
    );
    expect(removeByObject).toHaveBeenCalledOnceWith(graph);
    expect(deleteInternalFile).toHaveBeenCalledOnceWith(
      'importedGraphs/graph-1_flow_profile.json',
    );
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_GRAPH_DELETED_SUCCESSFULLY',
    );
  });

  it('keeps the file and shows the error when the entry is not deleted', async () => {
    removeByObject.and.callFake(() => {
      steps.push('entry kept');
      return Promise.resolve(false);
    });

    await component.delete();

    expect(steps).toEqual([
      'spinner shown',
      'tracked',
      'entry kept',
      'spinner hidden',
      'message',
    ]);
    expect(deleteInternalFile).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(showInfoToast).not.toHaveBeenCalled();
  });

  it('treats a graph that is no longer stored as deleted', async () => {
    removeByObject.and.resolveTo(false);
    stillStored = false;

    await component.delete();

    expect(deleteInternalFile).toHaveBeenCalledOnceWith(
      'importedGraphs/graph-1_flow_profile.json',
    );
    expect(showMessage).not.toHaveBeenCalled();
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_GRAPH_DELETED_SUCCESSFULLY',
    );
  });

  it('reports the failure while the graphs could not be read', async () => {
    removeByObject.and.resolveTo(false);
    storageRead = false;
    stillStored = false;

    await component.delete();

    expect(deleteInternalFile).not.toHaveBeenCalled();
    expect(showInfoToast).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledTimes(1);
  });

  it('logs a file left behind once the entry is deleted', async () => {
    const error = new Error('file not found');
    deleteInternalFile.and.callFake(() => {
      steps.push('file kept');
      return Promise.reject(error);
    });

    await component.delete();

    // The graph is gone for the user; the file left over does no harm.
    expect(steps).toEqual([
      'spinner shown',
      'tracked',
      'entry deleted',
      'file kept',
      'warned',
      'spinner hidden',
      'toast',
    ]);
    expect(warn).toHaveBeenCalledOnceWith(
      'Graph - Delete - flow profile file not deleted',
      error,
    );
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('deletes no file when the graph has none', async () => {
    graph.flow_profile = '';

    await component.delete();

    expect(removeByObject).toHaveBeenCalledOnceWith(graph);
    expect(deleteInternalFile).not.toHaveBeenCalled();
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_GRAPH_DELETED_SUCCESSFULLY',
    );
  });

  it('deletes nothing without a yes', async () => {
    (
      TestBed.inject(UIAlert).showConfirm as unknown as jasmine.Spy
    ).and.resolveTo('NO');

    await component.delete();

    expect(steps).toEqual([]);
  });
});

describe('GraphInformationCardComponent - showing and acting on a graph', () => {
  let storage: jasmine.SpyObj<Pick<UIGraphStorage, 'update'>>;
  let helper: jasmine.SpyObj<
    Pick<UIGraphHelper, 'editGraph' | 'detailGraph' | 'readFlowProfile'>
  >;
  let exportJSON: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let pick: jasmine.Spy;
  let entry: DeepReadonly<IGraph>;

  function stored(fields: Partial<IGraph>): DeepReadonly<IGraph> {
    const graph = new Graph();
    graph.name = 'Turbo';
    graph.note = 'Fast';
    graph.config.uuid = 'graph-1';
    Object.assign(graph, fields);
    return freezeInDev(JSON.parse(JSON.stringify(graph)) as IGraph);
  }

  function card(graph: DeepReadonly<IGraph>) {
    const fixture = TestBed.createComponent(GraphInformationCardComponent);
    fixture.componentRef.setInput('graph', graph);
    return fixture;
  }

  beforeEach(() => {
    entry = stored({});
    storage = jasmine.createSpyObj('UIGraphStorage', ['update']);
    storage.update.and.resolveTo(true);
    helper = jasmine.createSpyObj('UIGraphHelper', [
      'editGraph',
      'detailGraph',
      'readFlowProfile',
    ]);
    helper.editGraph.and.resolveTo();
    helper.detailGraph.and.resolveTo();
    helper.readFlowProfile.and.resolveTo({ weight: [] });
    exportJSON = jasmine.createSpy('exportJSON').and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast');
    pick = spyOn(ActionsPopoverComponent, 'pick').and.resolveTo(undefined);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: UIGraphStorage, useValue: storage },
        { provide: UIGraphHelper, useValue: helper },
        { provide: UIHelper, useValue: { exportJSON } },
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        ...[ModalController, UIAlert, UIFileHelper, UILog].map((provide) => ({
          provide,
          useValue: {},
        })),
      ],
    });
  });

  it('names the graph as heading and in the name of its options button', () => {
    const fixture = card(entry);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    const heading = element.querySelector('[role="heading"]');
    expect(heading?.getAttribute('aria-level')).toBe('2');
    expect(heading?.textContent).toBe('Turbo');
    expect(
      element.querySelector('ion-button')?.getAttribute('aria-label'),
    ).toBe('A11Y.OPTIONS_FOR');
    // Without a flow profile there is nothing to draw.
    expect(element.querySelector('graph-display-card')).toBeNull();

    fixture.componentRef.setInput('graph', stored({ name: 'Blooming' }));
    fixture.detectChanges();
    expect(heading?.textContent).toBe('Blooming');
  });

  it('archives a changeable copy and leaves the entry as it is', async () => {
    await card(entry).componentInstance.archive();

    const saved = storage.update.calls.mostRecent().args[0] as Graph;
    expect(saved).toBeInstanceOf(Graph);
    expect(saved.finished).toBeTrue();
    expect(saved.config.uuid).toBe('graph-1');
    expect(entry.finished).toBeFalse();
    expect(showInfoToast).toHaveBeenCalledOnceWith(
      'TOAST_GRAPH_ARCHIVED_SUCCESSFULLY',
    );
  });

  it('hands the edit dialog a changeable copy and the detail the entry', async () => {
    const component = card(entry).componentInstance;

    await component.edit();
    await component.show();

    const edited = helper.editGraph.calls.mostRecent().args[0];
    expect(edited).toBeInstanceOf(Graph);
    expect(edited).not.toBe(entry as Graph);
    expect(edited.name).toBe('Turbo');
    expect(helper.detailGraph).toHaveBeenCalledOnceWith(entry);
  });

  it('edits on a long press without passing the press on', async () => {
    const event = new Event('long-press');
    const stop = spyOn(event, 'stopPropagation');

    await card(entry).componentInstance.longPressEdit(event);

    expect(stop).toHaveBeenCalled();
    expect(helper.editGraph).toHaveBeenCalledTimes(1);
  });

  it('shares name, note and flow profile of the graph', async () => {
    await card(
      stored({ flow_profile: 'graphs/g.json' }),
    ).componentInstance.share();

    expect(helper.readFlowProfile).toHaveBeenCalledOnceWith('graphs/g.json');
    expect(exportJSON).toHaveBeenCalledOnceWith(
      'graph-1_export.json',
      JSON.stringify({ NAME: 'Turbo', NOTE: 'Fast', DATA: { weight: [] } }),
      true,
    );
  });

  it('offers to archive only a current graph and runs the chosen action', async () => {
    const roles = () =>
      (pick.calls.mostRecent().args[1] as { items: PopoverAction[] }).items
        .filter((item) => item.visible !== false)
        .map((item) => item.role);

    await card(entry).componentInstance.showActions(new Event('click'));
    expect(roles()).toEqual(['DETAIL', 'EDIT', 'SHARE', 'ARCHIVE', 'DELETE']);

    pick.and.resolveTo(GRAPH_ACTION.DETAIL);
    await card(stored({ finished: true })).componentInstance.showActions(
      new Event('click'),
    );
    expect(roles()).toEqual(['DETAIL', 'EDIT', 'SHARE', 'DELETE']);
    expect(helper.detailGraph).toHaveBeenCalledTimes(1);
  });
});
