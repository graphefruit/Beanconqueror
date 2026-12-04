import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { MillDetailPage } from '../../app/mill/mill-detail/mill-detail.page';
import { MillFormComponent } from '../../app/mill/mill-form/mill-form.component';
import { IMill } from '../../interfaces/mill/iMill';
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
