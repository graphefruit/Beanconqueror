import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';

import { HeldKeyDirective } from '../../../directive/held-key.directive';
import { ShareService } from '../../../services/shareService/share-service.service';
import { SHARE_PALETTES } from '../../brew-share/share-palettes';
import {
  fitShareHead,
  SHARE_IMAGE_WIDTH,
  ShareSheetComponent,
} from '../share-sheet.component';

describe('ShareSheetComponent', () => {
  let fixture: ComponentFixture<ShareSheetComponent>;
  let shareElementAsImage: jasmine.Spy;
  let modal: HTMLElement & { dismiss: jasmine.Spy };

  beforeEach(() => {
    shareElementAsImage = jasmine
      .createSpy('shareElementAsImage')
      .and.resolveTo('shared');
    TestBed.overrideComponent(ShareSheetComponent, {
      set: {
        imports: [TranslatePipe, HeldKeyDirective],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    TestBed.configureTestingModule({
      imports: [ShareSheetComponent],
      providers: [
        provideTranslateService(),
        { provide: ShareService, useValue: { shareElementAsImage } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      SHARE: 'Share',
      SHARE_CARD: {
        COLOURS: 'Colour',
        COLOUR_CARAMEL: 'Caramel',
        COLOUR_APP_LIGHT: 'App light',
        COLOUR_APP_DARK: 'App dark',
        COLOUR_SAGE: 'Sage',
        FAILED: 'The image could not be shared. Please try again.',
        SHOW_GRAPH: 'Show graph',
        SHOW_NOTE: 'Show notes',
        GRAPH_FAILED: 'The graph could not be added to the image.',
      },
    });
    translate.use('en');

    // The sheet closes the modal it sits in; Ionic may hide what is inside
    // one that is not presented, so only the tests that close move in.
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    document.body.appendChild(modal);
    fixture = TestBed.createComponent(ShareSheetComponent);
    fixture.componentRef.setInput('title', 'Share brew');
    fixture.componentRef.setInput('description', 'Image of the brew: V60');
    fixture.componentRef.setInput('palette', SHARE_PALETTES[1]);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    modal.remove();
  });

  const host = () => fixture.nativeElement as HTMLElement;
  const radios = () =>
    host().querySelectorAll<HTMLButtonElement>('[role="radio"]');
  const button = () => host().querySelector<HTMLElement>('.share-go');
  const picture = () =>
    host().querySelector<HTMLElement>('.share-frame[role="img"]');

  const inModal = () => modal.appendChild(host());

  /** Ionic draws its content once its elements have started. */
  async function rendered(): Promise<void> {
    await new Promise((resolve) =>
      requestAnimationFrame(() => setTimeout(resolve)),
    );
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function share(): Promise<void> {
    button().click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('offers the colours as a group of radios named by its heading, the chosen one ringed', () => {
    const group = host().querySelector('[role="radiogroup"]');
    expect(
      document.getElementById(group.getAttribute('aria-labelledby'))
        .textContent,
    ).toBe('Colour');
    expect(
      [...radios()].map((radio) => radio.getAttribute('aria-label')),
    ).toEqual(['Caramel', 'App light', 'App dark', 'Sage']);
    expect([...radios()].map((radio) => radio.tabIndex)).toEqual([
      -1, 0, -1, -1,
    ]);
    expect(group.textContent).toContain('App light');

    radios()[0].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.palette().id).toBe('caramel');
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
    expect(picture().style.getPropertyValue('--share-frame')).toBe('#825634');
  });

  it('moves the choice with the arrow keys, round at the ends', async () => {
    await rendered();
    radios()[1].focus();
    radios()[1].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.palette().id).toBe('caramel');

    radios()[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.palette().id).toBe('sage');
    expect(document.activeElement).toBe(radios()[3]);
  });

  it('names the picture, draws the brand with its logo, 4:5 or 9:16', async () => {
    await rendered();
    expect(picture().getAttribute('aria-label')).toBe('Image of the brew: V60');
    const brand = picture().querySelector('.share-brand');
    expect(brand.textContent.trim()).toBe('BeanConqueror');
    expect(brand.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    const ratio = () => {
      const box = picture().getBoundingClientRect();
      return box.height / box.width;
    };
    expect(ratio()).toBeCloseTo(1.25, 1);

    fixture.componentRef.setInput('tall', true);
    fixture.detectChanges();
    expect(ratio()).toBeCloseTo(16 / 9, 1);
  });

  it('shares the picture 1080 pixels wide and closes once shared', async () => {
    inModal();
    await share();

    expect(shareElementAsImage).toHaveBeenCalledOnceWith(
      picture(),
      SHARE_IMAGE_WIDTH,
    );
    expect(SHARE_IMAGE_WIDTH).toBe(1080);
    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'shared');
  });

  it('stays open without a word when the share dialog is cancelled', async () => {
    inModal();
    shareElementAsImage.and.resolveTo('cancelled');

    await share();

    expect(modal.dismiss).not.toHaveBeenCalled();
    expect(host().querySelector('[role="alert"]')).toBeNull();
  });

  it('says above "Share" when sharing failed, and "Share" stays ready', async () => {
    inModal();
    shareElementAsImage.and.resolveTo('failed');

    await share();

    expect(modal.dismiss).not.toHaveBeenCalled();
    const alert = host().querySelector('[role="alert"]');
    expect(alert.textContent).toContain('The image could not be shared.');
    expect(
      alert.compareDocumentPosition(button()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(button().querySelector('ion-spinner')).toBeNull();

    shareElementAsImage.and.resolveTo('shared');
    await share();
    expect(host().querySelector('[role="alert"]')).toBeNull();
  });

  it('shares nothing while a part of the picture is still drawn, or a share runs', async () => {
    fixture.componentRef.setInput('ready', false);
    fixture.detectChanges();
    expect(button().getAttribute('aria-busy')).toBe('true');
    // A ring in place of the sign; the word stays as strong as it is.
    expect(button().querySelector('ion-spinner')).not.toBeNull();
    expect(button().querySelector('ion-icon')).toBeNull();
    expect(button().textContent?.trim()).toBe('Share');
    expect(getComputedStyle(button()).opacity).toBe('1');
    await rendered();
    const unavailable = () =>
      button().shadowRoot.querySelector('button').getAttribute('aria-disabled');
    expect(unavailable()).toBe('true');
    await share();
    expect(shareElementAsImage).not.toHaveBeenCalled();

    fixture.componentRef.setInput('ready', true);
    fixture.detectChanges();
    expect(button().querySelector('ion-spinner')).toBeNull();
    expect(button().querySelector('ion-icon')).not.toBeNull();
    expect(unavailable()).toBeNull();
    let finish: (outcome: string) => void = () => undefined;
    shareElementAsImage.and.returnValue(
      new Promise((resolve) => (finish = resolve)),
    );
    button().click();
    button().click();
    expect(shareElementAsImage).toHaveBeenCalledTimes(1);
    finish('cancelled');
    await fixture.whenStable();
  });

  it('puts on top a sentence of a part left out and the switches of what goes in, then the colour', async () => {
    await rendered();
    const colours = () => host().querySelector<HTMLElement>('.share-colours');
    expect(host().querySelector('.share-top')).toBeNull();

    const switched = jasmine.createSpy('switched');
    fixture.componentInstance.switched.subscribe(switched);
    fixture.componentRef.setInput('notice', 'SHARE_CARD.GRAPH_FAILED');
    fixture.componentRef.setInput('switches', [
      { key: 'graph', labelKey: 'SHARE_CARD.SHOW_GRAPH', on: true },
      { key: 'note', labelKey: 'SHARE_CARD.SHOW_NOTE', on: false },
    ]);
    fixture.detectChanges();
    await rendered();

    const top = host().querySelector('.share-top');
    const status = top.querySelector('[role="status"]');
    expect(status.textContent.trim()).toBe(
      'The graph could not be added to the image.',
    );
    expect(status.querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
    const toggles = [...top.querySelectorAll<HTMLElement>('ion-toggle')];
    expect(toggles.map((toggle) => toggle.textContent.trim())).toEqual([
      'Show graph',
      'Show notes',
    ]);
    expect(
      toggles.map((toggle) => (toggle as HTMLInputElement).checked),
    ).toEqual([true, false]);
    expect(top.nextElementSibling).toBe(colours());

    toggles[1].dispatchEvent(
      new CustomEvent('ionChange', { detail: { checked: true } }),
    );
    expect(switched).toHaveBeenCalledOnceWith({ key: 'note', on: true });
  });

  it('closes from the button of its head', () => {
    inModal();
    // The head passes the button it was closed with.
    (
      fixture.componentInstance as unknown as {
        close(from: EventTarget | null): void;
      }
    ).close(button());
    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });
});

describe('fitShareHead', () => {
  let head: HTMLElement;
  const style = document.createElement('style');
  // The head of the pictures, cut down: name and side beside each other,
  // or the side below the name.
  style.textContent = `
    .fit-test { display: grid; grid-template-columns: minmax(0, 1fr) auto; width: 200px; font: 20px/1.25 sans-serif; }
    .fit-test.share-head-below { grid-template-columns: minmax(0, 1fr); }
    .fit-test .share-side { width: 100px; }
    .fit-test .share-bean { overflow-wrap: normal; }
  `;

  function make(name: string, side = true): HTMLElement {
    head = document.createElement('div');
    head.className = 'fit-test share-head';
    head.innerHTML =
      `<div><div class="share-bean">${name}</div></div>` +
      (side ? '<div class="share-side">★★★★★</div>' : '');
    document.body.append(style, head);
    return head;
  }

  afterEach(() => {
    head.remove();
    style.remove();
  });

  it('keeps the side beside a name that fits beside it', () => {
    fitShareHead(make('Kiambu'));
    expect(head.classList).not.toContain('share-head-below');
  });

  it('moves the side below a name that takes fewer lines there', () => {
    fitShareHead(make('Ethiopia Gesha Village Lot 74 Washed Anaerobic'));
    expect(head.classList).toContain('share-head-below');
  });

  it('moves the side below a name that runs over beside it', () => {
    fitShareHead(make('Sehrlangerbohnenname'));
    expect(head.classList).toContain('share-head-below');
  });

  it('does nothing without a side or a head', () => {
    fitShareHead(make('Ethiopia Gesha Village Lot 74 Washed Anaerobic', false));
    expect(head.classList).not.toContain('share-head-below');
    expect(() => fitShareHead(null)).not.toThrow();
  });
});
