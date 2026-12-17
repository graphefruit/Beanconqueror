import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { UIHelper } from '../../../../services/uiHelper';
import { CompatibleDevicesLinkComponent } from '../compatible-devices-link.component';

describe('CompatibleDevicesLinkComponent', () => {
  it('keeps its symbol after the last word when the link wraps on a narrow screen', async () => {
    TestBed.configureTestingModule({
      imports: [CompatibleDevicesLinkComponent],
      providers: [
        provideTranslateService(),
        {
          provide: UIHelper,
          useValue: { openExternalWebpage: jasmine.createSpy() },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      DEVICES: {
        COMPATIBLE_DEVICES: 'Kompatible Geräte auf beanconqueror.com',
      },
    });
    translate.use('de');
    const fixture = TestBed.createComponent(CompatibleDevicesLinkComponent);
    // The width a 320 screen leaves at 200 % text.
    const host = fixture.nativeElement as HTMLElement;
    host.style.width = '177px';
    host.style.fontSize = '32px';
    host.style.setProperty('--bq-space-1', '4px');
    fixture.detectChanges();
    await fixture.whenStable();

    const link = host.querySelector('a');
    const icon = host.querySelector('ion-icon').getBoundingClientRect();
    const text = [...link.childNodes].find(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
    );
    const range = document.createRange();
    range.selectNodeContents(text);
    const lastLine = [...range.getClientRects()]
      .filter((box) => box.width > 0)
      .sort((a, b) => a.top - b.top || a.right - b.right)
      .at(-1);

    expect(icon.width).toBeGreaterThanOrEqual(16);
    expect(icon.right).toBeLessThanOrEqual(host.getBoundingClientRect().right);
    // Right after the end of the last line of text, on that line.
    expect(icon.left - lastLine.right).toBeLessThanOrEqual(8);
    expect(icon.bottom).toBeGreaterThan(lastLine.top);
    expect(icon.top).toBeLessThan(lastLine.bottom);
  });
});
