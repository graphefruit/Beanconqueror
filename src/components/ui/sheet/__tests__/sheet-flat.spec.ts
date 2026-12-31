import {
  ChangeDetectionStrategy,
  Component,
  input,
  Type,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  IonApp,
  IonCheckbox,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonToggle,
  ModalController,
  provideIonicAngular,
} from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { nextModal } from '../../../../test-utils/next-modal';
import { SheetHeadComponent } from '../../sheet-head/sheet-head.component';
import { openSheet } from '../open-sheet';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonItem, IonList, SheetHeadComponent],
  template: `<app-sheet-head title="View" [backName]="backName()" />
    <ion-list class="bq-rows" inset>
      <ion-item><span class="name">Weight</span></ion-item>
      <ion-item lines="full"><span>Flow</span></ion-item>
      <ion-item lines="none"><span>Pressure</span></ion-item>
    </ion-list>`,
})
class SheetComponent {
  public readonly backName = input<string>();
}

/** All that is chosen or switched in a sheet, the first of each kind on. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonCheckbox,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonToggle,
    SheetHeadComponent,
  ],
  template: `<app-sheet-head title="Choose" />
    <ion-radio-group value="v60">
      <ion-list class="bq-rows bq-choice bq-choice-rows" inset>
        @for (value of ['v60', 'jug']; track value) {
          <ion-item lines="none">
            <ion-radio [value]="value">
              <span class="label">V60</span>
              <span class="hint">Hand filter</span>
            </ion-radio>
          </ion-item>
        }
      </ion-list>
    </ion-radio-group>
    <ion-list class="bq-rows" inset>
      @for (on of [true, false]; track on) {
        <ion-item><ion-checkbox [checked]="on">Paper</ion-checkbox></ion-item>
        <ion-item><ion-toggle [checked]="on">Graph</ion-toggle></ion-item>
      }
    </ion-list>`,
})
class MarksComponent {}

/** A phone of 390 by 400, with the styles, tokens and blocks of the app. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonApp],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../app/app.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<ion-app
    style="position: absolute; inset: 0 auto auto 0; width: 390px; height: 400px"
  />`,
})
class PhoneComponent {}

const WHITE = 'rgb(255, 255, 255)';
const RED = 'rgb(199, 53, 69)';
const INK = 'rgb(33, 25, 20)';
const QUIET_INK = 'rgb(74, 56, 44)';
/** The edge of a field. */
const EDGE = 'rgb(138, 116, 100)';

