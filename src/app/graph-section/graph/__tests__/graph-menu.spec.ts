import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Graph } from '../../../../classes/graph/graph';
import { ActionSheetComponent } from '../../../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../../../components/ui/delete-sheet/delete-sheet.component';
import { GRAPH_ACTION } from '../../../../enums/graph/graphAction';
import { IGraph } from '../../../../interfaces/graph/iGraph';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { GraphActionRunner } from '../../../../stores/graphs/graph-action-runner';
import { GraphMenu } from '../graph-menu';

describe('GraphMenu', () => {
  let menu: GraphMenu;
  let runner: jasmine.SpyObj<GraphActionRunner>;
  let helper: jasmine.SpyObj<UIGraphHelper>;
  let exportJSON: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let gone: jasmine.Spy;
  let graph: IGraph;

  beforeEach(() => {
    graph = new Graph();
    graph.name = 'Turbo';
    graph.note = '6 bar';
    graph.flow_profile = 'graphs/g1.json';
    graph.config.uuid = 'g1';
    runner = jasmine.createSpyObj<GraphActionRunner>('GraphActionRunner', [
      'archive',
      'unarchive',
      'delete',
    ]);
    runner.archive.and.resolveTo(true);
    runner.unarchive.and.resolveTo(false);
    helper = jasmine.createSpyObj<UIGraphHelper>('UIGraphHelper', [
      'editGraph',
      'readFlowProfile',
    ]);
    helper.editGraph.and.resolveTo();
    helper.readFlowProfile.and.resolveTo({ weight: [] });
    exportJSON = jasmine.createSpy('exportJSON').and.resolveTo();
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    gone = jasmine.createSpy('gone');
    TestBed.configureTestingModule({
      providers: [
        { provide: GraphActionRunner, useValue: runner },
        { provide: UIGraphHelper, useValue: helper },
        { provide: UIHelper, useValue: { exportJSON } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UILog, useValue: { error: () => undefined } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: ModalController, useValue: {} },
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
        {
          provide: TranslateService,
          useValue: { getCurrentLang: () => 'en' },
        },
      ],
    });
    menu = TestBed.inject(GraphMenu);
  });

  it('shows the sheet "More actions" titled with the name', async () => {
    const pick = spyOn(ActionSheetComponent, 'pick').and.resolveTo('EDIT');

    expect(await menu.pick(graph)).toBe('EDIT');

    const options = pick.calls.mostRecent().args[1];
    expect(options.title).toBe('Turbo');
    expect(options.groups().length).toBe(2);
  });

  it('edits in the form of the graphs', async () => {
    await menu.run(graph, GRAPH_ACTION.EDIT, gone);

    expect(helper.editGraph.calls.allArgs()).toEqual([[graph]]);
  });

  it('lets the card go once archiving is stored, not when restoring failed', async () => {
    await menu.run(graph, GRAPH_ACTION.ARCHIVE, gone);
    await menu.run(graph, GRAPH_ACTION.UNARCHIVE, gone);

    expect(gone).toHaveBeenCalledTimes(1);
    expect(runner.archive.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({ uuid: 'g1', name: 'Turbo' }),
    );
  });

  it('deletes with the sheet of its brews and lets the card go when archived instead', async () => {
    const ask = spyOn(DeleteSheetComponent, 'ask').and.resolveTo('archive');
    runner.delete.and.callFake(async (_ref, question) => {
      await question(12);
      return 'archived';
    });

    await menu.run(graph, GRAPH_ACTION.DELETE, gone);

    expect(ask.calls.mostRecent().args[3]).toEqual(
      jasmine.objectContaining({
        brews: 12,
        textPlural: 'GRAPH_DELETE_SHEET_TEXT',
        deletePlural: 'GRAPH_DELETE_SHEET_DELETE',
        cancel: true,
      }),
    );
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('shares the curve as a file with its name and note', async () => {
    await menu.run(graph, GRAPH_ACTION.SHARE, gone);

    expect(exportJSON).toHaveBeenCalledOnceWith(
      'g1_export.json',
      JSON.stringify({ NAME: 'Turbo', NOTE: '6 bar', DATA: { weight: [] } }),
      true,
    );
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('says so when sharing fails, not when the share sheet is closed', async () => {
    exportJSON.and.rejectWith(new Error('Share canceled'));
    await menu.share(graph);
    expect(showMessage).not.toHaveBeenCalled();

    helper.readFlowProfile.and.rejectWith(new Error('missing'));
    await menu.share(graph);
    expect(showMessage).toHaveBeenCalledOnceWith(
      'GRAPH_SHARE_FAILED',
      undefined,
      undefined,
      true,
    );
  });

  it('does nothing without a role', async () => {
    await menu.run(graph, undefined, gone);

    expect(gone).not.toHaveBeenCalled();
  });
});
