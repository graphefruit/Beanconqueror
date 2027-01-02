import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { GrinderWay } from '../../app/mill/mill-connection/grinder-way';
import { MillDetailPage } from '../../app/mill/mill-detail/mill-detail.page';
import { MillFormComponent } from '../../app/mill/mill-form/mill-form.component';
import { IMill } from '../../interfaces/mill/iMill';
import { MillStore } from '../../stores/mills/mill.store';
import { UIMillHelper } from '../uiMillHelper';

describe('UIMillHelper', () => {
  let create: jasmine.Spy;
  const mill = { name: 'C40', config: { uuid: 'c40' } } as IMill;

  beforeEach(() => {
    const modal = {
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    };
    create = jasmine.createSpy('create').and.resolveTo(modal);
    TestBed.configureTestingModule({
      providers: [{ provide: ModalController, useValue: { create } }],
    });
  });

  it('opens the one grinder form for a new grinder and for editing', async () => {
    const helper = TestBed.inject(UIMillHelper);
    await helper.addMill(true);
    await helper.editMill(mill);
    await helper.editMill(mill, 'speed');
    expect(create.calls.allArgs()).toEqual([
      [
        {
          component: MillFormComponent,
          id: MillFormComponent.COMPONENT_ID,
          componentProps: { hideToastMessage: true },
        },
      ],
      [
        {
          component: MillFormComponent,
          id: MillFormComponent.COMPONENT_ID,
          componentProps: { mill },
        },
      ],
      [
        {
          component: MillFormComponent,
          id: MillFormComponent.COMPONENT_ID,
          componentProps: { mill, focus: 'speed' },
        },
      ],
    ]);
  });

  describe('after a grinder was added', () => {
    let openWizard: jasmine.Spy;

    /** Adds a grinder of `model`, which the form stores as "new". */
    async function add(model: string, isFirstSetUp?: boolean): Promise<void> {
      openWizard = jasmine.createSpy('openWizard').and.resolveTo(false);
      spyOn(MillFormComponent, 'open').and.resolveTo('new');
      TestBed.overrideProvider(GrinderWay, { useValue: { openWizard } });
      TestBed.overrideProvider(MillStore, {
        useValue: {
          entries: () => [{ name: 'New', model, config: { uuid: 'new' } }],
        },
      });
      await TestBed.inject(UIMillHelper).addMill(isFirstSetUp);
    }

    it('goes on to connect it where its model can be connected', async () => {
      await add('bookoo-motto-80');
      expect(openWizard).toHaveBeenCalledOnceWith('new', true);
    });

    it('is done with any other', async () => {
      await add('comandante-c40');
      expect(openWizard).not.toHaveBeenCalled();
    });

    it('leaves the first set-up to go on by itself', async () => {
      await add('bookoo-motto-80', true);
      expect(openWizard).not.toHaveBeenCalled();
    });
  });

  it('opens the details of a grinder over a brew', async () => {
    await TestBed.inject(UIMillHelper).detailMill(mill);
    expect(create).toHaveBeenCalledOnceWith({
      component: MillDetailPage,
      id: MillDetailPage.COMPONENT_ID,
      componentProps: { uuid: 'c40' },
      htmlAttributes: { 'aria-label': 'C40' },
    });
  });
});
