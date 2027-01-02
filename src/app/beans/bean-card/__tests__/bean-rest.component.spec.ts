import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { ValueText } from '../../../../stores/core/value-text';
import { BeanLinePart } from '../bean-card-line.component';
import { BeanRestLine } from '../bean-card-texts';
import { BeanRestComponent } from '../bean-rest.component';

const REST: BeanRestLine = {
  share: 0.8,
  low: false,
  strong: '2.400\u00a0g',
  figure: { number: '2.400', unit: 'g' },
  quiet: 'von 3.000 g',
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
    <app-bean-rest
      [rest]="rest()"
      [age]="age()"
      [state]="state()"
      [small]="small()"
      [large]="large()"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(334);
  public readonly rest = signal<BeanRestLine | undefined>(REST);
  public readonly age = signal<ValueText | undefined>(undefined);
  public readonly state = signal<BeanLinePart[]>([]);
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
    // Where a line breaks goes by the font, which comes after the first drawing.
    await document.fonts.load('1rem Inter');
    await show();
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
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
    expect(box('app-rest-bar').top).toBeLessThan(box('.text').bottom);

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

  it('shows no bar without a share, but one for an empty bag, and a piece for each portion', async () => {
    await show({ share: undefined });
    expect(find('app-rest-bar')).toBeNull();
    await show({ share: 0 });
    expect(find('app-rest-bar')).not.toBeNull();
    await show({ share: undefined, parts: [60, 60, 30] });
    const pieces = [
      ...find('app-rest-bar').querySelectorAll<HTMLElement>('.part'),
    ].map((piece) => piece.getBoundingClientRect().width);
    expect(pieces.length).toBe(3);
    expect(pieces[2]).toBeCloseTo(pieces[0] / 2, 0);
  });

  it('has the age at the end of the line of the rest, alone as well', async () => {
    fixture.componentInstance.age.set({
      shown: '14 Tage alt',
      spoken: '14 Tage alt',
      figure: { number: '14', unit: 'Tage alt' },
    });
    await show();
    expect(box('.age').right).toBeCloseTo(box('app-bean-rest').right, 0);
    expect(box('.age').bottom).toBeCloseTo(box('.text').bottom, 0);

    fixture.componentInstance.rest.set(undefined);
    await fixture.whenStable();
    expect(find('.text')).toBeNull();
    expect(box('.age').left).toBe(box('app-bean-rest').left);
  });

  it('keeps the rest at the end of the compact line with large text', async () => {
    fixture.componentInstance.small.set(true);
    fixture.componentInstance.width.set(264);
    fixture.componentInstance.age.set({
      shown: '9 Tage',
      spoken: '9 Tage',
      figure: { number: '9', unit: 'Tage' },
    });
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    await show({
      strong: '620\u00a0g',
      figure: { number: '620', unit: 'g' },
      quiet: '',
    });

    expect(box('.text').right).toBeCloseTo(box('app-bean-rest').right, 0);
  });

  it('has the word that wraps behind the days right below them with large text', async () => {
    fixture.componentInstance.width.set(264);
    fixture.componentInstance.age.set({
      shown: '14 Tage alt · pausiert',
      spoken: '14 Tage alt, pausiert',
      figure: { number: '14', unit: 'Tage alt · pausiert' },
    });
    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    await show();
    const lines = document.createRange();
    lines.selectNodeContents(find('.age small'));
    const [first, second] = lines.getClientRects();

    // A line of the words that it stands among, 14 in 1.4 at 200 %.
    expect(second.top - first.top).toBeLessThanOrEqual(40);
  });

  it('puts the word for a low rest behind it in strong letters, the one for empty quiet', async () => {
    const note = () =>
      getComputedStyle(find('.quiet:last-of-type > span')).fontWeight;
    await show({ low: true, note: 'fast leer' });
    expect(find('.text').textContent).toContain('\u00a0· fast leer');
    expect(note()).toBe('600');
    await show({ share: 0, low: true, note: 'leer' });
    expect(note()).toBe('400');
  });

  it('lets a frozen bean stand with its state in the compact line, the bar below it with large text', async () => {
    fixture.componentInstance.small.set(true);
    fixture.componentInstance.state.set([
      { text: 'Gefroren', sign: 'frozen' },
      { text: 'K7' },
    ]);
    await show();
    expect(box('app-bean-card-line').right).toBeLessThanOrEqual(
      box('app-rest-bar').left,
    );
    expect(box('.text').right).toBeCloseTo(box('app-bean-rest').right, 0);

    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    await show();
    expect(box('app-rest-bar').top).toBeGreaterThanOrEqual(box('.text').bottom);
  });
});
