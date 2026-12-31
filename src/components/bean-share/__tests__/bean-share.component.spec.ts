import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import {
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';

import { contrast, firstColour } from '../../../../e2e/support/colour';
import { Bean } from '../../../classes/bean/bean';
import { Settings } from '../../../classes/settings/settings';
import { IBean } from '../../../interfaces/bean/iBean';
import { ShareService } from '../../../services/shareService/share-service.service';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UILog } from '../../../services/uiLog';
import { BeanUsage } from '../../../stores/beans/bean-usage.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { ShareSheetComponent } from '../../share-sheet/share-sheet.component';
import { ShareStarsComponent } from '../../share-sheet/share-stars.component';
import { BeanShareComponent } from '../bean-share.component';

type Spies<K extends string> = Record<K, jasmine.Spy>;

/** A white pixel, as a stored photo reads. */
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

const USAGE: BeanUsage = { brews: 4, grams: 72, lastBrewAt: undefined };

describe('BeanShareComponent', () => {
  let fixture: ComponentFixture<BeanShareComponent>;
  let settings: Settings;
  let shareService: Spies<'shareElementAsImage'>;
  let uiAlert: Spies<'showMessage'>;
  let modalController: Spies<'create' | 'dismiss'>;
  let theme: Spies<'isDarkMode'>;
  let fileHelper: Spies<'readInternalFileAsBase64'>;
  let uiLog: Spies<'error'>;

  beforeEach(() => {
    settings = new Settings();
    settings.date_format = 'DD.MM.YYYY';
    shareService = jasmine.createSpyObj('ShareService', [
      'shareElementAsImage',
    ]);
    shareService.shareElementAsImage.and.resolveTo('shared');
    uiAlert = jasmine.createSpyObj('UIAlert', ['showMessage']);
    modalController = jasmine.createSpyObj('ModalController', [
      'create',
      'dismiss',
    ]);
    theme = jasmine.createSpyObj('ThemeService', { isDarkMode: false });
    fileHelper = jasmine.createSpyObj('UIFileHelper', [
      'readInternalFileAsBase64',
    ]);
    fileHelper.readInternalFileAsBase64.and.resolveTo(PIXEL);
    uiLog = jasmine.createSpyObj('UILog', ['error']);

    TestBed.overrideComponent(BeanShareComponent, {
      set: {
        imports: [TranslatePipe, ShareSheetComponent, ShareStarsComponent],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    TestBed.overrideComponent(ShareSheetComponent, {
      set: { imports: [TranslatePipe], schemas: [NO_ERRORS_SCHEMA] },
    });
    TestBed.configureTestingModule({
      imports: [BeanShareComponent],
      providers: [
        provideTranslateService(),
        { provide: SettingsStore, useValue: { settings: () => settings } },
        { provide: ShareService, useValue: shareService },
        { provide: UIAlert, useValue: uiAlert },
        { provide: ModalController, useValue: modalController },
        { provide: ThemeService, useValue: theme },
        { provide: UIFileHelper, useValue: fileHelper },
        { provide: UILog, useValue: uiLog },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      NOTES: 'Notes',
      BEAN_DATA_ROASTING_DATE: 'Roasting date',
      PAGE_HOME_TOTAL_BREWS: 'Brews',
      BEAN_DATA_FROZEN_ID: 'Frozen id',
      POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE: 'Favourite',
      FROZEN_BEANS: 'Frozen',
      BEAN_DATA_COST: 'Cost',
      SHARE_CARD: {
        BEAN_DESCRIPTION: 'Image of the bean: {{content}}',
        BEAN_PHOTO: 'Photo of the bean',
      },
    });
    translate.use('en');
  });

  function makeBean(fields: Partial<IBean> = {}): IBean {
    const bean = new Bean();
    Object.assign(bean, {
      name: 'Yirgacheffe',
      roaster: 'Tonino',
      roastingDate: '2027-01-05T10:00:00.000Z',
      cost: 17.9,
      weight: 250,
      ...fields,
    });
    return JSON.parse(JSON.stringify(bean)) as IBean;
  }

  async function show(bean = makeBean()): Promise<HTMLElement> {
    fixture = TestBed.createComponent(BeanShareComponent);
    fixture.componentRef.setInput('bean', bean);
    fixture.componentRef.setInput('usage', USAGE);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => fixture?.destroy());

  const swatches = (host: HTMLElement) =>
    host.querySelectorAll<HTMLButtonElement>('[role="radio"]');

  const picture = (host: HTMLElement) =>
    host.querySelector<HTMLElement>('.share-frame[role="img"]');

  it('shows the bean card as a picture named after its content, without its price', async () => {
    const host = await show();

    const text = picture(host).textContent;
    expect(text).toContain('Yirgacheffe');
    expect(text).toContain('Tonino');
    expect(text).toContain('05.01.2027');
    expect(text).toContain('Roasting date');
    expect(text).toContain('BeanConqueror');
    expect(text).not.toContain('17.9');
    expect(text).not.toContain('Cost');
    expect(picture(host).getAttribute('aria-label')).toMatch(
      /^Image of the bean: Yirgacheffe, Tonino\. Roasting date: 05\.01\.2027\. Brews: 4\..*BeanConqueror$/,
    );
  });

  it('draws a thawed bean with its own sign, not a snowflake in brackets', async () => {
    const markOf = (host: HTMLElement) =>
      picture(host).querySelector('.share-bean svg.share-mark path').outerHTML;
    const frozenDate = '2027-01-10T10:00:00.000Z';
    const frozen = markOf(
      await show(makeBean({ frozenDate, frozenId: 'F-7' })),
    );
    fixture.destroy();

    const host = await show(
      makeBean({
        frozenDate,
        unfrozenDate: '2027-01-12T10:00:00.000Z',
        frozenId: 'F-7',
      }),
    );

    expect(markOf(host)).not.toBe(frozen);
    expect(picture(host).querySelector('.share-bean').textContent.trim()).toBe(
      'Yirgacheffe',
    );
  });

  it('draws the marks of the bean card inline and names them', async () => {
    const host = await show(
      makeBean({
        favourite: true,
        frozenDate: '2027-01-10T10:00:00.000Z',
        frozenId: 'F-7',
      }),
    );

    expect(picture(host).querySelectorAll('svg.share-mark').length).toBe(2);
    expect(picture(host).querySelector('ion-icon')).toBeNull();
    const frozenId = picture(host).querySelector('.share-frozen-id');
    expect(frozenId.textContent).toBe('F-7');
    // Set apart as a code, as on the label of the bag.
    const look = getComputedStyle(frozenId);
    expect([look.fontWeight, parseFloat(look.letterSpacing) > 0]).toEqual([
      '600',
      true,
    ]);
    expect(
      picture(host).querySelector('.share-tile img').getAttribute('src'),
    ).toBe('assets/custom-ion-icons/beanconqueror-nodo-coffee-bean.svg');
    expect(picture(host).getAttribute('aria-label')).toMatch(
      /^Image of the bean: Frozen\. Favourite\. Yirgacheffe, Tonino\. Frozen id: F - 7\./,
    );
  });

  it('shows the roast in beans and the rating in stars, or a custom rating out of its maximum', async () => {
    settings.bean_visible_list_view_parameters.roast_range = true;
    let host = await show(makeBean({ roast_range: 2, rating: 4 }));
    const ratings = picture(host).querySelectorAll('.share-rating');
    expect(ratings.length).toBe(2);
    expect(ratings[0].querySelectorAll('svg.share-bean-mark').length).toBe(5);
    expect(ratings[0].querySelectorAll('.share-star-empty').length).toBe(3);
    expect(ratings[1].querySelectorAll('[data-star="empty"]').length).toBe(1);

    settings.bean_rating_steps = 0.5;
    host = await show(makeBean({ rating: 3.5 }));
    const halves = picture(host).querySelector('.share-rating');
    expect(halves.querySelectorAll('[data-star="half"]').length).toBe(1);
    expect(halves.querySelectorAll('[data-star="empty"]').length).toBe(1);
    expect(halves.textContent).not.toContain('3.5');

    settings.bean_rating = 10;
    host = await show(makeBean({ rating: 7.5 }));
    expect(picture(host).querySelector('.share-rating').textContent).toContain(
      '7.5/10',
    );
  });

  it('keeps every text at 4.5:1 in each colour set, whatever mode the app shows, and changes with the choice', async () => {
    settings.bean_visible_list_view_parameters.bean_roasting_type = true;
    const bean = makeBean({
      rating: 4,
      frozenId: 'F-7',
      frozenDate: '2027-01-10T10:00:00.000Z',
      bean_roasting_type: 'FILTER' as never,
    });
    for (const appIsDark of [false, true]) {
      theme.isDarkMode.and.returnValue(appIsDark);
      const host = await show(bean);
      const radios = swatches(host);
      expect(radios.length).toBe(4);
      expect(radios[appIsDark ? 2 : 1].getAttribute('aria-checked')).toBe(
        'true',
      );

      for (const radio of Array.from(radios)) {
        radio.click();
        fixture.detectChanges();
        const colour = (selector: string, property = 'color') => {
          const element = picture(host).querySelector(selector);
          expect(element).withContext(selector).not.toBeNull();
          return firstColour(
            getComputedStyle(element).getPropertyValue(property),
          );
        };
        const context = `${radio.getAttribute('aria-label')} in an app that is ${appIsDark ? 'dark' : 'light'}`;
        const card = colour('.share-card', 'background-color');
        for (const selector of [
          '.share-value',
          '.share-label',
          '.share-roaster',
          '.share-roasting-type',
          '.share-bean',
          '.share-frozen-id',
          '.share-rating',
        ]) {
          expect(contrast(colour(selector), card))
            .withContext(`${selector}, ${context}`)
            .toBeGreaterThanOrEqual(4.5);
        }
        const frame = firstColour(
          getComputedStyle(picture(host)).getPropertyValue('background-color'),
        );
        expect(contrast(colour('.share-brand'), frame))
          .withContext(`stamp, ${context}`)
          .toBeGreaterThanOrEqual(4.5);
      }
      expect(picture(host).style.getPropertyValue('--share-frame')).toBe(
        '#2f5e4c',
      );
    }
  });

  it('starts in the dark colours of the app when the app is dark', async () => {
    theme.isDarkMode.and.returnValue(true);

    const host = await show();

    expect(swatches(host)[2].getAttribute('aria-checked')).toBe('true');
  });

  it('offers the notes only when there are some and starts as the bean card shows them', async () => {
    expect((await show()).querySelector('ion-toggle')).toBeNull();

    const bean = makeBean({ note: 'Sweet and clean' });
    let host = await show(bean);
    expect(host.querySelector('ion-toggle')).not.toBeNull();
    expect(picture(host).textContent).toContain('Sweet and clean');
    expect(picture(host).getAttribute('aria-label')).toContain(
      'Notes: Sweet and clean',
    );

    host
      .querySelector('ion-toggle')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: false } }),
      );
    fixture.detectChanges();
    expect(picture(host).textContent).not.toContain('Sweet and clean');
    expect(picture(host).getAttribute('aria-label')).not.toContain('Notes');

    settings.bean_visible_list_view_parameters.note = false;
    host = await show(bean);
    expect(picture(host).textContent).not.toContain('Sweet and clean');
  });

  const photoToggle = (host: HTMLElement) =>
    [...host.querySelectorAll('ion-toggle')].find((toggle) =>
      toggle.textContent.includes('SHARE_CARD.SHOW_PHOTO'),
    ) ?? null;

  /** Until the photo is read and decoded, or it is clear it never will be. */
  async function photoSettled(): Promise<void> {
    for (let i = 0; i < 50; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      fixture.detectChanges();
      if (
        photoToggle(fixture.nativeElement as HTMLElement) ||
        uiLog.error.calls.any()
      ) {
        return;
      }
    }
  }

  it('offers no photo switch for a bean without a photo', async () => {
    const host = await show();
    await photoSettled();

    expect(photoToggle(host)).toBeNull();
    expect(fileHelper.readInternalFileAsBase64).not.toHaveBeenCalled();
  });

  it('puts the stored photo on the picture only while it is switched on', async () => {
    const host = await show(makeBean({ attachments: ['beans/a.png'] }));
    await photoSettled();

    expect(fileHelper.readInternalFileAsBase64).toHaveBeenCalledOnceWith(
      'beans/a.png',
    );
    expect(photoToggle(host)).not.toBeNull();
    expect(picture(host).querySelector('img.share-photo')).toBeNull();
    expect(picture(host).getAttribute('aria-label')).not.toContain('Photo');

    photoToggle(host).dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    fixture.detectChanges();
    const photo = picture(host).querySelector('img.share-photo');
    expect(photo.getAttribute('src')).toBe(`data:image/png;base64,${PIXEL}`);
    expect(photo.getAttribute('alt')).toBe('');
    expect(picture(host).getAttribute('aria-label')).toMatch(
      /Tonino\. Photo of the bean\. Roasting date/,
    );

    photoToggle(host).dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: false } }),
    );
    fixture.detectChanges();
    expect(picture(host).querySelector('img.share-photo')).toBeNull();
  });

  it('leaves the photo away when its file is missing or cannot be drawn', async () => {
    fileHelper.readInternalFileAsBase64.and.rejectWith(new Error('missing'));
    let host = await show(makeBean({ attachments: ['beans/a.jpg'] }));
    await photoSettled();
    expect(photoToggle(host)).toBeNull();
    expect(picture(host).textContent).toContain('Yirgacheffe');
    expect(uiLog.error).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role="status"]').textContent).toContain(
      'SHARE_CARD.PHOTO_FAILED',
    );

    uiLog.error.calls.reset();
    fileHelper.readInternalFileAsBase64.and.resolveTo('bm90IGFuIGltYWdl');
    host = await show(makeBean({ attachments: ['beans/a.jpg'] }));
    await photoSettled();
    expect(photoToggle(host)).toBeNull();
    expect(uiLog.error).toHaveBeenCalledTimes(1);
  });

  it('opens as a sheet for the bean, a wide dialog on a tablet', async () => {
    const modal = jasmine.createSpyObj('HTMLIonModalElement', [
      'present',
      'onWillDismiss',
    ]);
    modal.onWillDismiss.and.resolveTo({});
    modalController.create.and.resolveTo(modal);
    const bean = makeBean();

    await BeanShareComponent.open(
      modalController as unknown as ModalController,
      bean,
      USAGE,
      false,
    );

    expect(modalController.create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: BeanShareComponent,
        componentProps: { bean, usage: USAGE, tablet: false },
        cssClass: ['bq-sheet', 'bq-sheet--tall', 'bq-sheet--wide'],
      }),
    );
    expect(modal.present).toHaveBeenCalled();
  });
});
