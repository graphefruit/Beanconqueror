import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  IonApp,
  ModalController,
  provideIonicAngular,
  ToastController,
} from '@ionic/angular';

import type { MessageHost } from '../../../../interfaces/overlay/message-host';
import { OverlayStackA11yService } from '../../../../services/a11y/overlay-stack-a11y.service';
import { nextModal } from '../../../../test-utils/next-modal';
import { openSheet, SheetResult } from '../open-sheet';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<h1 tabindex="-1">View</h1>
    <button type="button" class="close">Close</button>
    <p style="height: 60px">Curves</p>
    <div class="end" style="height: var(--bq-sheet-inset)"></div>
    <button type="button" class="reference">Reference curve</button>`,
})
class SheetComponent {}

/** A brew that runs on a phone of 390 by 400, with the tokens and blocks of the app. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonApp],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<ion-app
    style="position: absolute; inset: 0 auto auto 0; width: 390px; height: 400px"
  >
    <div style="position: absolute; inset: 0">
      <button type="button" class="behind">Back</button>
      <footer
        #bar
        style="position: absolute; inset: auto 0 0 0"
        [style.height.px]="height()"
      >
        <button type="button" class="tare">Tare</button>
        <button type="button" class="done">Done</button>
      </footer>
    </div>
  </ion-app>`,
})
class BrewComponent {
  public readonly height = signal(68);
  public readonly bar = viewChild.required<ElementRef<HTMLElement>>('bar');
}

const frame = () => new Promise((next) => requestAnimationFrame(next));

describe('a sheet above what stays in use', () => {
  let fixture: ComponentFixture<BrewComponent>;
  let modal: HTMLIonModalElement | undefined;
  let closed: Promise<SheetResult<unknown>>;

  function find(selector: string): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector(selector);
  }

  /** The upper and the lower edge of a part in the shadow root of the modal. */
  function edges(selector: string): number[] {
    const { top, bottom } = modal.shadowRoot
      .querySelector(selector)
      .getBoundingClientRect();
    return [Math.round(top), Math.round(bottom)];
  }

  /** What a tap at this point reaches, whatever another spec has left in the document. */
  function under(x: number, y: number): Element | undefined {
    return document
      .elementsFromPoint(x, y)
      .find((element) => (fixture.nativeElement as Element).contains(element));
  }

  /** Opens it as a phone does, or as a dialog in the middle of a tablet. */
  async function open(tablet = false): Promise<void> {
    const shown = nextModal();
    closed = openSheet(TestBed.inject(ModalController), {
      component: SheetComponent,
      props: {},
      tablet,
      above: fixture.componentInstance.bar().nativeElement,
    });
    modal = await shown;
    // Ionic sets up how the sheet is dragged right after it.
    await frame();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [BrewComponent],
      providers: [
        provideIonicAngular({
          mode: 'md',
          animated: false,
          useSetInputAPI: true,
        }),
      ],
    });
    fixture = TestBed.createComponent(BrewComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    TestBed.inject(OverlayStackA11yService).start();
  });

  afterEach(async () => {
    await modal?.dismiss();
    modal = undefined;
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('ends at its upper edge, and so does the dimming', async () => {
    await open();

    expect(edges('.modal-wrapper')[1]).toBe(332);
    expect(edges('ion-backdrop')).toEqual([0, 332]);
  });

  it('dims the brew no more in dark mode than in light mode', async () => {
    const { classList } = document.documentElement;
    classList.add('ion-palette-dark', 'md');
    try {
      await open();
      const { backgroundColor, opacity } = getComputedStyle(
        modal.shadowRoot.querySelector('ion-backdrop'),
      );

      expect([backgroundColor, opacity]).toEqual(['rgb(33, 25, 20)', '0.45']);
    } finally {
      // Not "md" as well: Ionic sets it once, for all tests.
      classList.remove('ion-palette-dark');
    }
  });

  it('follows that edge as the bar grows, and stays as high as its content', async () => {
    await open();
    const [top] = edges('.modal-wrapper');

    fixture.componentInstance.height.set(120);
    await fixture.whenStable();
    await frame();
    await frame();

    expect(edges('.modal-wrapper')).toEqual([top - 52, 280]);
  });

  it('takes the whole screen once the bar has gone', async () => {
    await open();
    fixture.componentInstance.bar().nativeElement.style.display = 'none';
    await frame();
    await frame();

    expect(edges('.modal-wrapper')[1]).toBe(400);
  });

  it('stands in the middle of the rest on a tablet', async () => {
    await open(true);
    const [top, bottom] = edges('.modal-wrapper');

    expect(Math.abs(top - (332 - bottom))).toBeLessThanOrEqual(1);
  });

  it('keeps nothing free for the home bar of the phone, which the bar does', async () => {
    const { style } = document.documentElement;
    style.setProperty('--bq-sheet-inset', '34px');
    await open();
    const { height } = find('.end').getBoundingClientRect();
    style.removeProperty('--bq-sheet-inset');

    expect(height).toBe(0);
  });

  it('leaves the taps there to it, and takes those beside the sheet', async () => {
    await open();
    const [top] = edges('.modal-wrapper');
    const done = find('.done').getBoundingClientRect();

    expect(under(done.x + 2, done.y + 2)).toBe(find('.done'));
    expect(under(20, 10)).toBe(modal);
    expect(under(20, top - 5)).toBe(modal);
  });

  it('closes with a tap beside it, as every sheet, and with none on it', async () => {
    await open();
    modal.shadowRoot.querySelector<HTMLElement>('.modal-wrapper').click();
    find('.close').click();
    expect(find('.close')).not.toBeNull();

    (under(20, 10) as HTMLElement).click();

    expect(await closed).toEqual({ data: undefined, role: 'backdrop' });
  });

  describe('for a keyboard', () => {
    function guards(): HTMLElement[] {
      return [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
          'ion-app > [tabindex="0"][aria-hidden="true"]',
        ),
      ];
    }

    /** What Tab does at the end of a place: the browser goes on to the guard behind it. */
    function leave(from: string, guard: number): string {
      find(from).focus();
      guards()[guard].focus();
      return document.activeElement.className;
    }

    beforeEach(() => open());

    it('goes on from the sheet to the bar and round to the sheet', () => {
      expect(leave('.reference', 2)).toBe('tare');
      expect(leave('.done', 1)).toBe('close');
    });

    it('goes back from the sheet to the bar and round to the sheet', () => {
      expect(leave('.close', 1)).toBe('done');
      expect(leave('.tare', 0)).toBe('reference');
    });

    it('takes in a message whose key stays in reach, both ways round', async () => {
      const message = await TestBed.inject(ToastController).create({
        buttons: ['Undo'],
      });
      (message as MessageHost).isInReach = true;
      await message.present();
      const leaveMessage = (guard: number) => {
        message.shadowRoot.querySelector('button').focus();
        guards()[guard].focus();
        return document.activeElement.className;
      };

      leave('.reference', 2);
      expect(document.activeElement).toBe(message);
      expect(leaveMessage(3)).toBe('tare');
      expect(leave('.done', 1)).toBe('close');

      expect(leaveMessage(2)).toBe('reference');
      expect(leave('.close', 1)).toBe('done');
      leave('.tare', 0);
      expect(document.activeElement).toBe(message);
      await message.dismiss();
    });

    it('begins at the bar for who comes from outside', () => {
      (document.activeElement as HTMLElement).blur();
      guards()[0].focus();

      expect(document.activeElement).toBe(find('.tare'));
    });
  });
});
