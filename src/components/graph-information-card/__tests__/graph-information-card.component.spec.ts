import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Graph } from '../../../classes/graph/graph';
import GRAPH_TRACKING from '../../../data/tracking/graphTracking';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../services/uiGraphHelper';
import { UIGraphStorage } from '../../../services/uiGraphStorage.service';
import { UIHelper } from '../../../services/uiHelper';
import { UILog } from '../../../services/uiLog';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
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
        ...[
          ModalController,
          UIGraphHelper,
          Platform,
          TranslateService,
          UISettingsStorage,
          UIBrewHelper,
          UIHelper,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    graph = new Graph();
    graph.config.uuid = 'graph-1';
    graph.flow_profile = 'importedGraphs/graph-1_flow_profile.json';
    // Not rendered: deleting does not go through the template.
    component = TestBed.runInInjectionContext(
      () => new GraphInformationCardComponent(),
    );
    component.graph = graph;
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
