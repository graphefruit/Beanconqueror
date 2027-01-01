import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AlertController, ToastController } from '@ionic/angular';

/** A page with the styles of the app. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../bq-tokens.scss', '../../app/app.scss', '../_bq-blocks.scss'],
  template: `<div class="bq-page">
    <p style="width: 9.2em"></p>
  </div>`,
})
class HostComponent {}

describe('the styles of every page', () => {
  let element: HTMLElement;

  beforeEach(async () => {
    const fixture = TestBed.createComponent(HostComponent);
    element = fixture.nativeElement as HTMLElement;
    document.body.append(element);
    await fixture.whenStable();
  });

  afterEach(() => element.remove());

  it('draw no focus ring round a question, on which nothing can be pressed', async () => {
    const alert = await TestBed.inject(AlertController).create({
      header: 'Sure?',
      buttons: ['No'],
      animated: false,
    });
    try {
      await alert.present();
      const wrapper = alert.querySelector<HTMLElement>('.alert-wrapper');
      // As after a text field, when the browser shows where the focus is.
      wrapper.focus({ focusVisible: true });
      expect(wrapper.matches(':focus-visible')).toBeTrue();
      expect(getComputedStyle(wrapper).outlineStyle).toBe('none');
    } finally {
      await alert.dismiss();
    }
  });

  it('hyphenate a long word only, and leave no part of it short', () => {
    const style = getComputedStyle(element.querySelector('p'));
    expect(style.hyphens).toBe('auto');
    expect(style.getPropertyValue('hyphenate-limit-chars')).toBe('10 4 4');
  });

  it('do so in a short message, too', async () => {
    const toast = await TestBed.inject(ToastController).create({
      message: 'The attempt failed',
      animated: false,
    });
    try {
      await toast.present();
      const style = getComputedStyle(
        toast.shadowRoot.querySelector('[part="content"]'),
      );
      expect(style.hyphens).toBe('auto');
      expect(style.getPropertyValue('hyphenate-limit-chars')).toBe('10 4 4');
    } finally {
      await toast.dismiss();
    }
  });
});
