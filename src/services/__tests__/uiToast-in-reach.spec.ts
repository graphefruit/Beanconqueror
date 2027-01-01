import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonApp, ModalController, provideIonicAngular } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { nextModal } from '../../test-utils/next-modal';
import { OverlayStackA11yService } from '../a11y/overlay-stack-a11y.service';
import { UIToast } from '../uiToast';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button type="button">Close</button>
    <input aria-label="Dose" />
    <button type="button">Start</button>`,
})
class FormComponent {}

/** With the tokens and blocks of the app. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonApp],
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../../theme/bq-tokens.scss', '../../theme/_bq-blocks.scss'],
  template: `<ion-app><button type="button">New brew</button></ion-app>`,
})
class AppComponent {}

/** Resolves with the next message once it stands there. */
function nextToast(): Promise<HTMLIonToastElement> {
  return new Promise((resolve) =>
    document.addEventListener(
      'ionToastDidPresent',
      ({ target }) => resolve(target as HTMLIonToastElement),
      { once: true },
    ),
  );
}

describe('the keys of a message, as Ionic draws it', () => {
  let app: HTMLElement;
  let modal: HTMLIonModalElement | undefined;
  let toast: HTMLIonToastElement | undefined;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideIonicAngular({
          mode: 'md',
          animated: false,
          useSetInputAPI: true,
        }),
        provideTranslateService(),
      ],
    });
    const fixture = TestBed.createComponent(AppComponent);
    app = fixture.nativeElement as HTMLElement;
    document.body.append(app);
    await fixture.whenStable();
    TestBed.inject(OverlayStackA11yService).start();
  });

  afterEach(async () => {
    await toast?.dismiss();
    await modal?.dismiss();
    modal = undefined;
    app.remove();
  });

  async function openForm(): Promise<void> {
    const shown = nextModal();
    const form = await TestBed.inject(ModalController).create({
      component: FormComponent,
    });
    await form.present();
    modal = await shown;
  }

  /** "Reset · Undo", and whether that was chosen. */
  async function reset(): Promise<Promise<boolean>[]> {
    const shown = nextToast();
    const undone = TestBed.inject(UIToast).showUndoToast('Reset');
    toast = await shown;
    return [undone];
  }

  const key = (name: string, root: ParentNode = app) =>
    [...root.querySelectorAll('button')].find(({ textContent }) =>
      textContent.includes(name),
    );
  const undoKey = () => key('TOAST_UNDO_BUTTON', toast.shadowRoot);

  /** Through the shadow root of a message. */
  const focused = () =>
    (
      document.activeElement.shadowRoot?.activeElement ?? document.activeElement
    ).textContent.trim();

  const guards = () => [
    ...app.querySelectorAll<HTMLElement>(
      'ion-app > [tabindex="0"][aria-hidden="true"]',
    ),
  ];
  /** What Tab does at the end of a place: the browser goes on to the guard behind it. */
  const leave = (from: HTMLElement, guard: number) => {
    from.focus();
    guards()[guard].focus();
    return focused();
  };

  it('are the next stop behind the form that it lies over, and lead round to that', async () => {
    await openForm();
    await reset();

    expect(leave(key('Start'), 1)).toBe('TOAST_UNDO_BUTTON');
    expect(leave(undoKey(), 2)).toBe('Close');
    expect(leave(undoKey(), 1)).toBe('Start');
  });

  it('take the focus of a tap and give it back to the form once they were used', async () => {
    await openForm();
    const [undone] = await reset();
    key('Start').focus();
    undoKey().focus();
    expect(focused()).toBe('TOAST_UNDO_BUTTON');

    undoKey().click();

    expect(await undone).toBeTrue();
    expect(focused()).toBe('Start');
  });

  it('give it back to the page as well', async () => {
    const [undone] = await reset();
    key('New brew').focus();
    undoKey().focus();

    undoKey().click();

    expect(await undone).toBeTrue();
    expect(focused()).toBe('New brew');
  });

  it('are as large as any other key, 6 off the edges of a message as wide as the screen', async () => {
    await reset();
    const [undo] = toast.shadowRoot.querySelectorAll('button');
    const size = undo.getBoundingClientRect();
    const message = toast.shadowRoot
      .querySelector('.toast-wrapper')
      .getBoundingClientRect();

    expect(toast.shadowRoot.querySelectorAll('button').length).toBe(1);
    expect([size.height, size.width >= 44]).toEqual([44, true]);
    expect(message.height).toBe(56);
    expect(message.width).toBe(Math.min(480, window.innerWidth - 32));
    expect(message.right - size.right).toBeCloseTo(6, 0);
    expect(window.innerHeight - message.bottom).toBeCloseTo(12, 0);
  });

  it('have a sign, a word and an edge beside them where something went wrong', async () => {
    const shown = nextToast();
    void TestBed.inject(UIToast).showErrorToast('No space left', false);
    toast = await shown;
    const part = (name: string) =>
      toast.shadowRoot.querySelector<HTMLElement>(`[part~="${name}"]`);
    const message = toast.shadowRoot.querySelector('.toast-wrapper');
    const accent = 'rgb(255, 122, 136)';

    expect(getComputedStyle(message).borderTopWidth).toBe('2px');
    expect(getComputedStyle(message).borderTopColor).toBe(accent);
    expect(getComputedStyle(part('icon')).color).toBe(accent);
    expect(part('header').textContent).toBe('TOAST_ERROR');
    expect(part('message').getBoundingClientRect().top).toBeGreaterThanOrEqual(
      part('header').getBoundingClientRect().bottom,
    );
    const [close] = toast.shadowRoot.querySelectorAll('button');
    expect(close.getBoundingClientRect().height).toBe(44);
    expect(close.getBoundingClientRect().top).toBeCloseTo(
      message.getBoundingClientRect().top + 8,
      0,
    );
  });
});
