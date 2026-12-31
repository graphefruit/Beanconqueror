import { Component, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { DetailGroupComponent } from '../detail-group.component';

@Component({
  imports: [DetailGroupComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<app-detail-group heading="Recipe"><p>18 g</p></app-detail-group>`,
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
    expect(heading.marginBottom).toBe('12px');
  });

  it('stands off its edge and the card above it', async () => {
    const card = getComputedStyle(
      (await draw()).querySelector('app-detail-group'),
    );

    expect(card.marginTop).toBe('12px');
    expect(card.paddingBlock).toBe('18px');
  });

  it('gives its words more room at large text', async () => {
    document.documentElement.style.fontSize = '200%';
    const card = getComputedStyle(
      (await draw()).querySelector('app-detail-group'),
    );

    expect(card.paddingInline).toBe('14px');
  });
});
