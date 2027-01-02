import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { CardValuesComponent } from '../../card-values/card-values.component';
import { DetailGroupComponent } from '../detail-group.component';
import { DetailHeadComponent } from '../detail-head.component';

@Component({
  imports: [CardValuesComponent, DetailGroupComponent, DetailHeadComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<app-detail-head name="Kiambu AA" />
    <app-detail-group heading="Recipe" icon="star" [tone]="tone()"
      ><p>18 g</p>
      <app-card-values [values]="values"
    /></app-detail-group>
    <div [style.width.px]="width()">
      <app-detail-group class="alone" single heading="Roast log" icon="star"
        ><app-card-values inline [values]="alone"
      /></app-detail-group>
    </div>
    <app-card-values class="on-card" [values]="values" />`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly tone = signal<'plain' | 'frozen'>('plain');
  protected readonly alone = [
    {
      key: 'after',
      label: 'Weight after roasting',
      shown: '95 g',
      figure: { number: '95', unit: 'g' },
    },
  ];
  protected readonly values = [
    { key: 'country', label: 'Country', shown: 'Kenya' },
    {
      key: 'dose',
      label: 'Dose',
      shown: '18 g',
      figure: { number: '18', unit: 'g' },
    },
  ];
}

@Component({
  imports: [DetailGroupComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<app-detail-group rows heading="Firmware" />
    <app-detail-group
      rows
      heading="Own · 3"
      said="Own, 3 profiles"
      [lined]="false"
      ><span bqTag>Brew</span></app-detail-group
    >
    <app-detail-group [headingLevel]="2" heading="Time windows" />`,
})
class WordedHostComponent {}

describe('DetailGroupComponent with the tokens of the app', () => {
  async function draw(width = 390): Promise<HTMLElement> {
    refreshTextScale(document);
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.width.set(width);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  it('is led by a heading larger and stronger than its values', async () => {
    const page = await draw();
    const heading = getComputedStyle(page.querySelector('h3'));
    const value = getComputedStyle(page.querySelector('p'));

    expect(parseFloat(heading.fontSize)).toBeGreaterThan(
      parseFloat(value.fontSize),
    );
    expect(heading.fontWeight).toBe('700');
  });

  it('sets its values stronger than their labels and larger than those of a card', async () => {
    const page = await draw();
    const look = (place: string, part: string) => {
      const style = getComputedStyle(page.querySelector(`${place} ${part}`));
      return `${style.fontSize}/${style.fontWeight}`;
    };
    const looks = (place: string) =>
      ['dt', '[data-key=country] dd', 'dd.figure', '.unit'].map((part) =>
        look(place, part),
      );

    expect(looks('app-detail-group')).toEqual([
      '13px/400',
      '16px/600',
      '19px/600',
      '13px/500',
    ]);
    expect(looks('.on-card')).toEqual([
      '13px/400',
      '16px/400',
      '17px/600',
      '14px/400',
    ]);
  });

  it('stands off the card above it, its words off its edge', async () => {
    const page = await draw();
    const style = (part: string) => getComputedStyle(page.querySelector(part));

    expect(style('.bq-section-card').marginTop).toBe('12px');
    expect(style('.bq-section-head').padding).toBe('18px 16px 0px');
    expect(style('.bq-section-body').padding).toBe('12px 16px 18px');
  });

  it('leads the heading with a sign of 22 in brass, not at large text', async () => {
    const sign = async () =>
      getComputedStyle(
        (await draw()).querySelector('.bq-section-head ion-icon'),
      );
    const { fontSize, color } = await sign();
    expect([fontSize, color]).toEqual(['22px', 'rgb(130, 86, 52)']);

    document.documentElement.style.fontSize = '200%';
    expect((await sign()).display).toBe('none');
  });

  it('has the sign of frozen beans in the colour of ice', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.tone.set('frozen');
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const color = (part: string) =>
      getComputedStyle(page.querySelector(part)).color;

    expect(color('.bq-section-head ion-icon')).not.toBe(
      color('.alone .bq-section-head ion-icon'),
    );
    expect(color('.bq-section-head')).toBe(color('.alone .bq-section-head'));
  });

  it('puts a single value beside the heading, and stands as any other group where it does not fit', async () => {
    const gaps = async (width: number) => {
      const page = (await draw(width)).querySelector('.alone');
      await new Promise((done) => requestAnimationFrame(done));
      const box = (part: string) =>
        page.querySelector(part).getBoundingClientRect();
      const [card, head, value] = ['section', 'h3 > span', 'dl'].map(box);
      return {
        above: Math.round(head.top - card.top),
        between: Math.round(value.top - head.bottom),
        below: Math.round(card.bottom - value.bottom),
      };
    };

    expect((await gaps(600)).between).toBeLessThan(0);
    expect(await gaps(260)).toEqual({ above: 18, between: 12, below: 18 });
  });

  it('gives its words less edge at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    const body = getComputedStyle(
      (await draw()).querySelector('.bq-section-body'),
    );

    expect(body.paddingInline).toBe('14px');
  });

  it('can go on from its heading without a line, with a word at its end and a name of its own', async () => {
    refreshTextScale(document);
    const fixture = TestBed.createComponent(WordedHostComponent);
    await fixture.whenStable();
    const [plain, worded] = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('h3'),
    ];

    expect(getComputedStyle(plain).borderBlockEndWidth).toBe('1px');
    expect(getComputedStyle(worded).borderBlockEndWidth).toBe('0px');
    const heard = [...worded.children]
      .filter((part) => part.getAttribute('aria-hidden') !== 'true')
      .map((part) => part.textContent.trim());
    expect(heard).toEqual(['Own, 3 profiles', 'Brew']);
  });

  it('is a heading of the second level right below the bar of a page, with the same look', async () => {
    refreshTextScale(document);
    const fixture = TestBed.createComponent(WordedHostComponent);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const second = page.querySelector('h2');

    expect(second.textContent.trim()).toBe('Time windows');
    const look = (heading: Element) => {
      const { fontSize, fontWeight, padding, margin } =
        getComputedStyle(heading);
      return [fontSize, fontWeight, padding, margin];
    };
    expect(look(second)).toEqual(look(page.querySelectorAll('h3')[1]));
  });
});
