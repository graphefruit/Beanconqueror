import { TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { HeaderDismissButtonComponent } from '../header-dismiss-button.component';

describe('HeaderDismissButtonComponent', () => {
  it('is named Back and reports a click', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HeaderDismissButtonComponent);
    await fixture.whenStable();
    let dismissed = 0;
    fixture.componentInstance.dismissed.subscribe(() => dismissed++);

    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-button',
    );
    // Ionic moves the name to the button in its shadow root once it has started.
    expect(
      button.shadowRoot?.querySelector('button')?.getAttribute('aria-label') ??
        button.getAttribute('aria-label'),
    ).toBe('BACK');
    (button as HTMLElement).click();

    expect(dismissed).toBe(1);
  });

  it('is as high as its button, also at large text', async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HeaderDismissButtonComponent);
    const host = fixture.nativeElement as HTMLElement;
    host.style.fontSize = '32px';
    document.body.append(host);
    await fixture.whenStable();

    expect(host.getBoundingClientRect().height).toBe(
      host.querySelector('app-header-button').getBoundingClientRect().height,
    );
    host.remove();
  });
});
