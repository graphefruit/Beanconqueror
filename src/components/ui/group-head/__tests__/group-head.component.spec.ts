import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GroupHeadComponent } from '../group-head.component';

@Component({
  imports: [GroupHeadComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<div style="width: 390px" [attr.data-index]="row()">
    <app-group-head
      label="Im Archiv"
      say="Im Archiv, 1 Zubereitung"
      [count]="1"
      [strong]="strong()"
      [dense]="dense()"
    />
  </div>`,
})
class HostComponent {
  public readonly strong = signal(false);
  public readonly dense = signal(false);
  public readonly row = signal(3);
}

describe('GroupHeadComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const heading = () =>
    (fixture.nativeElement as HTMLElement).querySelector('h2');

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
  });

  it('is a heading of level 2 with the quiet count, said in words', () => {
    expect(heading().querySelector('.label').textContent).toBe('Im Archiv');
    expect(heading().querySelector('.count').textContent).toBe('1');
    expect(heading().getAttribute('aria-label')).toBe(
      'Im Archiv, 1 Zubereitung',
    );
    const { fontSize, fontWeight } = getComputedStyle(heading());
    expect([fontSize, fontWeight]).toEqual(['18px', '650']);
    expect(getComputedStyle(heading(), '::after').content).toBe('none');
  });

  it('stands 26 off the card above it, which keeps its own gap, and as much off the chips as the first one', async () => {
    const above = async (row: number, dense: boolean) => {
      fixture.componentInstance.row.set(row);
      fixture.componentInstance.dense.set(dense);
      await fixture.whenStable();
      return getComputedStyle(heading().parentElement).paddingTop;
    };

    // 12 below a card, 8 in the compact view.
    expect(await above(3, false)).toBe('14px');
    expect(await above(3, true)).toBe('18px');
    // 10 below the chips, which lead a list of several states.
    expect(await above(0, false)).toBe('16px');
  });

  it('is larger over a group of cards, with a line of 2 to the edge', async () => {
    fixture.componentInstance.strong.set(true);
    await fixture.whenStable();

    expect(getComputedStyle(heading()).fontSize).toBe('20px');
    const line = getComputedStyle(heading(), '::after');
    expect(line.height).toBe('2px');
    expect(parseFloat(line.width)).toBeGreaterThan(200);
    const { paddingTop, paddingBottom } = getComputedStyle(
      heading().parentElement,
    );
    expect([paddingTop, paddingBottom]).toEqual(['26px', '10px']);
  });

  it('may have a symbol instead of a count, and be a group within another one', async () => {
    const plain = TestBed.createComponent(GroupHeadComponent);
    plain.componentRef.setInput('label', 'Brew');
    plain.componentRef.setInput('icon', 'cafe-outline');
    plain.componentRef.setInput('level', 3);
    await plain.whenStable();
    const head = (plain.nativeElement as HTMLElement).querySelector('h2');

    expect(head.querySelector('ion-icon').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(head.querySelector('.count')).toBeNull();
    expect(head.getAttribute('aria-label')).toBeNull();
    expect(head.getAttribute('aria-level')).toBe('3');
    expect(heading().getAttribute('aria-level')).toBeNull();

    const sign = () =>
      head.querySelector('ion-icon').getBoundingClientRect().width;
    document.body.append(plain.nativeElement as HTMLElement);
    try {
      expect(sign()).toBe(24);
      // It grows with its word.
      document.documentElement.style.fontSize = '200%';
      expect(sign()).toBe(48);
    } finally {
      document.documentElement.style.fontSize = '';
      (plain.nativeElement as HTMLElement).remove();
    }
  });
});