describe('a flat sheet', () => {
  let fixture: ComponentFixture<PhoneComponent>;
  let modal: HTMLIonModalElement | undefined;

  /** Where a part begins and ends in the sheet: from its sides and its upper edge. */
  function place(selector: string): Record<string, number> {
    const sheet = modal.shadowRoot
      .querySelector('.modal-wrapper')
      .getBoundingClientRect();
    const part = modal.querySelector(selector).getBoundingClientRect();
    return {
      start: Math.round(part.left - sheet.left),
      end: Math.round(sheet.right - part.right),
      top: Math.round(part.top - sheet.top),
      height: Math.round(part.height),
    };
  }

  /** A part in the shadow root of an Ionic element. */
  function inside(selector: string, part: string): Element {
    return modal.querySelector(selector).shadowRoot.querySelector(part);
  }

  function drawn(selector: string, part: string): CSSStyleDeclaration {
    return getComputedStyle(inside(selector, part));
  }

  function size(selector: string, part: string): number[] {
    const { width, height } = inside(selector, part).getBoundingClientRect();
    return [Math.round(width), Math.round(height)];
  }

  async function open(
    flat: boolean,
    props = {},
    component: Type<unknown> = SheetComponent,
  ): Promise<void> {
    const shown = nextModal();
    void openSheet(TestBed.inject(ModalController), {
      component,
      props,
      tablet: false,
      flat,
    });
    modal = await shown;
    while (modal.querySelector('ion-item:not(.hydrated)')) {
      await new Promise((next) => requestAnimationFrame(next));
    }
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [PhoneComponent],
      providers: [
        provideTranslateService(),
        provideIonicAngular({
          mode: 'md',
          animated: false,
          useSetInputAPI: true,
        }),
      ],
    });
    fixture = TestBed.createComponent(PhoneComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
  });

  afterEach(async () => {
    document.documentElement.style.fontSize = '';
    await modal?.dismiss();
    modal = undefined;
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('is as light as a card and has no grip', async () => {
    await open(true);
    const wrapper = modal.shadowRoot.querySelector('.modal-wrapper');

    expect(getComputedStyle(wrapper).backgroundColor).toBe(WHITE);
    expect(modal.shadowRoot.querySelector('.modal-handle')).toBeNull();
  });

  it('begins with its title in a row of 44, closer to its edge on a low screen', async () => {
    const top = matchMedia('(max-height: 600px)').matches ? 8 : 12;

    await open(true);
    const title = getComputedStyle(modal.querySelector('h1'));

    expect(place('app-sheet-head')).toEqual({
      start: 0,
      end: 0,
      top: 0,
      height: top + 44,
    });
    expect(place('button')).toEqual({ start: 340, end: 6, top, height: 44 });
    expect([title.fontSize, title.fontWeight, title.lineHeight]).toEqual([
      '20px',
      '600',
      '25px',
    ]);
    expect(place('h1')).toEqual(
      jasmine.objectContaining({ start: 16, top: top + 10, height: 25 }),
    );
  });

  it('turns its head round for a language from right to left', async () => {
    document.dir = 'rtl';
    try {
      await open(true);

      expect(place('h1').end).toBe(16);
      expect(place('button').start).toBe(6);
    } finally {
      document.dir = '';
    }
  });

  it('begins with "‹", its title behind it, where it leads on from another', async () => {
    await open(true, { backName: 'Back' });

    expect(place('.back').start).toBe(4);
    expect(place('h1').start).toBe(52);
  });

  it('has its rows on itself and in no card, the words at the edge of the title', async () => {
    await open(true);
    const rows = getComputedStyle(modal.querySelector('ion-list'));

    expect([rows.boxShadow, rows.borderTopWidth]).toEqual(['none', '0px']);
    expect(place('ion-item')).toEqual(
      jasmine.objectContaining({ start: 6, end: 6 }),
    );
    expect(place('.name').start).toBe(16);
    // A rounded row would bend the line below it.
    const between = modal.querySelector('ion-item:nth-child(2)').shadowRoot;
    expect(
      getComputedStyle(between.querySelector('.item-native')).borderRadius,
    ).toBe('0px');
  });

  it('has the line below a row as wide as the row, and none below the last', async () => {
    await open(true);
    const lines = ['.item-native', '.item-inner'].map((part) =>
      [1, 2, 3].map(
        (row) => drawn(`ion-item:nth-child(${row})`, part).borderBottomWidth,
      ),
    );

    expect(lines).toEqual([
      ['1px', '1px', '0px'],
      ['0px', '0px', '0px'],
    ]);
  });

  it('shows what is chosen or switched on in red', async () => {
    await open(true, {}, MarksComponent);

    expect(drawn('ion-radio', '.radio-icon').borderColor).toBe(RED);
    expect(drawn('ion-radio', '.radio-inner').backgroundColor).toBe(RED);
    expect(drawn('ion-checkbox', '.checkbox-icon').backgroundColor).toBe(RED);
    expect(drawn('ion-toggle', '.toggle-icon').backgroundColor).toBe(RED);
    expect(drawn('ion-toggle', '.toggle-inner').backgroundColor).toBe(WHITE);
  });

  it('shows what is not as an outline, in a switch with a small knob', async () => {
    await open(true, {}, MarksComponent);
    const off = 'ion-toggle:not(.toggle-checked)';

    expect(
      drawn('ion-radio:not(.radio-checked)', '.radio-icon').borderColor,
    ).toBe(EDGE);
    expect(
      drawn('ion-checkbox:not(.checkbox-checked)', '.checkbox-icon')
        .borderColor,
    ).toBe(EDGE);
    expect(drawn(off, '.toggle-icon').backgroundColor).toBe(WHITE);
    expect(drawn(off, '.toggle-icon').boxShadow).toContain(EDGE);
    expect(drawn(off, '.toggle-inner').backgroundColor).toBe(QUIET_INK);
    expect(size(off, '.toggle-inner')).toEqual([16, 16]);
  });

  it('draws circle, box and switch as large as the design does, at large text too', async () => {
    document.documentElement.style.fontSize = '200%';
    await open(true, {}, MarksComponent);

    expect(drawn('ion-radio', '.radio-icon').borderWidth).toBe('2px');
    expect(size('ion-radio', '.radio-icon')).toEqual([22, 22]);
    expect(size('ion-checkbox', '.checkbox-icon')).toEqual([26, 26]);
    expect(size('ion-toggle', '.toggle-icon')).toEqual([46, 28]);
    expect(size('ion-toggle', '.toggle-inner')).toEqual([22, 22]);
  });

  it('leads a row with its name, the line below it quiet', async () => {
    await open(true, {}, MarksComponent);
    const letters = (selector: string) => {
      const style = getComputedStyle(modal.querySelector(selector));
      return [style.fontSize, style.fontWeight];
    };

    expect(letters('.label')).toEqual(['16px', '600']);
    expect(letters('.hint')).toEqual(['14px', '400']);
    expect(drawn('ion-toggle', '.label-text-wrapper').fontWeight).toBe('600');
  });

  it('has one ring around a row that a key has reached, and a ground below a pressed one', async () => {
    await open(true, {}, MarksComponent);
    const [reached, pressed] = modal.querySelectorAll('ion-item');
    // As Ionic marks them.
    reached.classList.add('ion-focused');
    reached.querySelector('ion-radio').classList.add('ion-focused');
    pressed.classList.add('ion-activated');
    await Promise.all(
      [reached, pressed]
        .flatMap((row) => row.shadowRoot.getAnimations())
        .map((fade) => fade.finished),
    );

    const ground = (row: Element) =>
      getComputedStyle(row.shadowRoot.querySelector('.item-native'), '::after');
    expect(drawn('ion-item', '.item-native').outlineStyle).toBe('solid');
    expect(
      getComputedStyle(reached.querySelector('ion-radio')).outlineStyle,
    ).toBe('none');
    expect(ground(reached).opacity).toBe('0');
    expect([ground(pressed).opacity, ground(pressed).backgroundColor]).toEqual([
      '1',
      'rgb(247, 240, 231)',
    ]);
  });

  it('leaves the marks of a choice in every other sheet in ink', async () => {
    await open(false, {}, MarksComponent);

    expect(drawn('ion-radio', '.radio-icon').borderColor).toBe(INK);
    expect(drawn('ion-checkbox', '.checkbox-icon').backgroundColor).toBe(INK);
  });

  it('draws a switch alike in every sheet', async () => {
    await open(false, {}, MarksComponent);
    const off = 'ion-toggle:not(.toggle-checked)';

    expect(drawn('ion-toggle', '.toggle-icon').backgroundColor).toBe(RED);
    expect(size('ion-toggle', '.toggle-icon')).toEqual([46, 28]);
    expect(size('ion-toggle', '.toggle-inner')).toEqual([22, 22]);
    expect(drawn(off, '.toggle-icon').backgroundColor).toBe(WHITE);
    expect(drawn(off, '.toggle-icon').boxShadow).toContain(EDGE);
    expect(drawn(off, '.toggle-inner').backgroundColor).toBe(QUIET_INK);
    expect(size(off, '.toggle-inner')).toEqual([16, 16]);
  });

  it('leaves every other sheet as it is', async () => {
    await open(false);
    const wrapper = modal.shadowRoot.querySelector('.modal-wrapper');

    expect(getComputedStyle(wrapper).backgroundColor).not.toBe(WHITE);
    expect(modal.shadowRoot.querySelector('.modal-handle')).not.toBeNull();
    expect(getComputedStyle(modal.querySelector('h1')).fontSize).toBe('17px');
    expect(place('ion-item').start).toBe(17);
  });
});
