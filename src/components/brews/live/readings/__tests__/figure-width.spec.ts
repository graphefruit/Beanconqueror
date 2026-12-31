import { Component, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { figureWidth } from '../figure-width';

@Component({
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
  ],
  template: `<span class="bq-figure" style="font-size: 100px"></span>`,
})
class HostComponent {}

describe('figureWidth', () => {
  it('is that of the font in which the app sets a number', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    const page = fixture.nativeElement as HTMLElement;
    document.body.append(page);
    const [face] = await document.fonts.load('600 1rem "BQ Digits"');
    expect(face).withContext('the font is there').toBeDefined();
    const figure = page.querySelector('span');
    for (const text of [
      '0:24',
      '1:02:03',
      '31,7',
      '36.0',
      '1000',
      '-118,6',
      '–',
      '1\u00a0:\u00a016,7',
    ]) {
      figure.textContent = text;
      expect(100 * figureWidth({ text }))
        .withContext(text)
        .toBeCloseTo(figure.getBoundingClientRect().width, 0);
    }
    page.remove();
  });
});
