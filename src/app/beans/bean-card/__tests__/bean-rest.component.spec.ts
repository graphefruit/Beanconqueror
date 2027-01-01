import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { BeanRestLine } from '../bean-card-texts';
import { BeanRestComponent } from '../bean-rest.component';

const REST: BeanRestLine = {
  share: 0.8,
  low: false,
  portions: false,
  strong: '2.400\u00a0g',
  figure: { number: '2.400', unit: 'g' },
  quiet: 'von 3.000 g',
  dot: false,
  spoken: 'Rest 2.400 von 3.000 Gramm',
};

@Component({
  imports: [BeanRestComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div [style.width.px]="width()">
    <app-bean-rest [rest]="rest()" [small]="small()" [large]="large()" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(334);
  public readonly rest = signal(REST);
  public readonly small = signal(false);
  public readonly large = signal(false);
}

describe('BeanRestComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  const find = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const box = (selector: string) => find(selector).getBoundingClientRect();

  async function show(line: Partial<BeanRestLine> = {}): Promise<void> {
    fixture.componentInstance.rest.set({ ...REST, ...line });
    await fixture.whenStable();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await show();
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('shows the amount large over a bar of the whole width', () => {
    expect(find('.text').textContent.replace(/\s+/g, ' ').trim()).toBe(
      '2.400 g von 3.000 g',
    );
    expect(getComputedStyle(find('.bq-figure')).fontSize).toBe('22px');
    expect(box('app-rest-bar').width).toBe(334);
    expect(box('app-rest-bar').height).toBe(8);
    expect(box('app-rest-bar').top).toBeGreaterThanOrEqual(box('.row').bottom);
    expect(
      find('app-rest-bar').style.getPropertyValue('--bq-rest').trim(),
    ).toBe('0.8');
  });

  it('keeps both in one line for the compact view and grows in the head of the details', async () => {
    fixture.componentInstance.small.set(true);
    await show();
    expect(box('app-rest-bar').width).toBe(150);
    expect(box('app-rest-bar').top).toBeLessThan(box('.row').bottom);

    fixture.componentInstance.small.set(false);
    fixture.componentInstance.large.set(true);
    await show();
    expect(getComputedStyle(find('.bq-figure')).fontSize).toBe('28px');
    expect(box('app-rest-bar').height).toBe(10);
  });

  it('moves the bag below the rest where the card is too narrow, the rest kept whole', async () => {
    document.documentElement.style.fontSize = '200%';
    fixture.componentInstance.width.set(180);
    await show();

    expect(box('.quiet').right).toBeLessThanOrEqual(
      box('app-bean-rest').right + 0.5,
    );
    expect(find('.strong').getClientRects().length).toBe(1);
  });

  it('colours the bar by its state: nearly empty, frozen', async () => {
    const tone = () => find('app-rest-bar').getAttribute('data-tone');
    expect(tone()).toBe('plain');
    await show({ low: true });
    expect(tone()).toBe('low');
    await show({ low: true, frozen: true });
    expect(tone()).toBe('frozen');
  });

  it('shows no bar without a share, as for a bag of several portions, but one for an empty bag', async () => {
    await show({ share: undefined, portions: true });
    expect(find('app-rest-bar')).toBeNull();
    await show({ share: 0 });
    expect(find('app-rest-bar')).not.toBeNull();
  });
});
