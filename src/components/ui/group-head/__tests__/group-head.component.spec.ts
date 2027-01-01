import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { GroupHeadComponent } from '../group-head.component';

@Component({
  imports: [GroupHeadComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<div style="width: 390px">
    <app-group-head
      label="Im Archiv"
      say="Im Archiv, 1 Zubereitung"
      [count]="1"
      [strong]="strong()"
    />
  </div>`,
})
class HostComponent {
  public readonly strong = signal(false);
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
});
