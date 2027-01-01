import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { Device } from '@capacitor/device';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Bean } from '../../../../classes/bean/bean';
import { BEAN_CODE_ACTION } from '../../../../enums/beans/beanCodeAction';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { beanCodeLink } from '../../../../services/nfcService/nfc-tag-link';
import { NFC_PORT } from '../../../../services/ports/nfc-port';
import { ShareService } from '../../../../services/shareService/share-service.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIToast } from '../../../../services/uiToast';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { FakeNfcPort } from '../../../../test-utils/fake-nfc-port';
import { BeanInternalShareCodeGeneratorComponent } from '../bean-internal-share-code-generator.component';

describe('BeanInternalShareCodeGeneratorComponent', () => {
  let shareCode: jasmine.Spy;
  let nfc: FakeNfcPort;
  let android: boolean;
  let copyToClipboard: jasmine.Spy;
  let shareFile: jasmine.Spy;
  let showErrorToast: jasmine.Spy;
  let showMessageWithDetails: jasmine.Spy;
  let announce: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let createModal: jasmine.Spy;
  /** What the sheet of the actions closes with. */
  let answer: { data?: unknown; role?: string };
  let fixture: ComponentFixture<BeanInternalShareCodeGeneratorComponent>;

  beforeEach(() => {
    shareCode = jasmine.createSpy('shareCode').and.resolveTo('3E95E1');
    nfc = new FakeNfcPort();
    android = true;
    copyToClipboard = jasmine.createSpy('copyToClipboard');
    shareFile = jasmine.createSpy('shareFile').and.resolveTo(true);
    showErrorToast = jasmine.createSpy('showErrorToast').and.resolveTo();
    showMessageWithDetails = jasmine
      .createSpy('showMessageWithDetails')
      .and.resolveTo();
    announce = jasmine.createSpy('announce').and.returnValue(true);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    answer = { role: 'cancel' };
    createModal = jasmine.createSpy('createModal').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(answer),
      }),
    );
    TestBed.configureTestingModule({
      imports: [BeanInternalShareCodeGeneratorComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: BeanCommands, useValue: { shareCode } },
        {
          provide: UIAlert,
          useValue: { showMessageWithDetails },
        },
        { provide: NFC_PORT, useValue: nfc },
        {
          provide: Platform,
          useValue: { is: (name: string) => (name === 'android') === android },
        },
        { provide: ShareService, useValue: { shareFile } },
        { provide: UIToast, useValue: { showErrorToast } },
        { provide: UIHelper, useValue: { copyToClipboard } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: UILog,
          useValue: { log: () => undefined, error: () => undefined },
        },
        {
          provide: ModalController,
          useValue: { create: createModal, dismiss },
        },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: Announcer, useValue: { announce } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function open(): Promise<BeanInternalShareCodeGeneratorComponent> {
    const bean = Object.assign(new Bean(), { name: 'Alpha Filter' });
    bean.config.uuid = 'alpha';
    fixture = TestBed.createComponent(BeanInternalShareCodeGeneratorComponent);
    fixture.componentRef.setInput('bean', bean);
    fixture.autoDetectChanges();
    await fixture.componentInstance.ionViewWillEnter();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  /** The QR code is drawn after the code is known. */
  async function qrImage(): Promise<HTMLImageElement> {
    const element = fixture.nativeElement as HTMLElement;
    for (let i = 0; i < 50 && !element.querySelector('img'); i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      await fixture.whenStable();
    }
    return element.querySelector('img');
  }

  it('takes the code of the bean from the bean commands', async () => {
    const component = await open();

    expect(shareCode).toHaveBeenCalledOnceWith('alpha');
    expect(component.qrData()).toBe(
      'beanconqueror://int/bean/3E95E1/START_BREW',
    );
  });

  it('shows the QR code with a name for screen readers', async () => {
    const component = await open();

    let image = await qrImage();
    expect(image.src).toMatch(/^data:image\/png;base64,/);
    expect(image.alt).toBe('QR code of Alpha Filter: Start brew');

    component.action.set(BEAN_CODE_ACTION.REPEAT_LAST_BREW);
    await fixture.whenStable();
    image = await qrImage();
    expect(image.alt).toBe('QR code of Alpha Filter: Repeat last brew');
  });

  it('tells the user when the QR code cannot be drawn', async () => {
    // More data than a QR code holds makes the encoder fail.
    shareCode.and.resolveTo('X'.repeat(5000));

    await open();
    for (let i = 0; i < 50 && showMessageWithDetails.calls.count() === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
      'ERROR_OCCURED',
      jasmine.objectContaining({ message: jasmine.stringMatching(/too big/) }),
    );
    expect((fixture.nativeElement as HTMLElement).querySelector('img'))
      .withContext('no image without a QR code')
      .toBeNull();
  });

  it('shows nothing when the code could not be saved', async () => {
    shareCode.and.resolveTo(undefined);

    const component = await open();

    expect(component.qrData()).toBe('');
    expect(rows()).toEqual([]);
    expect(actionField()).withContext('no action without a code').toBeNull();
  });

  function rows(): HTMLElement[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        'ion-item',
      ),
    ];
  }

  function actionField(): HTMLButtonElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector('.bq-pick');
  }

  const shownAction = () =>
    actionField().querySelector('.bq-pick-value').textContent.trim();

  it('has the head of a sheet, whose button closes it', async () => {
    await open();
    const head = (fixture.nativeElement as HTMLElement).querySelector(
      'app-sheet-head',
    );

    expect(head.querySelector('h1').textContent).toBe('QR code and NFC');
    head.querySelector<HTMLButtonElement>('[aria-label="Close"]').click();

    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('offers all six actions and puts the chosen one into the code', async () => {
    const component = await open();
    expect(shownAction()).toBe('Start brew');
    answer = { data: BEAN_CODE_ACTION.EDIT, role: 'choose' };

    actionField().click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    const { componentProps } = createModal.calls.mostRecent().args[0] as {
      componentProps: { options: { value: string }[]; value: string };
    };
    expect(componentProps.options.map(({ value }) => value)).toEqual([
      'START_BREW',
      'START_BREW_CHOOSE_PREPARATION',
      'REPEAT_LAST_BREW',
      'DETAIL',
      'EDIT',
      'CHOOSE_ACTION',
    ]);
    expect(componentProps.value).toBe('START_BREW');
    expect(component.qrData()).toBe('beanconqueror://int/bean/3E95E1/EDIT');
    expect(shownAction()).toBe('Edit bean');
  });

  it('keeps the action when the sheet of the actions is closed without one', async () => {
    const component = await open();

    actionField().click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(component.action()).toBe(BEAN_CODE_ACTION.START_BREW);
  });

  for (const action of Object.values(BEAN_CODE_ACTION)) {
    it(`gives the code for ${action} the link that released versions read`, async () => {
      const component = await open();
      component.action.set(action);

      expect(component.qrData()).toBe(
        `beanconqueror://int/bean/3E95E1/${action}`,
      );
      expect(beanCodeLink(component.qrData())).toEqual({
        code: '3E95E1',
        action,
      });
    });
  }

  it('makes each way a row that is one button with one name', async () => {
    await open();

    expect(rows().length).toBe(3);
    for (const row of rows()) {
      expect((row as HTMLIonItemElement).button).toBeTrue();
      expect(row.querySelector('ion-button, button, [aria-label]'))
        .withContext(row.textContent)
        .toBeNull();
    }
    expect(
      rows().map((row) => row.querySelector('.name').textContent.trim()),
    ).toEqual(['Download QR code', 'Write NFC tag', 'Copy link']);
    expect(rows()[2].textContent).toContain(
      'beanconqueror://int/bean/3E95E1/START_BREW',
    );
  });

  /** What the sheet says about the tag: in its row while it waits, then on top. */
  function outcome(): string {
    const element = fixture.nativeElement as HTMLElement;
    return [...element.querySelectorAll('.nfc-result p, .nfc-hold')]
      .map((line) => line.textContent.trim())
      .join(' | ');
  }

  function nfcRow(): HTMLElement | undefined {
    return rows().find((item) => item.textContent.includes('NFC'));
  }

  it('writes the bean code and the chosen action as a tag link', async () => {
    const component = await open();
    component.action.set(BEAN_CODE_ACTION.REPEAT_LAST_BREW);

    const writing = component.writeNFC();
    await fixture.whenStable();
    expect(outcome()).toBe('Hold your phone to the tag.');
    nfc.present({});
    await writing;
    await fixture.whenStable();

    expect(nfc.written).toEqual([
      'https://beanconqueror.com/app/nfc/#3E95E1/REPEAT_LAST_BREW',
    ]);
    expect(outcome()).toBe(
      'NFC tag written | From now on the tin opens the app: hold your unlocked phone to the tag. | NTAG213/215 is enough; on metal tins use an on-metal tag.',
    );
    expect(announce).toHaveBeenCalledWith(
      'NFC tag written. From now on the tin opens the app: hold your unlocked phone to the tag.',
      'polite',
    );
  });

  // At 320 pt with large text the outcome below the QR code was off screen.
  it('shows the outcome at the top of the sheet and scrolls it into view', async () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    const component = await open();
    await qrImage();

    const writing = component.writeNFC();
    nfc.present({});
    await writing;
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const result = element.querySelector('.nfc-result');
    expect(result.textContent).toContain('NFC tag written');
    expect(
      result.compareDocumentPosition(actionField()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    )
      .withContext('before the first field')
      .toBeTruthy();
    // The spy hears every element of the page, also one that another spec left behind.
    const ofResult = scroll.calls
      .all()
      .filter(({ object }) => object === result);
    expect(ofResult.map(({ args }) => args)).toEqual([[{ block: 'nearest' }]]);
  });

  it('stops waiting for a tag when the page closes, so no other tag is overwritten', async () => {
    const component = await open();

    void component.writeNFC();
    await fixture.whenStable();
    expect(nfc.reading).toBeTrue();
    fixture.destroy();

    expect(nfc.present({})).toBeFalse();
    expect(nfc.written).toEqual([]);
    expect(announce).not.toHaveBeenCalledWith(
      jasmine.stringContaining('NFC tag written'),
      jasmine.anything(),
    );
  });

  it('stops waiting for a tag when the sheet is closed by its button', async () => {
    const component = await open();

    void component.writeNFC();
    await fixture.whenStable();
    await component.dismiss();

    expect(nfc.reading).toBeFalse();
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('sends older iPhones to "Scan pack" after writing', async () => {
    android = false;
    spyOn(Device, 'getInfo').and.resolveTo({
      model: 'iPhone10,6',
    } as Awaited<ReturnType<typeof Device.getInfo>>);
    const component = await open();

    const writing = component.writeNFC();
    await fixture.whenStable();
    expect(outcome()).withContext('iOS shows its own sheet').toBe('');
    nfc.present({});
    await writing;
    await fixture.whenStable();

    expect(nfc.prompts).toEqual(['Hold your phone to the tag.']);
    expect(outcome()).toContain(
      'Open “Scan pack” and hold your phone to the tin.',
    );
  });

  it('says in words why a tag was not written', async () => {
    nfc.writeError = 'Tag is read only.';
    const component = await open();

    const writing = component.writeNFC();
    nfc.present({});
    await writing;
    await fixture.whenStable();

    expect(outcome()).toBe('The tag is write-protected. Use another tag.');
    // Red is not the only mark of it.
    const sign = (fixture.nativeElement as HTMLElement).querySelector(
      '.nfc-result ion-icon',
    );
    expect(sign?.getAttribute('name')).toBe('warning-outline');
    expect(sign?.getAttribute('aria-hidden')).toBe('true');
  });

  async function choose(action: BEAN_CODE_ACTION): Promise<void> {
    answer = { data: action, role: 'choose' };
    actionField().click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  it('stops waiting for a tag when another action is chosen, which the tag would not get', async () => {
    const component = await open();
    void component.writeNFC();
    await fixture.whenStable();

    await choose(BEAN_CODE_ACTION.DETAIL);

    expect(nfc.present({})).toBeFalse();
    expect(nfc.written).toEqual([]);
    expect(component.writing()).toBeFalse();
    expect(outcome()).toBe('');
    expect(announce.calls.mostRecent().args).toEqual([
      'The NFC tag is no longer being written, because you chose another action. To write it, tap “Write NFC tag” again.',
      'polite',
    ]);
  });

  it('says nothing of a tag when another action is chosen without waiting for one', async () => {
    await open();
    await choose(BEAN_CODE_ACTION.DETAIL);

    expect(announce).not.toHaveBeenCalled();
  });

  it('leaves the name of the row and its sign where they are while it waits', async () => {
    const component = await open();
    await qrImage();
    while (nfcRow().matches(':not(.hydrated)')) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    const place = () => {
      const { top } = nfcRow().getBoundingClientRect();
      return ['.sign', 'ion-label > div:first-child .name'].map(
        (part) =>
          nfcRow().querySelector(part).getBoundingClientRect().top - top,
      );
    };
    const before = place();
    const height = nfcRow().offsetHeight;

    void component.writeNFC();
    await fixture.whenStable();
    expect(outcome()).toBe('Hold your phone to the tag.');

    expect(place()).toEqual(before);
    expect(nfcRow().offsetHeight).toBe(height);
  });

  it('keeps waiting when the same action is chosen again', async () => {
    const component = await open();
    void component.writeNFC();
    await fixture.whenStable();

    await choose(component.action());

    expect(nfc.reading).toBeTrue();
  });

  it('takes the outcome away once another action is chosen', async () => {
    const component = await open();
    const writing = component.writeNFC();
    nfc.present({});
    await writing;
    await fixture.whenStable();
    expect(outcome()).toContain('NFC tag written');

    await choose(BEAN_CODE_ACTION.DETAIL);

    expect(outcome()).toBe('');
  });

  it('brings the row with its hint into view while it waits', async () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    const component = await open();

    void component.writeNFC();
    await fixture.whenStable();

    expect(scroll.calls.all().map(({ object }) => object)).toContain(nfcRow());
  });

  it('stays in reach while it waits for a tag and waits only once', async () => {
    await open();

    nfcRow().click();
    await fixture.whenStable();
    nfcRow().click();
    await fixture.whenStable();

    expect((nfcRow() as HTMLIonItemElement).disabled).toBeFalsy();
    expect(nfc.prompts.length).toBe(1);
  });

  it('says nothing when the sheet was closed', async () => {
    const component = await open();

    const writing = component.writeNFC();
    nfc.end('cancelled');
    await writing;
    await fixture.whenStable();

    expect(outcome()).toBe('');
    expect(component.writing()).toBeFalse();
  });

  it('offers no NFC tag where the device cannot read one', async () => {
    nfc.current = 'none';
    await open();
    await qrImage();

    expect(nfcRow()).toBeUndefined();
    expect(rows().length).toBe(2);
  });

  it('copies the link and shares the image', async () => {
    const component = await open();
    await qrImage();
    const [download, , copy] = rows();

    copy.click();
    download.click();

    expect(copyToClipboard).toHaveBeenCalledOnceWith(
      'beanconqueror://int/bean/3E95E1/START_BREW',
    );
    expect(shareFile).toHaveBeenCalledOnceWith('', component.imageSrc());
    await fixture.whenStable();
    expect(showErrorToast).not.toHaveBeenCalled();
  });

  it('says when the image could not be shared', async () => {
    shareFile.and.resolveTo(false);
    await open();
    await qrImage();

    rows()[0].click();
    await fixture.whenStable();

    expect(showErrorToast).toHaveBeenCalledOnceWith('BEAN_QR_CODE_NOT_SHARED');
  });

  it('breaks the shown link between its parts and never with a hyphen', async () => {
    const component = await open();
    component.action.set(BEAN_CODE_ACTION.START_BREW_CHOOSE_PREPARATION);
    await fixture.whenStable();

    const link = rows()[2].querySelector('.link');
    expect(
      link.innerHTML.replace(/<!--.*?-->/g, '').split(/<wbr[^>]*>/),
    ).toEqual([
      'beanconqueror://',
      'int/',
      'bean/',
      '3E95E1/',
      'START_',
      'BREW_',
      'CHOOSE_',
      'PREPARATION',
      '',
    ]);
    expect(link.textContent).toBe(component.qrData());
    expect(getComputedStyle(link).hyphens).toBe('none');
  });
});
