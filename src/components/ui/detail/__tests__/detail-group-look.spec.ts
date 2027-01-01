import { Component, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { DetailGroupComponent } from '../detail-group.component';
import { DetailHeadComponent } from '../detail-head.component';

@Component({
  imports: [DetailGroupComponent, DetailHeadComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<app-detail-head name="Kiambu AA" />
    <app-detail-group heading="Recipe" icon="star"
      ><p>18 g</p></app-detail-group
    >`,
})
class HostComponent {}

describe('DetailGroupComponent with the tokens of the app', () => {
  async function draw(): Promise<HTMLElement> {
    refreshTextScale(document);
    const fixture = TestBed.createComponent(HostComponent);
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

  it('gives its words less edge at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    const body = getComputedStyle(
      (await draw()).querySelector('.bq-section-body'),
    );

    expect(body.paddingInline).toBe('14px');
  });
});
