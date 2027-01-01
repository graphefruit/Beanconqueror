import { Component, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TypeGridComponent, TypeGridGroup } from '../type-grid.component';

@Component({
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: '',
})
class TokensComponent {}

describe('TypeGridComponent', () => {
  let fixture: ComponentFixture<TypeGridComponent>;
  let chosen: string[];

  const groups: TypeGridGroup[] = [
    {
      title: 'Pour-over',
      said: 'Pour-over, 2 types',
      tiles: [
        { value: 'V60', name: 'V60', icon: 'beanconqueror-preparation-v60' },
        {
          value: 'CHEMEX',
          name: 'Chemex',
          icon: 'beanconqueror-preparation-chemex',
        },
      ],
    },
    {
      title: 'Espresso',
      said: 'Espresso, 1 type',
      tiles: [
        {
          value: 'MOVE2',
          name: 'Profitec Move 2',
          sub: 'Machine · Bluetooth',
          icon: 'beanconqueror-preparation-portafilter',
          image: 'assets/custom-ion-icons/beanconqueror-preparation-move2.svg',
        },
      ],
    },
  ];

  const host = () => fixture.nativeElement as HTMLElement;
  const tiles = () => [...host().querySelectorAll<HTMLButtonElement>('button')];

  beforeEach(() => {
    chosen = [];
    fixture = TestBed.createComponent(TypeGridComponent);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentInstance.chosen.subscribe((value) => chosen.push(value));
    fixture.detectChanges();
  });

  afterEach(() => {
    host().remove();
    document.documentElement.style.fontSize = '';
  });

  it('shows each group under a heading as a named group of tiles', () => {
    const headings = [...host().querySelectorAll('h2')].map((h) =>
      h.textContent?.replace(/\s/g, ''),
    );
    const named = [...host().querySelectorAll('[role="group"]')].map((g) =>
      g.getAttribute('aria-label'),
    );

    expect(headings).toEqual(['Pour-over2', 'Espresso1']);
    expect(
      [...host().querySelectorAll('h2')].map((h) =>
        h.getAttribute('aria-label'),
      ),
    ).toEqual(['Pour-over, 2 types', 'Espresso, 1 type']);
    expect(named).toEqual(['Pour-over', 'Espresso']);
  });

  it('names a tile by its type and how a machine is reached, the picture hidden', () => {
    expect(tiles().map((tile) => tile.getAttribute('aria-label'))).toEqual([
      'V60',
      'Chemex',
      'Profitec Move 2, Machine, Bluetooth',
    ]);
    expect(host().querySelector('.picture')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('shows the drawing of a type, and loads the photo of a machine once it comes near', () => {
    const pictures = tiles().map((tile) => {
      const picture = tile.querySelector('.picture');
      return [
        // Angular sets the name as a property, not as an attribute.
        (picture.querySelector('ion-icon') as { name?: string } | null)?.name,
        picture.querySelector('img')?.getAttribute('src'),
      ];
    });

    expect(pictures).toEqual([
      ['beanconqueror-preparation-v60', undefined],
      ['beanconqueror-preparation-chemex', undefined],
      [
        'beanconqueror-preparation-portafilter',
        'assets/custom-ion-icons/beanconqueror-preparation-move2.svg',
      ],
    ]);
    const photo = tiles()[2].querySelector('img');
    expect(photo.alt).toBe('');
    expect(photo.loading).toBe('lazy');
  });

  it('shows glass without an edge, as large as it is here', () => {
    fixture.componentRef.setInput('groups', [
      {
        title: 'Pour-over',
        said: 'Pour-over, 1 type',
        tiles: [
          {
            value: 'TRICOLATE',
            name: 'Tricolate',
            icon: 'beanconqueror-preparation-tricolate',
          },
        ],
      },
    ]);
    fixture.detectChanges();

    expect(getComputedStyle(host().querySelector('.glass')).filter).toBe(
      'none',
    );
  });

  it('breaks a long name where it is told to, and says it whole', () => {
    fixture.componentRef.setInput('groups', [
      {
        ...groups[0],
        tiles: [{ ...groups[0].tiles[0], name: 'Hebel\u00admaschine' }],
      },
    ]);
    fixture.detectChanges();

    expect(tiles()[0].getAttribute('aria-label')).toBe('Hebelmaschine');
    expect(tiles()[0].querySelector('.name').textContent).toContain('\u00ad');
  });

  for (const [width, text, columns] of [
    [390, '', 3],
    [320, '', 2],
    [752, '', 6],
    [390, '200%', 1],
    [320, '200%', 1],
  ] as const) {
    it(`stands in ${columns} columns at ${width} with text of ${text || '100%'}`, () => {
      TestBed.createComponent(TokensComponent);
      document.documentElement.style.fontSize = text;
      // As the app sizes every box.
      host().style.boxSizing = 'border-box';
      host().style.width = `${width}px`;
      fixture.componentRef.setInput('groups', [
        {
          ...groups[0],
          tiles: [1, 2, 3, 4, 5, 6, 7].map((value) => ({
            ...groups[0].tiles[0],
            value: String(value),
          })),
        },
      ]);
      document.body.append(host());
      fixture.detectChanges();
      const box = (part: Element) => part.getBoundingClientRect();
      const top = box(tiles()[0]).top;

      expect(tiles().filter((tile) => box(tile).top === top).length).toBe(
        columns,
      );
      const picture = box(tiles()[0].querySelector('.picture'));
      const name = box(tiles()[0].querySelector('.name'));
      if (columns === 1) {
        // Its words get more of a small phone.
        expect(picture.width).toBe(width === 320 ? 86 : 114);
        // "Zubereitung" is 186 wide here.
        expect(name.width).toBeGreaterThan(186);
        expect(name.left).toBeGreaterThanOrEqual(picture.right);
      } else {
        expect(picture.height).toBe(columns === 6 ? 104 : 92);
        expect(name.top).toBeGreaterThan(picture.bottom);
        // "Moccamaster" is 91.4 wide.
        expect(name.width).toBeGreaterThan(91.5);
      }
    });
  }

  it('reports the tapped type', () => {
    tiles()[1].click();

    expect(chosen).toEqual(['CHEMEX']);
  });

  it('presses only the chosen type when one is chosen', () => {
    expect(tiles()[0].hasAttribute('aria-pressed')).toBeFalse();

    fixture.componentRef.setInput('selected', 'MOVE2');
    fixture.detectChanges();

    expect(tiles().map((tile) => tile.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
      'true',
    ]);
    expect(tiles()[2].querySelector('.tick')).not.toBeNull();
  });
});
