import {
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  IonApp,
  IonItem,
  IonList,
  ModalController,
  provideIonicAngular,
} from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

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

/** A phone of 390 by 400, with the tokens and blocks of the app. */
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
  />`,
})
class PhoneComponent {}

const WHITE = 'rgb(255, 255, 255)';

describe('a flat sheet', () => {
  let fixture: ComponentFixture<PhoneComponent>;

  function modal(): HTMLIonModalElement {
    return document.querySelector('ion-modal');
  }

  /** Where a part begins and ends in the sheet: from its sides and its upper edge. */
  function place(selector: string): Record<string, number> {
    const sheet = modal()
      .shadowRoot.querySelector('.modal-wrapper')
      .getBoundingClientRect();
    const part = modal().querySelector(selector).getBoundingClientRect();
    return {
      start: Math.round(part.left - sheet.left),
      end: Math.round(sheet.right - part.right),
      top: Math.round(part.top - sheet.top),
      height: Math.round(part.height),
    };
  }

  async function open(flat: boolean, props = {}): Promise<void> {
    const shown = new Promise((resolve) =>
      document.addEventListener('ionModalDidPresent', resolve, { once: true }),
    );
    void openSheet(TestBed.inject(ModalController), {
      component: SheetComponent,
      props,
      tablet: false,
      flat,
    });
    await shown;
    while (modal().querySelector('ion-item:not(.hydrated)')) {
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
    await modal()?.dismiss();
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('is as light as a card and has no grip', async () => {
    await open(true);
    const wrapper = modal().shadowRoot.querySelector('.modal-wrapper');

    expect(getComputedStyle(wrapper).backgroundColor).toBe(WHITE);
    expect(modal().shadowRoot.querySelector('.modal-handle')).toBeNull();
  });

  it('begins with its title in a row of 44, closer to its edge on a low screen', async () => {
    const top = matchMedia('(max-height: 600px)').matches ? 8 : 12;

    await open(true);
    const title = getComputedStyle(modal().querySelector('h1'));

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
    const rows = getComputedStyle(modal().querySelector('ion-list'));

    expect([rows.boxShadow, rows.borderTopWidth]).toEqual(['none', '0px']);
    expect(place('ion-item')).toEqual(
      jasmine.objectContaining({ start: 6, end: 6 }),
    );
    expect(place('.name').start).toBe(16);
    // A rounded row would bend the line below it.
    const between = modal().querySelector('ion-item:nth-child(2)').shadowRoot;
    expect(
      getComputedStyle(between.querySelector('.item-native')).borderRadius,
    ).toBe('0px');
  });

  it('leaves every other sheet as it is', async () => {
    await open(false);
    const wrapper = modal().shadowRoot.querySelector('.modal-wrapper');

    expect(getComputedStyle(wrapper).backgroundColor).not.toBe(WHITE);
    expect(modal().shadowRoot.querySelector('.modal-handle')).not.toBeNull();
    expect(getComputedStyle(modal().querySelector('h1')).fontSize).toBe('17px');
    expect(place('ion-item').start).toBe(17);
  });
});
