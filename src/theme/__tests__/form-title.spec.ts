import { Component, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonToolbar } from '@ionic/angular';

/** The head of a form with the tokens and blocks of the app. */
@Component({
  imports: [IonToolbar],
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../bq-tokens.scss', '../_bq-blocks.scss'],
  template: `<ion-toolbar class="bq-head"
    ><div class="bq-form-title">Edit bean</div></ion-toolbar
  >`,
})
class HostComponent {}

describe('the title of a form', () => {
  afterEach(() => (document.documentElement.style.fontSize = ''));

  async function title(): Promise<CSSStyleDeclaration> {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    return getComputedStyle(
      (fixture.nativeElement as HTMLElement).querySelector('.bq-form-title'),
    );
  }

  it('is as large and strong as the title of any other page', async () => {
    const shown = await title();

    expect(shown.fontSize).toBe('17px');
    expect(shown.fontWeight).toBe('600');
  });

  it('stops at 20 at large text and still wraps', async () => {
    document.documentElement.style.fontSize = '200%';
    const shown = await title();

    expect(shown.fontSize).toBe('20px');
    expect(shown.whiteSpace).toBe('normal');
  });
});
