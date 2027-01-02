import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIToast } from '../../../../services/uiToast';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { PackGroupCommands } from '../../../../stores/beans/pack-group-commands';
import { BeanPackFlow } from '../../bean-pack-flow';
import { BeanJoinFlow } from '../bean-join-flow';
import { BeanJoinSheetComponent } from '../bean-join-sheet.component';
import { NEVER_ROLE } from '../bean-same-sheet.component';

describe('BeanJoinFlow', () => {
  const CHOICE = { uuids: ['a', 'b'], leftOut: ['c'] };
  const bean = { config: { uuid: 'a' } };
  let flow: BeanJoinFlow;
  let closed: { data?: unknown; role?: string };
  let create: jasmine.Spy;
  let join: jasmine.Spy;
  let declineName: jasmine.Spy;
  let toast: Record<string, jasmine.Spy>;
  let alert: Record<string, jasmine.Spy>;
  let then: Record<'show' | 'declined' | 'undone', jasmine.Spy>;

  beforeEach(() => {
    closed = { data: CHOICE, role: 'choose' };
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(closed),
        querySelector: () => null,
      }),
    );
    join = jasmine.createSpy('join').and.resolveTo();
    declineName = jasmine.createSpy('declineName').and.resolveTo(true);
    toast = jasmine.createSpyObj('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.resolveTo(false);
    alert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    alert.showMessage.and.resolveTo();
    then = jasmine.createSpyObj('then', ['show', 'declined', 'undone']);
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: { create } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        {
          provide: BeanStore,
          useValue: { byUuid: signal(new Map([['a', bean]])) },
        },
        { provide: PackGroupCommands, useValue: { declineName } },
        { provide: BeanPackFlow, useValue: { join } },
        { provide: UIToast, useValue: toast },
        { provide: UIAlert, useValue: alert },
      ],
    });
    flow = TestBed.inject(BeanJoinFlow);
  });
  const answer = async () => {
    await flow.answer({ key: 'kiambu|nord', beans: [] }, then);
    await new Promise((resolve) => setTimeout(resolve));
  };

  it('joins what was ticked in a sheet of its own height', async () => {
    await flow.joinByHand('a', then.show, then.undone);

    const [options] = create.calls.mostRecent().args as [
      Record<string, unknown>,
    ];
    expect(options.component).toBe(BeanJoinSheetComponent);
    expect(options.componentProps).toEqual({ bean });
    expect(options.cssClass).toEqual(['bq-sheet', 'bq-sheet--steady']);
    expect(join).toHaveBeenCalledOnceWith(
      ['a', 'b'],
      ['c'],
      then.show,
      then.undone,
    );
  });

  it('changes nothing once a sheet was closed', async () => {
    closed = { role: 'cancel' };
    await flow.joinByHand('a', then.show, then.undone);
    await answer();

    expect(join).not.toHaveBeenCalled();
    expect(declineName).not.toHaveBeenCalled();
  });

  it('joins the bags of a suggestion', async () => {
    await answer();

    expect(join).toHaveBeenCalledOnceWith(
      ['a', 'b'],
      ['c'],
      then.show,
      then.undone,
    );
    expect(declineName).not.toHaveBeenCalled();
  });

  it('never suggests a name again, unless that is undone', async () => {
    closed = { role: NEVER_ROLE };
    await answer();
    expect(declineName.calls.allArgs()).toEqual([['kiambu|nord', false]]);
    expect(then.declined).toHaveBeenCalledTimes(1);
    expect(then.undone).not.toHaveBeenCalled();

    toast.showUndoToast.and.resolveTo(true);
    await answer();
    expect(declineName.calls.mostRecent().args).toEqual(['kiambu|nord', true]);
    expect(toast.announceUndone).toHaveBeenCalledTimes(1);
    expect(then.undone).toHaveBeenCalledTimes(1);
  });

  it('reports what could not be saved', async () => {
    closed = { role: NEVER_ROLE };
    declineName.and.resolveTo(false);
    await answer();

    expect(alert.showMessage).toHaveBeenCalledTimes(1);
    expect(then.declined).not.toHaveBeenCalled();
    expect(toast.showUndoToast).not.toHaveBeenCalled();
  });
});
