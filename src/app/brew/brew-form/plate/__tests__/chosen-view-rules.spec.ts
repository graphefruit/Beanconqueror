import {
  espresso,
  mill,
  open,
} from '../../../../../stores/brews/__tests__/kitchen-to-brew-in';
import type { DraftChange } from '../../../../../stores/brews/brew-draft';
import { methodView, millView } from '../chosen-view-rules';
import { grindView } from '../grind-view-rules';

const { draft } = open({ by: 'method', method: 'espresso' }).entry;

function change(
  of: DraftChange['of'],
  field: 'mill' | 'method_of_preparation',
): DraftChange {
  return {
    of,
    fields: [{ field, became: 'changed', before: {}, after: {} }],
    entered: [],
    before: draft,
  };
}

describe('method and grinder on the plate', () => {
  it('have their name and their photo, or the drawing of their kind', () => {
    const method = espresso({
      name: 'Sanremo YOU',
      attachments: ['photos/you.jpg'],
    });

    expect(methodView(method)).toEqual(
      jasmine.objectContaining({
        name: 'Sanremo YOU',
        picture: jasmine.objectContaining({ photo: 'photos/you.jpg' }) as never,
        fresh: false,
      }),
    );
    expect(millView(mill('niche'), undefined).picture).toEqual({
      icon: 'beanconqueror-mill',
    });
  });

  it('name the burrs of a grinder that has several', () => {
    const niche = mill('niche', {
      burrs: [
        { name: 'Stock', config: { uuid: 'stock' } },
        { name: 'Mizen', config: { uuid: 'mizen' } },
      ],
    } as object);

    expect(millView(niche, 'mizen').detail).toBe('Mizen');
  });

  it('have no name once they were deleted, but still a picture', () => {
    expect(methodView(undefined).name).toBe('');
    expect(millView(undefined, undefined)).toEqual({
      name: '',
      picture: { icon: 'beanconqueror-mill' },
      fresh: false,
    });
  });

  it('are new where another choice has brought them along, not where they were chosen', () => {
    expect(
      millView(mill('niche'), '', change('bean_type', 'mill')).fresh,
    ).toBeTrue();
    expect(
      millView(mill('niche'), '', change('mill', 'mill')).fresh,
    ).toBeFalse();
    expect(
      methodView(espresso(), change('source', 'method_of_preparation')).fresh,
    ).toBeTrue();
  });
});

describe('the grind size on the plate', () => {
  it('has its grinder with the burrs, and where a step leads', () => {
    const size = { text: '14' } as never;
    const niche = {
      name: 'Niche Zero',
      detail: 'Mizen',
      picture: { icon: '' },
    };

    expect(grindView({ size, mill: niche, steps: { finer: '13.5' } })).toEqual({
      size,
      grinder: 'Niche Zero · Mizen',
      finer: '13.5',
      last: [],
      isOfOtherBean: false,
    });
    expect(grindView({ size, steps: { coarser: '15' } })).toEqual(
      jasmine.objectContaining({ grinder: '', coarser: '15' }),
    );
  });
});
