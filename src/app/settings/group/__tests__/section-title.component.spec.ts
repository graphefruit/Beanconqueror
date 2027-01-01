import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  IonAccordion,
  IonAccordionGroup,
  IonItem,
  IonLabel,
} from '@ionic/angular';
import { defineCustomElement as defineAccordionGroup } from '@ionic/core/components/ion-accordion-group.js';
import { defineCustomElement as defineAccordion } from '@ionic/core/components/ion-accordion.js';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { until } from '../../../../test-utils/settings-section-harness';
import { SectionCardComponent } from '../section-card.component';
import {
  HEADING_OFFSET,
  SectionHeadingsDirective,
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

@Component({
  imports: [
    SectionHeadingsDirective,
    IonAccordionGroup,
    IonAccordion,
    IonItem,
    IonLabel,
  ],
  template: `
    <ion-accordion-group appSectionHeadings>
      <ion-accordion value="expert">
        <ion-item slot="header"><ion-label>Expert</ion-label></ion-item>
      </ion-accordion>
    </ion-accordion-group>
    <ion-accordion-group appSectionHeadings [level]="3">
      <ion-accordion value="brew">
        <ion-item slot="header"><ion-label>Brew</ion-label></ion-item>
      </ion-accordion>
    </ion-accordion-group>
  `,
})
class AccordionHostComponent {}

function configure(offset?: number): void {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      ...(offset === undefined
        ? []
        : [{ provide: HEADING_OFFSET, useValue: offset }]),
    ],
  });
}

async function titles(offset?: number): Promise<string[][]> {
  configure(offset);
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  return [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll(
      '.bq-section-title',
    ),
  ].map((each) => [each.tagName, each.textContent.trim()]);
}

/** Role and level of each accordion header, read where Ionic puts them. */
async function accordionHeadings(offset?: number): Promise<string[][]> {
  configure(offset);
  const fixture = TestBed.createComponent(AccordionHostComponent);
  await fixture.whenStable();
  const accordions = [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll('ion-accordion'),
  ];
  const headers = () =>
    accordions.map((each) => each.shadowRoot?.querySelector('#header'));
  await until(() => headers().every((header) => header?.hasAttribute('role')));
  return headers().map((header) => [
    header?.getAttribute('role'),
    header?.getAttribute('aria-level'),
  ]);
}

describe('SectionHeadingsDirective', () => {
  afterEach(() => {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  it('tells the folded rows that the text is large', async () => {
    configure();
    const fixture = TestBed.createComponent(AccordionHostComponent);
    await fixture.whenStable();
    const { classList } = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-accordion-group',
    );
    expect(classList).not.toContain('bq-large');

    document.documentElement.style.fontSize = '200%';
    refreshTextScale(document);
    await fixture.whenStable();
    expect(classList).toContain('bq-large');
  });
});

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

@Component({
  imports: [SectionCardComponent],
  template: `
    <app-section-card
      heading="Timer"
      icon="star-outline"
      headingId="timer-heading"
    >
      <div class="bq-rows"></div>
    </app-section-card>
    <app-section-card><div class="bq-rows"></div></app-section-card>
  `,
})
class CardHost {}

describe('SectionCardComponent', () => {
  async function cards(offset?: number): Promise<HTMLElement[]> {
    configure(offset);
    const fixture = TestBed.createComponent(CardHost);
    await fixture.whenStable();
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        '.bq-section-card',
      ),
    ];
  }

  it('heads its rows with a title that can take the focus, after a sign nobody hears', async () => {
    const [card] = await cards();
    const heading = card.querySelector<HTMLElement>('.bq-section-head');

    expect(heading.tagName).toBe('H2');
    expect(heading.textContent.trim()).toBe('Timer');
    expect(heading.id).toBe('timer-heading');
    expect(heading.tabIndex).toBe(-1);
    expect(
      heading.querySelector('ion-icon[aria-hidden="true"]'),
    ).not.toBeNull();
    expect(card.lastElementChild.className).toBe('bq-rows');
  });

  it('goes one level down below another title', async () => {
    const [card] = await cards(1);
    expect(card.querySelector('.bq-section-head').tagName).toBe('H3');
  });

  it('starts with its rows where it has no title', async () => {
    const [, card] = await cards();
    expect(card.querySelector('app-section-title')).toBeNull();
    expect(card.children.length).toBe(1);
  });
});

describe('SectionHeadingsDirective', () => {
  beforeAll(() => {
    defineAccordionGroup();
    defineAccordion();
  });

  it('makes accordion headers headings of their level on a page of its own', async () => {
    expect(await accordionHeadings()).toEqual([
      ['heading', '2'],
      ['heading', '3'],
    ]);
  });

  it('goes one level down below another title', async () => {
    expect(await accordionHeadings(1)).toEqual([
      ['heading', '3'],
      ['heading', '4'],
    ]);
  });
});
