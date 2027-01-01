import { Component, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { IonToolbar } from '@ionic/angular';

/** The head of a form with the tokens and blocks of the app. */
@Component({
  imports: [IonToolbar],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../bq-tokens.scss',
    '../_bq-blocks.scss',
    '../../test-utils/drawn-part.scss',
  ],
  template: `<ion-toolbar class="bq-head page"
    ><div class="bq-form-title">
      <span role="heading" aria-level="1">{{ text }}</span>
    </div></ion-toolbar
  >`,
})
class HostComponent {
  public text = 'Edit bean';
}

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

  it('takes two lines at most, which the head has room for', async () => {
    document.documentElement.style.fontSize = '200%';
    const fixture = TestBed.createComponent(HostComponent);
    const page = fixture.nativeElement as HTMLElement;
    page.style.cssText = 'display: block; width: 130px';
    document.body.append(page);
    fixture.componentInstance.text =
      'Neue Röstmaschine hinzufügen und dann bearbeiten';
    await fixture.whenStable();
    const height =
      page.querySelector<HTMLElement>('.bq-form-title').offsetHeight;
    page.remove();

    expect(height).toBe(44);
  });

  for (const size of ['100%', '200%']) {
    it(`shows its letters whole at ${size}, those that reach below the line too`, async () => {
      document.documentElement.style.fontSize = size;
      const fixture = TestBed.createComponent(HostComponent);
      fixture.componentInstance.text = 'Bohne hinzufügen';
      const page = fixture.nativeElement as HTMLElement;
      document.body.append(page);
      await document.fonts.load('600 1rem Inter');
      await fixture.whenStable();
      const text = page.querySelector<HTMLElement>('[role="heading"]');
      const { scrollHeight, clientHeight } = text;
      page.remove();

      expect(scrollHeight).toBeLessThanOrEqual(clientHeight);
    });
  }
});
