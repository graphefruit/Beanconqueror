import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import en from '../../../../assets/i18n/en.json';
import { Bean } from '../../../../classes/bean/bean';
import { AI_PROVIDER_ENUM } from '../../../../enums/settings/aiProvider';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { createAIBeanImportError } from '../../../../services/aiBeanImport/ai-bean-import-error';
import { CloudAIBeanImportService } from '../../../../services/aiBeanImport/cloud-ai-bean-import.service';
import { OnDeviceAIBeanImportService } from '../../../../services/aiBeanImport/on-device-ai-bean-import.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { UIToast } from '../../../../services/uiToast';
import type {
  AiImportStage,
  ProductPageResult,
} from '../../../../stores/beans/bean-ai-import-rules';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { AiImportProblemSheetComponent } from '../ai-import-problem-sheet.component';
import { AiImportPage } from '../ai-import.page';

type Extract = (
  paths: string[],
  progress?: (stage: AiImportStage) => void,
  signal?: AbortSignal,
  pageUrl?: string,
) => Promise<Bean>;

/** Resolves later, when the test says so. */
function later<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
} {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe('AiImportPage', () => {
  let fixture: ComponentFixture<AiImportPage>;
  let provider: AI_PROVIDER_ENUM;
  let dismiss: jasmine.Spy;
  let announce: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let warn: jasmine.Spy;
  let cloudExtract: jasmine.Spy<Extract>;
  let deviceExtract: jasmine.Spy<Extract>;
  let showUndoToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;
  let uiImage: {
    takePhoto: jasmine.Spy;
    choosePhoto: jasmine.Spy;
    pickPhotos: jasmine.Spy;
    photoFromClipboard: jasmine.Spy;
    reportPhotoNotAdded: jasmine.Spy;
    deletePhoto: jasmine.Spy;
  };
  /** Reads a photo from the disk. */
  let getInternalFileSrc: jasmine.Spy;
  let back: (() => void) | undefined;
  const settings = signal({
    ai_provider: AI_PROVIDER_ENUM.OPENAI,
    cloud_ai_model: 'gpt-4o-mni',
  });
  let ask: jasmine.Spy;
  let bean: Bean;
  /** What the cloud made of the product page. */
  let pageResult: ProductPageResult | undefined;
  /** No photo held text, the page gave the bean. */
  let pageOnly: true | undefined;

  beforeEach(() => {
    bean = new Bean();
    pageResult = undefined;
    pageOnly = undefined;
    provider = AI_PROVIDER_ENUM.OPENAI;
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    announce = jasmine.createSpy('announce').and.returnValue(true);
    trackEvent = jasmine.createSpy('trackEvent');
    warn = jasmine.createSpy('warn');
    cloudExtract = jasmine.createSpy<Extract>('cloud').and.resolveTo(bean);
    deviceExtract = jasmine.createSpy<Extract>('device').and.resolveTo(bean);
    showUndoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    announceUndone = jasmine.createSpy('announceUndone');
    uiImage = {
      takePhoto: jasmine.createSpy('takePhoto').and.resolveTo('new.jpg'),
      choosePhoto: jasmine.createSpy('choosePhoto').and.resolveTo(['lib.jpg']),
      pickPhotos: jasmine.createSpy('pickPhotos').and.resolveTo(['pick.jpg']),
      photoFromClipboard: jasmine
        .createSpy('photoFromClipboard')
        .and.resolveTo(['clip.jpg']),
      reportPhotoNotAdded: jasmine.createSpy('reportPhotoNotAdded'),
      deletePhoto: jasmine.createSpy('deletePhoto').and.resolveTo(),
    };
    getInternalFileSrc = jasmine.createSpy('src').and.resolveTo('');
    back = undefined;
    ask = spyOn(AiImportProblemSheetComponent, 'ask').and.resolveTo(undefined);
    TestBed.configureTestingModule({
      imports: [AiImportPage],
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: Announcer, useValue: { announce } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: UILog, useValue: { warn } },
        { provide: UIImage, useValue: uiImage },
        { provide: UIToast, useValue: { showUndoToast, announceUndone } },
        {
          provide: CloudAIBeanImportService,
          useValue: {
            extractBeanDataFromImages: (...args: Parameters<Extract>) =>
              cloudExtract(...args).then((read) => ({
                bean: read,
                ...(pageResult ? { page: pageResult } : {}),
                ...(pageOnly ? { pageOnly } : {}),
              })),
          },
        },
        {
          provide: OnDeviceAIBeanImportService,
          useValue: { extractBeanDataFromImages: deviceExtract },
        },
        { provide: SettingsStore, useValue: { settings } },
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc },
        },
        {
          provide: Platform,
          useValue: {
            backButton: {
              subscribeWithPriority: (_: number, handler: () => void) => {
                back = handler;
                return { unsubscribe: () => (back = undefined) };
              },
            },
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() => {
    fixture?.destroy();
    document.documentElement.style.fontSize = '';
  });

  /** Lets the promises queued so far run. */
  async function flush(): Promise<void> {
    for (let i = 0; i < 20; i++) {
      await Promise.resolve();
    }
  }

  async function settle(): Promise<void> {
    for (let i = 0; i < 20; i++) {
      await Promise.resolve();
    }
    await fixture.whenStable();
  }

  async function open(photos: string[]): Promise<AiImportPage> {
    settings.set({ ai_provider: provider, cloud_ai_model: 'gpt-4o-mni' });
    fixture = TestBed.createComponent(AiImportPage);
    (
      fixture.componentInstance as unknown as {
        shots: { set(paths: string[]): void };
      }
    ).shots.set(photos);
    fixture.autoDetectChanges();
    await settle();
    return fixture.componentInstance;
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function text(selector: string): string {
    return (element().querySelector(selector)?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function texts(selector: string): string[] {
    return [...element().querySelectorAll(selector)].map((one) =>
      (one.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
  }

  function labels(selector: string): (string | null)[] {
    return [...element().querySelectorAll(selector)].map((one) =>
      one.getAttribute('aria-label'),
    );
  }

  function click(selector: string): void {
    element().querySelector<HTMLElement>(selector)?.click();
  }

  function start(): void {
    element()
      .querySelector('.foot ion-button.start')
      ?.dispatchEvent(new Event('click'));
  }

  /** The photos of the page, in their order. */
  function shots(): readonly string[] {
    return (
      fixture.componentInstance as unknown as { shots: () => string[] }
    ).shots();
  }

  /** The photos given to the photo service to delete. */
  function deleted(): unknown[] {
    return uiImage.deletePhoto.calls
      .allArgs()
      .map((args: unknown[]) => args[1]);
  }

  function said(): unknown[] {
    return announce.calls.allArgs().map((args: unknown[]) => args[0]);
  }

  describe('with the photo the camera took', () => {
    it('shows it as a list of photos with its own Remove under it', async () => {
      await open(['a.jpg']);

      expect(text('#ai-import-title')).toBe('AI import');
      expect(text('.bq-lead')).toBe(
        'Photograph the label, enter a product page, or combine both.',
      );
      expect(text('#ai-import-photos')).toBe('Photos · 1 of 4');
      expect(
        element().querySelector('ul')?.getAttribute('aria-labelledby'),
      ).toBe('ai-import-photos');
      expect(labels('async-image[role="img"]')).toEqual(['Photo 1 of 1']);
      expect(labels('button.remove')).toEqual(['Remove photo 1']);
      expect(text('.add')).toBe('Add Photo');
      expect(text('ion-toggle')).toBe('Attach photos to bean');
      expect(
        element().querySelector<HTMLIonToggleElement>('ion-toggle')?.checked,
      ).toBeTrue();
    });

    it('keeps the switch beside its words at large text', async () => {
      document.documentElement.style.fontSize = '200%';
      await open(['a.jpg']);

      expect(element().classList).toContain('bq-large');
      expect(
        element().querySelector<HTMLIonToggleElement>('ion-toggle')
          ?.labelPlacement,
      ).toBe('start');
    });

    it('lists the photos only, "Add photo" after the list', async () => {
      await open(['a.jpg', 'b.jpg']);

      expect(element().querySelectorAll('ul li').length).toBe(2);
      expect(element().querySelector('ul .add')).toBeNull();
      expect(element().querySelector('ul + .add')).not.toBeNull();
    });

    it('adds photos through the choice of the form, up to four', async () => {
      uiImage.pickPhotos.and.resolveTo(['b.jpg', 'c.jpg', 'd.jpg', 'e.jpg']);
      await open(['a.jpg']);

      click('.add');
      await settle();

      expect(uiImage.pickPhotos).toHaveBeenCalledTimes(1);
      expect(text('#ai-import-photos')).toBe('Photos · 4 of 4');
      expect(element().querySelector('.add')).toBeNull();
      expect(text('.hint.full')).toBe('More than 4 photos are not possible.');
      expect(deleted()).toEqual(['e.jpg']);
      expect(said()).toContain('Photo 4 added');
    });

    it('takes a photo off at once and puts it back with Undo', async () => {
      showUndoToast.and.resolveTo(true);
      await open(['a.jpg', 'b.jpg']);

      click('button.remove');
      await settle();

      expect(showUndoToast).toHaveBeenCalledOnceWith(
        'PHOTO_REMOVED_UNDO',
        undefined,
        jasmine.objectContaining({ until: jasmine.anything() }),
      );
      expect(labels('button.remove')).toEqual([
        'Remove photo 1',
        'Remove photo 2',
      ]);
      expect(shots()).toEqual(['a.jpg', 'b.jpg']);
      expect(announceUndone).toHaveBeenCalledTimes(1);
      expect(deleted()).toEqual([]);
    });

    it('deletes a removed photo once Undo is gone and focuses its neighbour', async () => {
      await open(['a.jpg', 'b.jpg']);

      click('button.remove');
      await settle();

      expect(shots()).toEqual(['b.jpg']);
      expect(text('#ai-import-photos')).toBe('Photos · 1 of 4');
      expect(deleted()).toEqual(['a.jpg']);
      expect(document.activeElement).toBe(
        element().querySelector('button.remove'),
      );
    });

    it('deletes the photos when it is closed', async () => {
      await open(['a.jpg', 'b.jpg']);

      click('ion-buttons ion-button');
      fixture.destroy();
      await flush();

      expect(dismiss).toHaveBeenCalledOnceWith(
        undefined,
        'cancel',
        AiImportPage.COMPONENT_ID,
      );
      expect(deleted()).toEqual(['a.jpg', 'b.jpg']);
    });

    it('closes with Android back', async () => {
      await open(['a.jpg']);

      back?.();

      expect(dismiss).toHaveBeenCalledOnceWith(
        undefined,
        'cancel',
        AiImportPage.COMPONENT_ID,
      );
    });
  });

  describe('without a photo, the camera closed', () => {
    it('offers to take one or to choose one, and cannot start', async () => {
      await open([]);

      expect(text('app-empty-state')).toContain('No photo yet.');
      expect(text('app-empty-state ion-button')).toBe('Take photo');
      expect(text('.ways ion-button')).toBe('Choose from photos');
      const start = element().querySelector('.foot ion-button.start');
      // Ionic hands aria-disabled on to the button inside.
      expect(
        start?.shadowRoot
          ?.querySelector('button')
          ?.getAttribute('aria-disabled'),
      ).toBe('true');
      expect(start?.hasAttribute('disabled')).toBeFalse();
      expect(element().querySelector('#ai-import-photos')).toBeNull();

      start?.dispatchEvent(new Event('click'));
      await settle();

      expect(said()).toContain(
        'Take or choose a photo or enter a product page first.',
      );
      expect(cloudExtract).not.toHaveBeenCalled();
    });

    it('shows above the button what is missing once it was tapped, until it is there', async () => {
      await open([]);
      expect(element().querySelector('.why')).toBeNull();

      start();
      await settle();
      expect(text('.foot .why')).toBe(
        'Take or choose a photo or enter a product page first.',
      );

      click('app-empty-state ion-button');
      await settle();
      expect(shots()).toEqual(['new.jpg']);
      expect(element().querySelector('.why')).toBeNull();

      // Said again only for another tap.
      click('button.remove');
      await settle();
      expect(shots()).toEqual([]);
      expect(element().querySelector('.why')).toBeNull();
    });

    it('takes a photo with the camera', async () => {
      await open([]);

      element()
        .querySelector('app-empty-state ion-button')
        ?.dispatchEvent(new Event('click'));
      await settle();

      expect(uiImage.takePhoto).toHaveBeenCalledTimes(1);
      expect(text('#ai-import-photos')).toBe('Photos · 1 of 4');
      expect(
        element()
          .querySelector('.foot ion-button.start')
          ?.shadowRoot?.querySelector('button')
          ?.getAttribute('aria-disabled'),
      ).not.toBe('true');
      expect(said()).toContain('Photo 1 added');
    });

    it('chooses photos from the library', async () => {
      await open([]);

      element()
        .querySelector('.ways ion-button')
        ?.dispatchEvent(new Event('click'));
      await settle();

      expect(uiImage.choosePhoto).toHaveBeenCalledTimes(1);
      expect(shots()).toEqual(['lib.jpg']);
    });

    it('takes the first photo from the clipboard', async () => {
      await open([]);
      const paste = [
        ...element().querySelectorAll<HTMLElement>('.ways ion-button'),
      ].find((key) => key.textContent?.trim() === 'Clipboard');
      expect(paste).toBeDefined();

      paste?.click();
      await settle();

      expect(shots()).toEqual(['clip.jpg']);
      expect(text('#ai-import-photos')).toBe('Photos · 1 of 4');
      expect(said()).toContain('Photo 1 added');
    });

    it('stays as it is when the clipboard has no image, of which it is told there', async () => {
      uiImage.photoFromClipboard.and.resolveTo([]);
      await open([]);

      element()
        .querySelector<HTMLElement>('.ways ion-button:last-child')
        ?.click();
      await settle();

      expect(uiImage.photoFromClipboard).toHaveBeenCalledTimes(1);
      expect(shots()).toEqual([]);
      expect(text('app-empty-state')).toContain('No photo yet.');
    });

    it('says why a photo could not be added', async () => {
      const denied = new Error('User denied access to camera');
      uiImage.takePhoto.and.rejectWith(denied);
      uiImage.choosePhoto.and.rejectWith(denied);
      uiImage.photoFromClipboard.and.rejectWith(denied);
      await open([]);

      element()
        .querySelector('app-empty-state ion-button')
        ?.dispatchEvent(new Event('click'));
      for (const key of element().querySelectorAll('.ways ion-button')) {
        key.dispatchEvent(new Event('click'));
      }
      await settle();

      expect(uiImage.reportPhotoNotAdded.calls.allArgs()).toEqual([
        [denied],
        [denied],
        [denied],
      ]);
    });
  });

  describe('"Start analysis"', () => {
    const FOUR = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'];

    function pictures(): Element[] {
      return [...element().querySelectorAll('async-image')];
    }

    it('keeps the photos in sight, only to look at, and reads none of them again', async () => {
      cloudExtract.and.returnValue(new Promise(() => undefined));
      await open(FOUR);
      const before = pictures();
      expect(before.length).toBe(4);
      expect(getInternalFileSrc).toHaveBeenCalledTimes(4);

      start();
      await settle();

      expect(text('#ai-import-wait')).toBe('Analysing');
      expect(pictures()).toEqual(before);
      expect(
        element().querySelector('app-step-list')?.closest('.bq-card'),
      ).toBe(before[0].closest('.bq-card'));
      expect(element().querySelector('button.remove')).toBeNull();
      expect(element().querySelector('.add')).toBeNull();
      expect(element().querySelector('ion-toggle')).toBeNull();

      click('.foot ion-button');
      await settle();

      expect(pictures()).toEqual(before);
      expect(labels('button.remove').length).toBe(4);
      expect(getInternalFileSrc).toHaveBeenCalledTimes(4);
    });

    it('shows its problem over the photos, which are the same', async () => {
      cloudExtract.and.rejectWith(new Error('Failed to fetch'));
      const answered = later<undefined>();
      ask.and.returnValue(answered.promise);
      await open(FOUR);
      const before = pictures();

      start();
      await settle();

      expect(ask).toHaveBeenCalledTimes(1);
      expect(element().querySelector('#ai-import-wait')).toBeNull();
      expect(pictures()).toEqual(before);
      answered.resolve(undefined);
      await settle();
    });

    it('with an address alone has two steps and no room for photos', async () => {
      cloudExtract.and.returnValue(new Promise(() => undefined));
      await open([]);
      element()
        .querySelector('#ai-import-page')
        ?.dispatchEvent(
          new CustomEvent('ionInput', {
            detail: { value: 'https://roaster.example/kiambu' },
          }),
        );

      start();
      await settle();

      expect(texts('.steps li')).toEqual([
        'Reading website Running …',
        'Analysing',
      ]);
      expect(element().querySelector('ul')).toBeNull();
      expect(element().querySelector('app-empty-state')).toBeNull();
    });

    it('waits on the page with its steps, in the cloud', async () => {
      const answer = later<Bean>();
      cloudExtract.and.callFake((_paths, progress) => {
        progress?.('read');
        return answer.promise;
      });
      await open(['a.jpg']);

      start();
      await settle();

      expect(text('#ai-import-wait')).toBe('Analysing');
      expect(texts('.steps li')).toEqual([
        'Reading text Running …',
        'Analysing',
      ]);
      expect(text('.progress p')).toBe('Usually under 30 seconds.');
      // × keeps its room, so the title stays centred, but it is not shown.
      const hold = element().querySelector('ion-buttons ion-button.hold');
      expect(hold).not.toBeNull();
      expect(hold && getComputedStyle(hold).visibility).toBe('hidden');
      expect(text('.foot ion-button')).toBe('Cancel');
      expect(said()).toContain('Analysing');
      answer.resolve(bean);
      await settle();
    });

    it('detects the language on the device', async () => {
      provider = AI_PROVIDER_ENUM.GEMINI_NANO;
      const answer = later<Bean>();
      deviceExtract.and.callFake((_paths, progress) => {
        progress?.('read');
        progress?.('language');
        return answer.promise;
      });
      await open(['a.jpg']);

      start();
      await settle();

      expect(texts('.steps li')).toEqual([
        'Reading text Done',
        'Detecting language Running …',
        'Analysing',
      ]);
      expect(text('.progress p')).toBe('Runs on this device.');
      answer.resolve(bean);
      await settle();
      expect(trackEvent).toHaveBeenCalledWith('BEAN', 'AI_IMPORT_SUCCESS');
    });

    it('closes with the bean and the photos to attach', async () => {
      await open(['a.jpg', 'b.jpg']);

      start();
      await settle();
      fixture.destroy();
      await flush();

      expect(cloudExtract).toHaveBeenCalledOnceWith(
        ['a.jpg', 'b.jpg'],
        jasmine.any(Function),
        jasmine.any(AbortSignal),
        undefined,
      );
      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'bean', bean, photos: ['a.jpg', 'b.jpg'], photoCount: 2 },
        'done',
        AiImportPage.COMPONENT_ID,
      );
      expect(trackEvent).toHaveBeenCalledWith(
        'BEAN',
        'AI_IMPORT_CLOUD_SUCCESS',
      );
      expect(deleted()).toEqual([]);
    });

    it('deletes the photos that are not to be attached', async () => {
      await open(['a.jpg']);
      (element().querySelector('ion-toggle') as HTMLElement).dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: false } }),
      );

      start();
      await settle();
      fixture.destroy();
      await flush();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'bean', bean, photos: [], photoCount: 1 },
        'done',
        AiImportPage.COMPONENT_ID,
      );
      expect(deleted()).toEqual(['a.jpg']);
    });

    describe('with a product page', () => {
      function field(): HTMLElement | null {
        return element().querySelector('#ai-import-page');
      }

      function type(value: string): void {
        field()?.dispatchEvent(
          new CustomEvent('ionInput', { detail: { value } }),
        );
      }

      it('starts analysis with only a product page and no photos', async () => {
        pageResult = 'read';
        await open([]);
        type('roaster.example/kiambu');
        await settle();

        const startBtn = element().querySelector('.foot ion-button.start');
        expect(
          startBtn?.shadowRoot
            ?.querySelector('button')
            ?.getAttribute('aria-disabled'),
        ).toBeNull();

        start();
        await settle();

        const url = 'https://roaster.example/kiambu';
        expect(cloudExtract).toHaveBeenCalledTimes(1);
        expect(cloudExtract.calls.mostRecent().args[0]).toEqual([]);
        expect(cloudExtract.calls.mostRecent().args[3]).toBe(url);
        expect(bean.url).toBe(url);
        expect(dismiss).toHaveBeenCalledOnceWith(
          {
            kind: 'bean',
            bean,
            photos: [],
            photoCount: 0,
            page: 'read',
          },
          'done',
          AiImportPage.COMPONENT_ID,
        );
      });

      it('hands its address to the cloud and the bean, with what came of it', async () => {
        pageResult = 'read';
        await open(['a.jpg']);
        type('roaster.example/kiambu');

        start();
        await settle();

        const url = 'https://roaster.example/kiambu';
        expect(cloudExtract.calls.mostRecent().args[3]).toBe(url);
        expect(bean.url).toBe(url);
        expect(dismiss).toHaveBeenCalledOnceWith(
          {
            kind: 'bean',
            bean,
            photos: ['a.jpg'],
            photoCount: 1,
            page: 'read',
          },
          'done',
          AiImportPage.COMPONENT_ID,
        );
      });

      it('attaches photos without text, but claims nothing from them', async () => {
        pageResult = 'read';
        pageOnly = true;
        await open(['a.jpg']);
        type('roaster.example/kiambu');

        start();
        await settle();

        expect(dismiss).toHaveBeenCalledOnceWith(
          {
            kind: 'bean',
            bean,
            photos: ['a.jpg'],
            photoCount: 0,
            page: 'read',
          },
          'done',
          AiImportPage.COMPONENT_ID,
        );
      });

      for (const result of ['read', 'unreadable'] as const) {
        it(`keeps the typed address over one read from the label when the page is ${result}`, async () => {
          pageResult = result;
          bean.url = 'https://label.example/';
          await open(['a.jpg']);
          type('https://roaster.example/kiambu#notes');

          start();
          await settle();

          expect(bean.url).toBe('https://roaster.example/kiambu#notes');
        });
      }

      it('shows reading it as a step of its own', async () => {
        const answer = later<Bean>();
        cloudExtract.and.callFake((_paths, progress) => {
          progress?.('page');
          return answer.promise;
        });
        await open(['a.jpg']);
        type('https://roaster.example/kiambu');

        start();
        await settle();

        expect(text('app-step-list')).toContain('Reading website Running …');
        answer.resolve(bean);
        await settle();
      });

      it('says when it is no address and starts once it is corrected', async () => {
        await open(['a.jpg']);
        type('my coffee');

        start();
        await settle();

        expect(cloudExtract).not.toHaveBeenCalled();
        expect(text('#ai-import-page-hint')).toBe(en.AI_IMPORT_PAGE_INVALID);
        expect(announce).toHaveBeenCalledWith(en.AI_IMPORT_PAGE_INVALID);
        expect(field()?.classList).toContain('ion-invalid');

        type('');
        await settle();
        expect(text('#ai-import-page-hint')).toBe(en.AI_IMPORT_PAGE_HINT);
        expect(field()?.classList).not.toContain('ion-invalid');
        start();
        await settle();
        expect(cloudExtract).toHaveBeenCalledTimes(1);
      });

      it('keeps the address when the bean is filled in by hand', async () => {
        cloudExtract.and.rejectWith(new Error('no JSON'));
        ask.and.resolveTo('manual');
        await open(['a.jpg']);
        type('https://roaster.example/kiambu');

        start();
        await settle();

        expect(dismiss).toHaveBeenCalledOnceWith(
          {
            kind: 'manual',
            photos: ['a.jpg'],
            url: 'https://roaster.example/kiambu',
          },
          'done',
          AiImportPage.COMPONENT_ID,
        );
      });

      it('says that it could not be read when it was the only source, and hands on its address', async () => {
        cloudExtract.and.rejectWith(
          createAIBeanImportError('[page] none', 'page', new Error('none')),
        );
        ask.and.resolveTo('manual');
        await open([]);
        type('https://roaster.example/kiambu');

        start();
        await settle();

        expect(ask).toHaveBeenCalledOnceWith(
          jasmine.anything(),
          false,
          jasmine.objectContaining({
            title: 'AI_IMPORT_PAGE_UNREADABLE_TITLE',
          }),
          'Website not readable',
          jasmine.anything(),
        );
        expect(dismiss).toHaveBeenCalledOnceWith(
          { kind: 'manual', photos: [], url: 'https://roaster.example/kiambu' },
          'done',
          AiImportPage.COMPONENT_ID,
        );
      });

      for (const [language, texts, hint] of [
        [
          'en',
          en,
          'Name, roaster, origin, aromas and notes then come from the website, roast date and weight from the bag.',
        ],
        [
          'de',
          de,
          'Name, Röster, Herkunft, Aromen und Notizen kommen dann von der Webseite, Röstdatum und Gewicht von der Packung.',
        ],
      ] as const) {
        it(`says under its field what then comes from it, in "${language}"`, async () => {
          const translate = TestBed.inject(TranslateService);
          translate.setTranslation(language, texts);
          translate.use(language);

          await open(['a.jpg']);

          expect(text('#ai-import-page-hint')).toBe(hint);
        });
      }

      for (const photos of [['a.jpg'], []]) {
        const kept = photos.length > 0;

        it(`${kept ? 'says' : 'does not say'} with ${photos.length} photos in the sheet of a problem that they are kept`, async () => {
          cloudExtract.and.rejectWith(new Error('Failed to fetch'));
          await open(photos);
          type('https://roaster.example/kiambu');

          start();
          await settle();

          expect(ask).toHaveBeenCalledOnceWith(
            jasmine.anything(),
            false,
            jasmine.objectContaining({
              title: 'AI_IMPORT_NO_ANSWER_TITLE',
              kept,
            }),
            'No response',
            jasmine.anything(),
          );
        });
      }

      it('cancels without a word about photos when there are none', async () => {
        cloudExtract.and.returnValue(new Promise(() => undefined));
        await open([]);
        type('https://roaster.example/kiambu');
        start();
        await settle();

        element()
          .querySelector('.foot ion-button')
          ?.dispatchEvent(new Event('click'));
        await settle();

        expect(said().at(-1)).toBe('Cancelled.');
      });

      it('closes the keyboard on Enter without starting', async () => {
        await open(['a.jpg']);
        const blur = spyOn(field(), 'blur');

        field()?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));

        expect(blur).toHaveBeenCalledTimes(1);
        expect(cloudExtract).not.toHaveBeenCalled();
      });

      it('is not offered for the model on the device', async () => {
        provider = AI_PROVIDER_ENUM.APPLE_INTELLIGENCE;
        await open(['a.jpg']);

        expect(field()).toBeNull();
        // What to photograph is said once then, with the photos.
        expect(element().querySelector('.bq-lead')).toBeNull();
        expect(text('.photos .tip')).toBe(en.AI_IMPORT_LEAD);
      });
    });

    it('cancels back to the photos, which stay; the answer is dropped', async () => {
      const answer = later<Bean>();
      let signal: AbortSignal | undefined;
      cloudExtract.and.callFake((_paths, _progress, cancel) => {
        signal = cancel;
        return answer.promise;
      });
      await open(['a.jpg']);
      start();
      await settle();

      element()
        .querySelector('.foot ion-button')
        ?.dispatchEvent(new Event('click'));
      await settle();
      answer.resolve(bean);
      await settle();

      expect(signal?.aborted).toBeTrue();
      expect(text('#ai-import-photos')).toBe('Photos · 1 of 4');
      // Ionic draws the button that comes back a frame later.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(document.activeElement).toBe(
        element().querySelector('.foot ion-button.start'),
      );
      expect(said()).toContain('Cancelled. Your photos are kept.');
      expect(dismiss).not.toHaveBeenCalled();
      expect(deleted()).toEqual([]);
    });

    it('on the device starts no second analysis while the cancelled one runs', async () => {
      provider = AI_PROVIDER_ENUM.GEMINI_NANO;
      const first = later<Bean>();
      deviceExtract.and.returnValues(first.promise, Promise.resolve(bean));
      await open(['a.jpg']);
      start();
      await settle();
      element()
        .querySelector('.foot ion-button')
        ?.dispatchEvent(new Event('click'));
      await settle();

      start();
      await settle();
      expect(deviceExtract).toHaveBeenCalledTimes(1);

      first.resolve(bean);
      await settle();
      expect(deviceExtract).toHaveBeenCalledTimes(2);
      expect(dismiss).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ kind: 'bean' }),
        'done',
        AiImportPage.COMPONENT_ID,
      );
    });

    it('cancels with Android back while it waits', async () => {
      cloudExtract.and.returnValue(new Promise(() => undefined));
      await open(['a.jpg']);
      start();
      await settle();

      back?.();
      await settle();

      expect(text('#ai-import-photos')).toBe('Photos · 1 of 4');
      expect(dismiss).not.toHaveBeenCalled();
    });
  });

  describe('a failure', () => {
    const KEY_ERROR = createAIBeanImportError(
      '[cloud_api] Cloud LLM API error (401): {"error":"sk-secret"}',
      'cloud_api',
      Object.assign(new Error('Cloud LLM API error (401): sk-secret'), {
        status: 401,
      }),
    );

    it('shows its cause in a sheet, logs only its summary, and the photos stay', async () => {
      cloudExtract.and.rejectWith(KEY_ERROR);
      await open(['a.jpg']);

      start();
      await settle();

      expect(ask).toHaveBeenCalledOnceWith(
        jasmine.anything(),
        false,
        jasmine.objectContaining({ title: 'AI_IMPORT_KEY_TITLE', status: 401 }),
        'API key rejected',
        { provider: 'OpenAI', model: 'gpt-4o-mni' },
      );
      expect(warn).toHaveBeenCalledOnceWith(
        'AI bean import failed',
        'Error (status 401)',
      );
      expect(trackEvent).toHaveBeenCalledWith('BEAN', 'AI_IMPORT_CLOUD_FAILED');
      expect(text('#ai-import-photos')).toBe('Photos · 1 of 4');
      expect(deleted()).toEqual([]);
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('tracks a failure on the device as before', async () => {
      provider = AI_PROVIDER_ENUM.APPLE_INTELLIGENCE;
      deviceExtract.and.rejectWith(new Error('Model crashed'));
      await open(['a.jpg']);

      start();
      await settle();

      expect(trackEvent).toHaveBeenCalledWith('BEAN', 'AI_IMPORT_FAILED');
    });

    it('tries the same photos again', async () => {
      cloudExtract.and.returnValues(
        Promise.reject(new Error('Failed to fetch')),
        Promise.resolve(bean),
      );
      ask.and.resolveTo('retry');
      await open(['a.jpg']);

      start();
      await settle();

      expect(cloudExtract).toHaveBeenCalledTimes(2);
      expect(cloudExtract.calls.argsFor(1)[0]).toEqual(['a.jpg']);
      expect(dismiss).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ kind: 'bean' }),
        'done',
        AiImportPage.COMPONENT_ID,
      );
    });

    it('opens the settings at the key', async () => {
      cloudExtract.and.rejectWith(KEY_ERROR);
      ask.and.resolveTo('settings');
      await open(['a.jpg']);

      start();
      await settle();
      fixture.destroy();
      await flush();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'settings', setting: 'ai.apiKey' },
        'done',
        AiImportPage.COMPONENT_ID,
      );
      expect(deleted()).toEqual(['a.jpg']);
    });

    it('fills in by hand with the photos to attach', async () => {
      cloudExtract.and.rejectWith(new Error('Failed to parse JSON'));
      ask.and.resolveTo('manual');
      await open(['a.jpg']);

      start();
      await settle();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { kind: 'manual', photos: ['a.jpg'] },
        'done',
        AiImportPage.COMPONENT_ID,
      );
    });

    it('takes a new photo when no text was found', async () => {
      cloudExtract.and.rejectWith(
        createAIBeanImportError('[ocr] none', 'ocr', new Error('none')),
      );
      ask.and.resolveTo('camera');
      await open(['a.jpg']);

      start();
      await settle();

      expect(uiImage.takePhoto).toHaveBeenCalledTimes(1);
      expect(shots()).toEqual(['a.jpg', 'new.jpg']);
    });

    it('gives the focus back to "Start analysis" when the new photo was not taken', async () => {
      cloudExtract.and.rejectWith(
        createAIBeanImportError('[ocr] none', 'ocr', new Error('none')),
      );
      uiImage.takePhoto.and.rejectWith(new Error('User cancelled photos app'));
      ask.and.resolveTo('camera');
      await open(['a.jpg']);

      start();
      await settle();
      await new Promise((done) => requestAnimationFrame(done));

      expect(document.activeElement).toBe(
        element().querySelector('.foot ion-button.start'),
      );
    });

    it('takes no fifth photo', async () => {
      cloudExtract.and.rejectWith(
        createAIBeanImportError('[ocr] none', 'ocr', new Error('none')),
      );
      ask.and.resolveTo('camera');
      await open(['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg']);

      start();
      await settle();

      expect(uiImage.takePhoto).not.toHaveBeenCalled();
    });
  });
});
