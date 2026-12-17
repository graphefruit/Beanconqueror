import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { ActionSheetComponent } from '../../../components/ui/action-sheet/action-sheet.component';
import { DeleteSheetComponent } from '../../../components/ui/delete-sheet/delete-sheet.component';
import { GREEN_BEAN_ACTION } from '../../../enums/green-beans/greenBeanAction';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIGreenBeanHelper } from '../../../services/uiGreenBeanHelper';
import { UIImage } from '../../../services/uiImage';
import { DeepReadonly } from '../../../stores/core/read-only';
import { GreenBeanActionRunner } from '../../../stores/green-beans/green-bean-action-runner';
import { GreenBeanDeleteCounts } from '../../../stores/green-beans/green-bean-rules';
import { roastIndex } from '../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../stores/roasts/roast-index.store';
import { roasted } from '../../../test-utils/roasting-machine-fixture';
import { RoastOpener } from '../../roasting-section/roast/roast-opener';
import { GreenBeanMenu } from '../green-bean-menu';

const A = GREEN_BEAN_ACTION;

const greenBean = (fields: Partial<IGreenBean> = {}) =>
  ({
    name: 'Kenia',
    finished: false,
    attachments: ['photo.jpg'],
    weight: 3400,
    config: { uuid: 'kenia' },
    ...fields,
  }) as unknown as DeepReadonly<IGreenBean>;

describe('GreenBeanMenu', () => {
  let menu: GreenBeanMenu;
  let runner: jasmine.SpyObj<GreenBeanActionRunner>;
  let helper: jasmine.SpyObj<UIGreenBeanHelper>;
  let opener: jasmine.SpyObj<RoastOpener>;
  let image: jasmine.SpyObj<UIImage>;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    runner = jasmine.createSpyObj<GreenBeanActionRunner>(
      'GreenBeanActionRunner',
      {
        archive: Promise.resolve(true),
        unarchive: Promise.resolve(true),
        delete: Promise.resolve('deleted'),
      },
      { hidden: signal(new Set<string>()) },
    );
    helper = jasmine.createSpyObj<UIGreenBeanHelper>('UIGreenBeanHelper', {
      editGreenBean: Promise.resolve(),
      repeatGreenBean: Promise.resolve(),
    });
    opener = jasmine.createSpyObj<RoastOpener>('RoastOpener', {
      record: Promise.resolve(true),
    });
    image = jasmine.createSpyObj<UIImage>('UIImage', {
      viewPhotos: Promise.resolve(),
    });
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: GreenBeanActionRunner, useValue: runner },
        { provide: UIGreenBeanHelper, useValue: helper },
        { provide: RoastOpener, useValue: opener },
        { provide: UIImage, useValue: image },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: ModalController, useValue: {} },
        {
          provide: RoastIndexStore,
          useValue: {
            index: signal(
              roastIndex([
                roasted('kenia', 'nano', 12, { green: 400, roasted: 340 }),
                roasted('kenia', 'nano', 10, { green: 600, roasted: 510 }),
              ]),
            ),
          },
        },
        {
          provide: TabletLayoutService,
          useValue: { tablet: signal(false) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    menu = TestBed.inject(GreenBeanMenu);
  });

  it('shows the sheet named after the green bean and resolves the role picked', async () => {
    const pick = spyOn(ActionSheetComponent, 'pick').and.resolveTo(A.REPEAT);

    expect(await menu.pick(greenBean(), true)).toBe(A.REPEAT);
    const options = pick.calls.mostRecent().args[1];
    expect(options.title).toBe('Kenia');
    // The stock and the roasts under the name, as the frame of the sheet.
    expect(options.subtitle).toEqual([
      '2,400\u00a0g of 3,400\u00a0g',
      '2 roasts',
    ]);
    expect(options.subtitleSaid).toContain('2 roasts');
    expect(
      options.groups().map((group) => group.actions.map((one) => one.role)),
    ).toEqual([
      [A.TRANSFER_ROAST, A.REPEAT, A.PHOTO_GALLERY],
      [A.BEANS_CONSUMED, A.DELETE],
    ]);
  });

  it('opens the form, the roast mask, the copy and the photos', async () => {
    const shown = greenBean();
    const details = jasmine.createSpy('details').and.resolveTo();
    await menu.run(shown, A.EDIT);
    await menu.run(shown, A.TRANSFER_ROAST);
    await menu.run(shown, A.REPEAT);
    await menu.run(shown, A.PHOTO_GALLERY);
    await menu.run(shown, A.DETAIL, { details });
    await menu.run(shown, undefined);

    expect(helper.editGreenBean.calls.allArgs()).toEqual([[shown]]);
    expect(opener.record.calls.allArgs()).toEqual([[shown]]);
    expect(helper.repeatGreenBean.calls.allArgs()).toEqual([[shown]]);
    expect(image.viewPhotos.calls.any()).toBeTrue();
    expect(details).toHaveBeenCalled();
  });

  it('archives and takes back with Undo, telling the page once it is gone', async () => {
    const gone = jasmine.createSpy('gone');
    await menu.run(greenBean(), A.BEANS_CONSUMED, { gone });
    await menu.run(greenBean({ finished: true }), A.UNARCHIVE, { gone });

    expect(runner.archive.calls.allArgs()).toEqual([
      [
        {
          uuid: 'kenia',
          name: 'Kenia',
        },
      ],
    ]);
    expect(runner.unarchive.calls.any()).toBeTrue();
    expect(gone).toHaveBeenCalledTimes(2);

    runner.archive.and.resolveTo(false);
    gone.calls.reset();
    await menu.run(greenBean(), A.BEANS_CONSUMED, { gone });
    expect(gone).not.toHaveBeenCalled();
  });

  it('asks with the sheet that names what goes along, and names it in the message', async () => {
    const ask = spyOn(DeleteSheetComponent, 'ask').and.resolveTo('archive');
    const counts: GreenBeanDeleteCounts = {
      beans: 9,
      roasts: 7,
      brews: 28,
      keptBrews: 0,
    };
    await menu.run(greenBean(), A.DELETE);
    const [, askFor, along] = runner.delete.calls.mostRecent().args;

    expect(await askFor(counts)).toBe('archive');
    const sheet = ask.calls.mostRecent().args[3];
    expect(sheet.text).toBe(
      '9 roasted beans (from 7 roasts) and 28 brews are deleted with it. All data is backed up first.',
    );
    expect(sheet.deletePlural).toBe('GREEN_BEAN_DELETE_SHEET_DELETE');
    expect(sheet.archived).toBeFalse();
    expect(along(counts)).toBe(' · with 9 roasted beans and 28 brews');
    expect(along({ beans: 0, roasts: 0, brews: 0, keptBrews: 0 })).toBe('');

    await menu.run(greenBean({ finished: true }), A.DELETE);
    await runner.delete.calls.mostRecent().args[1](counts);
    expect(ask.calls.mostRecent().args[3].deletePlural).toBe(
      'GREEN_BEAN_DELETE_SHEET_DELETE_ARCHIVED',
    );
  });
});
