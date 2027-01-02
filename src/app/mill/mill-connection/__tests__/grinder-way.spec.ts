import { TestBed } from '@angular/core/testing';

import { ModalController, NavController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { MILL_ACTION } from '../../../../enums/mills/millActions';
import { GrinderStandings } from '../../../../services/grinder-standings';
import { GrinderWay } from '../grinder-way';
import { GrinderWizardComponent } from '../grinder-wizard.component';
import { GrinderPage } from '../grinder.page';

describe('GrinderWay', () => {
  let steps: unknown[];
  let way: GrinderWay;

  beforeEach(() => {
    steps = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        {
          provide: NavController,
          useValue: {
            navigateForward: (path: string[], { queryParams }: never) => {
              steps.push([path.join('/'), queryParams]);
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: ModalController,
          useValue: {
            create: ({ component, componentProps }: Record<string, unknown>) =>
              Promise.resolve({
                present: () => {
                  steps.push([component, componentProps]);
                  return Promise.resolve();
                },
                onWillDismiss: () => Promise.resolve({ role: 'done' }),
              }),
          },
        },
        {
          provide: GrinderStandings,
          useValue: {
            connect: (uuid: string) => {
              steps.push(`connect ${uuid}`);
              return Promise.resolve();
            },
          },
        },
      ],
    });
    way = TestBed.inject(GrinderWay);
  });

  it('opens the page and only then looks for the grinder', async () => {
    await way.go('m', MILL_ACTION.RECONNECT_GRINDER, { from: 'mills' });
    expect(steps).toEqual([
      ['/home/profile/mills/m/connection', { from: 'mills' }],
      'connect m',
    ]);
  });

  it('opens the settings without connecting anything', async () => {
    await way.go('m', MILL_ACTION.GRINDER_SETTINGS, { from: 'mill' });
    expect(steps).toEqual([
      ['/home/profile/mills/m/connection', { from: 'mill' }],
    ]);
  });

  it('lays the page over a brew, whose input stays', async () => {
    await way.go('m', MILL_ACTION.RECONNECT_GRINDER, {
      from: 'mill',
      pageOverBrew: () => Promise.resolve({ GrinderPage }),
    });
    expect(steps).toEqual([
      [GrinderPage, { uuid: 'm', from: 'mill' }],
      'connect m',
    ]);
  });

  it('opens the wizard over everything, wherever it starts', async () => {
    await way.go('m', MILL_ACTION.CONNECT_GRINDER, { from: 'mill' });
    expect(steps).toEqual([
      [GrinderWizardComponent, { uuid: 'm', isNew: false }],
    ]);
    expect(await way.openWizard('m', true)).toBeTrue();
  });
});
