import './load-first';

import { TestBed } from '@angular/core/testing';

import { UILog } from '../../../services/uiLog';
import {
  encodeYmr1,
  sanremoProfileLink,
} from '../../../stores/sanremo/profile-share';
import { SanremoLibraryStore } from '../../../stores/sanremo/sanremo-library.store';
import {
  ownEntry,
  RECIPE,
  SanremoTestBed,
  setUpSanremo,
} from '../../../test-utils/sanremo-testing';
import { SanremoProfileLinks } from '../sanremo-profile-links.service';
import { SrImportSheetComponent } from '../sr-import-sheet.component';
import { SR_APPLY } from '../sr-sheet';

describe('SanremoProfileLinks', () => {
  let bed: SanremoTestBed;
  let links: SanremoProfileLinks;
  const link = sanremoProfileLink(
    encodeYmr1({ ...RECIPE, profile: { ...RECIPE.profile, pmax: 100 } }),
  );

  beforeEach(() => {
    bed = setUpSanremo();
    bed.store.profiles.set([ownEntry('own')]);
    links = TestBed.inject(SanremoProfileLinks);
  });

  it('shows the preview with the free name and saves only with Save', async () => {
    bed.modals.results.push({ role: SR_APPLY });

    expect(await links.open(link)).toBe('new');

    const props = bed.modals.propsOf(SrImportSheetComponent);
    expect(props.savedName).toBe('Blooming 18 g (2)');
    expect(props.source).toBe('link');
    expect(bed.commands.addRecipe).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ name: 'Blooming 18 g' }),
      { ceilingLoweredFrom: 100 },
    );
    expect(bed.toast.showInfoToast).toHaveBeenCalledOnceWith(
      '“Blooming 18 g (2)” saved',
      false,
    );
  });

  it('saves nothing when closed, or for a damaged link', async () => {
    expect(await links.open(link)).toBeUndefined();
    bed.modals.results.push({ role: SR_APPLY });
    expect(await links.open(link.slice(0, -2) + 'zz')).toBeUndefined();
    expect(bed.modals.created[1].htmlAttributes).toEqual({
      'aria-label': 'Link damaged',
    });
    expect(bed.commands.addRecipe).not.toHaveBeenCalled();

    bed.commands.addRecipe.and.resolveTo(undefined);
    bed.modals.results.push({ role: SR_APPLY });
    expect(
      await links.preview(
        {
          ok: true,
          recipe: RECIPE,
          ceilingLoweredFrom: null,
          controllerReset: false,
          problems: [],
        },
        'file',
      ),
    ).toBeUndefined();
    expect(bed.toast.showInfoToast).not.toHaveBeenCalled();
  });
});

describe('SanremoLibraryStore', () => {
  it('loads the shipped profiles once and names the built-in ones by slot', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: UILog, useValue: jasmine.createSpyObj('UILog', ['error']) },
      ],
    });
    const library = TestBed.inject(SanremoLibraryStore);
    expect(library.profiles()).toBeUndefined();

    // The data chunk loads in its own time: a busy CI runner takes longer
    // than any fixed wait.
    while (!library.profiles()) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(library.profiles().length).toBe(56);
    expect(library.builtinNames()[0]).toBe('Damian LRv3');
    expect(library.builtinNames().length).toBe(11);
  });
});
