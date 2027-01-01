import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { CardFavouriteMarkComponent } from '../../card-marks/card-marks.component';
import { ListRowComponent } from '../list-row.component';

@Component({
  imports: [CardFavouriteMarkComponent, ListRowComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<div style="width: 320px">
    <app-list-row
      objectCard
      title="Kiambu AA"
      panelId="bean"
      [subtitle]="
        lined()
          ? [{ pieces: ['Selbst geröstet'], unit: '', sign: 'selfRoasted' }]
          : []
      "
      [tileAtLargeText]="false"
    >
      <app-card-favourite-mark bqMarks />
      @if (valued()) {
        <p bqValues>19 days</p>
      }
    </app-list-row>
  </div>`,
})
class HostComponent {
  public readonly valued = signal(true);
  public readonly lined = signal(true);
}

describe('ListRowComponent as the card of a bean', () => {
  let fixture: ComponentFixture<HostComponent>;

  const find = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const box = (selector: string) => find(selector).getBoundingClientRect();

  async function draw(): Promise<void> {
    refreshTextScale(document);
    await fixture.whenStable();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await draw();
  });

  afterEach(() => {
    (fixture.nativeElement as HTMLElement).remove();
    document.documentElement.classList.remove('ion-palette-dark');
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  it('draws the line below its head only over values', async () => {
    expect(getComputedStyle(find('.rule')).display).toBe('block');

    fixture.componentInstance.valued.set(false);
    await draw();
    expect(getComputedStyle(find('.rule')).display).toBe('none');
  });

  it('keeps a heart that is only looked at 8 off the arrow', () => {
    expect(box('.chevron').left - box('.marks-line ion-icon').right).toBe(8);
  });

  it('has the heart at the same place without a second line', async () => {
    const heart = () => box('.marks-line ion-icon').left;
    const before = heart();

    fixture.componentInstance.lined.set(false);
    await draw();
    expect(find('app-list-row').classList).toContain('no-sub');
    expect(heart()).toBe(before);
  });

  it('keeps the sign of a state on the line of its word at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    await draw();
    const range = document.createRange();
    range.setStart(find('.sub .piece').firstChild, 0);
    range.setEnd(find('.sub .piece').firstChild, 6);
    const [sign, word] = [
      box('.sub app-card-sign ion-icon'),
      range.getBoundingClientRect(),
    ];

    expect(sign.top).toBeLessThan(word.bottom);
    expect(sign.bottom).toBeGreaterThan(word.top);
  });

  it('has a fine edge in dark mode, as every card', () => {
    const edge = (name: string) =>
      getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    expect(edge('--bq-card-edge')).toBe('transparent');

    // The dark values ask for the mode, which Ionic sets only once it has started.
    const hasMode = document.documentElement.matches('.md, .ios');
    document.documentElement.classList.add('ion-palette-dark', 'md');
    expect(edge('--bq-card-edge')).not.toBe('transparent');
    expect(edge('--bq-card-edge')).toBe(edge('--bq-list-card-edge'));
    document.documentElement.classList.toggle('md', hasMode);
  });
});
