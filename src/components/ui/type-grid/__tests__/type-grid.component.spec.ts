import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TypeGridComponent, TypeGridGroup } from '../type-grid.component';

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
    expect(host().querySelector('.bq-illu')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('shows the drawing of a type, the photo of a machine in its place', () => {
    const pictures = tiles().map((tile) => {
      const illu = tile.querySelector('.bq-illu');
      return [
        // Angular sets the name as a property, not as an attribute.
        (illu.querySelector('ion-icon') as { name?: string } | null)?.name,
        illu.querySelector('img')?.getAttribute('src'),
      ];
    });

    expect(pictures).toEqual([
      ['beanconqueror-preparation-v60', undefined],
      ['beanconqueror-preparation-chemex', undefined],
      [
        undefined,
        'assets/custom-ion-icons/beanconqueror-preparation-move2.svg',
      ],
    ]);
    expect(tiles()[2].querySelector('img').alt).toBe('');
  });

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
