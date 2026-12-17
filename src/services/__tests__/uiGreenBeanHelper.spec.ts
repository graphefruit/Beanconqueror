import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { BeanFormComponent } from '../../app/beans/bean-form/bean-form.component';
import { GreenBeanDetailComponent } from '../../app/roasting-section/green-beans/green-bean-detail/green-bean-detail.component';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { UIAnalytics } from '../uiAnalytics';
import { UIGreenBeanHelper } from '../uiGreenBeanHelper';

describe('UIGreenBeanHelper', () => {
  let create: jasmine.Spy;
  let helper: UIGreenBeanHelper;
  const greenBean = { name: 'Raw Kenya' } as IGreenBean;

  beforeEach(() => {
    create = jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { create } },
        { provide: UIAnalytics, useValue: {} },
      ],
    });
    helper = TestBed.inject(UIGreenBeanHelper);
  });

  const opened = () =>
    create.calls.allArgs().map(([options]) => options as object);

  it('adds, repeats and edits a green bean on the bean page', async () => {
    await helper.addGreenBean();
    await helper.repeatGreenBean(greenBean);
    await helper.editGreenBean(greenBean);

    expect(opened()).toEqual([
      jasmine.objectContaining({
        component: BeanFormComponent,
        componentProps: { kind: 'green' },
      }),
      jasmine.objectContaining({
        component: BeanFormComponent,
        componentProps: { kind: 'green', greenTemplate: greenBean },
      }),
      jasmine.objectContaining({
        component: BeanFormComponent,
        componentProps: { kind: 'green', greenBean },
      }),
    ]);
  });

  it('shows the details of a green bean', async () => {
    await helper.detailGreenBean(greenBean);

    expect(opened()).toEqual([
      jasmine.objectContaining({
        component: GreenBeanDetailComponent,
        componentProps: { greenBean },
      }),
    ]);
  });
});
