import './load-first';

import { TestBed } from '@angular/core/testing';

import {
  encodeYmr1,
  sanremoProfileLink,
} from '../../../stores/sanremo/profile-share';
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
