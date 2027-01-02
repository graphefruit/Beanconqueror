import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Bean } from '../../../../classes/bean/bean';
import { IBean } from '../../../../interfaces/bean/iBean';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIToast } from '../../../../services/uiToast';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { PackGroupCommands } from '../../../../stores/beans/pack-group-commands';
import { BeanPhotoCopies } from '../../bean-freeze/bean-photo-copies';
import { BeanRebuyFlow } from '../bean-rebuy-flow';

function stored(uuid: string, fields: Record<string, unknown> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, { name: 'Kiambu AA', attachments: ['a.jpg'] }, fields);
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

describe('BeanRebuyFlow', () => {
  let flow: BeanRebuyFlow;
  let sheet: { data?: unknown; role?: string };
  let toast: Record<string, jasmine.Spy>;
  let packs: Record<string, jasmine.Spy>;
  let photos: Record<string, jasmine.Spy>;
  let alert: Record<string, jasmine.Spy>;
  let helper: Record<string, jasmine.Spy>;
  let create: jasmine.Spy;
  let show: jasmine.Spy;
  let undone: jasmine.Spy;
  const DONE = {
    changes: [],
    declined: { added: [], removed: [] },
    bought: stored('new', { attachments: ['copy.jpg'] }),
  };

  beforeEach(() => {
    sheet = { data: DONE, role: 'saved' };
    toast = jasmine.createSpyObj('UIToast', [
      'showUndoToast',
      'announceUndone',
    ]);
    toast.showUndoToast.and.resolveTo(false);
    packs = jasmine.createSpyObj('PackGroupCommands', ['undo']);
    packs.undo.and.resolveTo('undone');
    photos = jasmine.createSpyObj('BeanPhotoCopies', ['remove']);
    photos.remove.and.resolveTo();
    alert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    alert.showMessage.and.resolveTo();
    helper = jasmine.createSpyObj('UIBeanHelper', [
      'repeatBean',
      'rebuyInForm',
    ]);
    helper.rebuyInForm.and.resolveTo(DONE);
    show = jasmine.createSpy('show');
    undone = jasmine.createSpy('undone');
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(sheet),
        querySelector: () => null,
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { create } },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: BeanStore, useValue: { entries: signal([stored('a')]) } },
        { provide: PackGroupCommands, useValue: packs },
        { provide: BeanPhotoCopies, useValue: photos },
        { provide: UIBeanHelper, useValue: helper },
        { provide: UIToast, useValue: toast },
        { provide: UIAlert, useValue: alert },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    flow = TestBed.inject(BeanRebuyFlow);
  });

  async function rebuy(bean = stored('a')): Promise<void> {
    await flow.rebuy(bean, show, undone);
    await new Promise((resolve) => setTimeout(resolve));
  }

  it('shows the new bag and offers to take it back, its photos with it', async () => {
    toast.showUndoToast.and.resolveTo(true);
    await rebuy();

    expect(show).toHaveBeenCalledOnceWith('new');
    expect(toast.showUndoToast.calls.mostRecent().args[0]).toBe(
      'BEAN_PACK_ADDED',
    );
    expect(packs.undo).toHaveBeenCalledOnceWith(DONE);
    expect(photos.remove).toHaveBeenCalledOnceWith(['copy.jpg']);
    expect(toast.announceUndone).toHaveBeenCalledTimes(1);
    expect(undone).toHaveBeenCalledTimes(1);
  });

  it('says that the bag stays once it was used or changed, not that it was undone', async () => {
    toast.showUndoToast.and.resolveTo(true);
    packs.undo.and.resolveTo('inUse');
    await rebuy();

    expect(alert.showMessage.calls.allArgs()).toEqual([
      ['BEAN_PACK_UNDO_IN_USE', 'CARE', undefined, true],
    ]);
    expect(toast.announceUndone).not.toHaveBeenCalled();
    expect(photos.remove).not.toHaveBeenCalled();
    expect(undone).not.toHaveBeenCalled();
  });

  it('reports an Undo that was not saved', async () => {
    toast.showUndoToast.and.resolveTo(true);
    packs.undo.and.resolveTo('failed');
    await rebuy();

    expect(alert.showMessage.calls.mostRecent().args[0]).toBe(
      'STORAGE_SAVE_FAILED',
    );
    expect(toast.announceUndone).not.toHaveBeenCalled();
  });

  it('offers to show a bag that the list hides', async () => {
    const showHidden = jasmine.createSpy('showHidden');
    show.and.returnValue(showHidden);
    await rebuy();

    const [action] = toast.showUndoToast.calls.mostRecent().args[2].also;
    expect(action.text).toBe('Zeigen');
    expect(await action.run()).toBeTrue();
    expect(showHidden).toHaveBeenCalledTimes(1);
  });

  it('goes on in the form with what the sheet held', async () => {
    const bean = { name: 'Kiambu', weight: 500, buyDate: '2026-12-02' };
    sheet = { data: { bean, join: false, changed: true }, role: 'fields' };
    await rebuy();

    expect(helper.rebuyInForm).toHaveBeenCalledOnceWith({
      template: { ...bean, attachments: ['a.jpg'] },
      buyDate: '2026-12-02',
      rebuy: { from: 'a', join: false, changed: true },
    });
    expect(show).toHaveBeenCalledOnceWith('new');
  });

  it('says nothing when the sheet or the form was closed', async () => {
    sheet = { role: 'closed' };
    await rebuy();
    sheet = { data: { bean: {}, join: true, changed: false }, role: 'fields' };
    helper.rebuyInForm.and.resolveTo(undefined);
    await rebuy();
    await rebuy(stored('deleted'));

    expect(show).not.toHaveBeenCalled();
    expect(toast.showUndoToast).not.toHaveBeenCalled();
  });

  it('copies a bean the user roasted in the form', async () => {
    await rebuy(
      stored('a', { bean_roast_information: { bean_uuid: 'green' } }),
    );

    expect(create).not.toHaveBeenCalled();
    expect(helper.repeatBean).toHaveBeenCalledTimes(1);
  });
});
