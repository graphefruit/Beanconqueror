import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { ArchiveRowComponent } from '../archive-row.component';

@Component({
  imports: [ArchiveRowComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
  ],
  template: `<div class="page" lang="de" [style.width.px]="width()">
    <app-archive-row
      label="Archiv · 1&nbsp;Zubereitung"
      say="Archiv, 1 Zubereitung"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(320);
}

describe('the row of the archive as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(() => part.open(HostComponent));
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  for (const [textSize, height] of [
    [100, 52],
    [200, 106],
  ]) {
    it(`has ${textSize === 100 ? 'one line' : 'two lines, no word parted'} at 320 and ${textSize} %`, async () => {
      await part.resize(320, textSize);
      refreshTextScale(document);
      await part.drawn();
      const { top, bottom } = part.place('button');
      expect(Math.round(bottom - top)).toBe(height);
      const symbols = part.all('ion-icon');
      expect(symbols.map((symbol) => symbol.offsetHeight)).toEqual([20, 20]);
    });
  }
});

describe('ArchiveRowComponent', () => {
  let fixture: ComponentFixture<ArchiveRowComponent>;

  beforeEach(async () => {
    fixture = TestBed.createComponent(ArchiveRowComponent);
    fixture.componentRef.setInput('label', 'Archiv · 4 Zubereitungen');
    fixture.componentRef.setInput('say', 'Archiv, 4 Zubereitungen');
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('is one button that shows the count and says it without the dot', () => {
    const button = (fixture.nativeElement as HTMLElement).querySelector(
      'button',
    );
    // In pieces, so the dot never ends a line.
    expect(
      [...button.querySelectorAll('.piece')].map((piece) => piece.textContent),
    ).toEqual(['Archiv', '4 Zubereitungen']);
    expect(button.getAttribute('aria-label')).toBe('Archiv, 4 Zubereitungen');
    expect(
      [...button.querySelectorAll('ion-icon')].every(
        (icon) => icon.getAttribute('aria-hidden') === 'true',
      ),
    ).toBeTrue();

    let opened = 0;
    fixture.componentInstance.opened.subscribe(() => opened++);
    button.click();
    expect(opened).toBe(1);
  });

  it('is a row of 52 with its symbol of 20 at the start, set as the name of a card', () => {
    const tokens: Record<string, string> = {
      '--bq-space-1': '4px',
      '--bq-space-2': '8px',
      '--bq-space-4': '16px',
      '--bq-space-6': '24px',
      '--bq-space-8': '32px',
      '--bq-row-height': '52px',
      '--bq-space-3': '12px',
    };
    for (const [name, value] of Object.entries(tokens)) {
      document.documentElement.style.setProperty(name, value);
    }
    try {
      const button = (fixture.nativeElement as HTMLElement).querySelector(
        'button',
      );
      const [symbol, chevron] = [...button.querySelectorAll('ion-icon')];
      expect(getComputedStyle(button).minHeight).toBe('52px');
      expect(getComputedStyle(button).fontWeight).toBe('600');
      expect(getComputedStyle(button).paddingInlineStart).toBe('16px');
      const [icon, text] = [symbol, button.querySelector('.text')].map((part) =>
        part.getBoundingClientRect(),
      );
      expect(icon.width).toBe(20);
      expect(text.left - icon.right).toBe(12);
      // 20 in the column of 24 of the arrow ⌄, as on the cards above.
      expect(chevron.getBoundingClientRect().width).toBe(24);
      expect(getComputedStyle(chevron).fontSize).toBe('20px');
    } finally {
      for (const name of Object.keys(tokens)) {
        document.documentElement.style.removeProperty(name);
      }
    }
  });
});
