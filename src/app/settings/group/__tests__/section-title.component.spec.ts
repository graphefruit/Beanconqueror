import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  HEADING_OFFSET,
  SectionTitleComponent,
} from '../section-title.component';

@Component({
  imports: [SectionTitleComponent],
  template: `
    <app-section-title>Connection</app-section-title>
    <app-section-title [level]="3">Saved scales</app-section-title>
  `,
})
class Host {}

async function titles(offset?: number): Promise<string[][]> {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      ...(offset === undefined
        ? []
        : [{ provide: HEADING_OFFSET, useValue: offset }]),
    ],
  });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  return [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll(
      '.bq-section-title',
    ),
  ].map((each) => [each.tagName, each.textContent.trim()]);
}

describe('SectionTitleComponent', () => {
  it('is a heading of its level on a page of its own', async () => {
    expect(await titles()).toEqual([
      ['H2', 'Connection'],
      ['H3', 'Saved scales'],
    ]);
  });

  it('goes one level down below another title', async () => {
    expect(await titles(1)).toEqual([
      ['H3', 'Connection'],
      ['H4', 'Saved scales'],
    ]);
  });
});
