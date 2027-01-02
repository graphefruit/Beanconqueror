import {
  ChangeDetectionStrategy,
  Component,
  EnvironmentProviders,
  Provider,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonApp, ModalController, provideIonicAngular } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import german from '../assets/i18n/de.json';
import { nextModal } from './next-modal';

/** A phone with the styles, tokens and blocks of the app. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonApp],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    // Lays out the page in the sheet, so that its content gives way to its foot.
    '../../node_modules/@ionic/angular/css/core.css',
    './drawn-part.scss',
    '../app/app.scss',
    '../theme/bq-tokens.scss',
    '../theme/_bq-blocks.scss',
  ],
  styles: 'ion-app.page { position: absolute; inset: 0 auto auto 0; }',
  template: `<ion-app
    class="page"
    [style.width.px]="width()"
    [style.height.px]="height()"
  />`,
})
class PhoneComponent {
  public readonly width = signal(320);
  public readonly height = signal(400);
}

function nextFrame(): Promise<number> {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

/** A sheet as it is drawn on a phone, in German, whose words are the longest. */
export class SheetOnPhone {
  private phone: ComponentFixture<PhoneComponent>;
  private modal: HTMLIonModalElement | undefined;

  public async start(
    providers: readonly (Provider | EnvironmentProviders)[] = [],
  ): Promise<void> {
    TestBed.configureTestingModule({
      imports: [PhoneComponent],
      providers: [
        provideTranslateService(),
        provideIonicAngular({
          mode: 'md',
          animated: false,
          useSetInputAPI: true,
        }),
        ...providers,
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', german);
    translate.use('de');
    this.phone = TestBed.createComponent(PhoneComponent);
    document.body.append(this.phone.nativeElement as HTMLElement);
    await this.phone.whenStable();
  }

  /** @param textSize that of the phone, in percent */
  public async open(
    { width, height = 400, textSize = 100 }: Record<string, number>,
    present: (modals: ModalController) => unknown,
  ): Promise<void> {
    document.documentElement.style.fontSize = `${textSize}%`;
    this.phone.componentInstance.width.set(width);
    this.phone.componentInstance.height.set(height);
    await this.phone.whenStable();
    const shown = nextModal();
    void present(TestBed.inject(ModalController));
    this.modal = await shown;
    while (!this.find('ion-range').shadowRoot?.querySelector('.range-knob')) {
      await nextFrame();
    }
    await this.settled();
  }

  /** Ionic draws some frames after a change, and the sheet follows that. */
  public async settled(): Promise<void> {
    for (let frame = 0; frame < 15; frame++) {
      await nextFrame();
    }
  }

  public async close(): Promise<void> {
    document.documentElement.style.fontSize = '';
    await this.modal?.dismiss();
    (this.phone.nativeElement as HTMLElement).remove();
  }

  public find<E extends HTMLElement = HTMLElement>(selector: string): E {
    const found = this.modal.querySelector<E>(selector);
    if (!found) {
      throw new Error(`There is no ${selector}`);
    }
    return found;
  }

  /** Where a part is on the phone, which the page of the tests may have scrolled. */
  public box(part: Element | string): DOMRect {
    const element = typeof part === 'string' ? this.find(part) : part;
    const { x, y, width, height } = element.getBoundingClientRect();
    const phone = this.modal.getBoundingClientRect();
    return new DOMRect(x - phone.x, y - phone.y, width, height);
  }
}
