import { TestBed } from '@angular/core/testing';

import { UILog } from '../../../services/uiLog';
import { SanremoLibraryStore } from '../sanremo-library.store';

describe('SanremoLibraryStore', () => {
  it('loads the shipped profiles once and names the built-in ones by slot', async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: UILog, useValue: jasmine.createSpyObj('UILog', ['error']) },
      ],
    });
    const library = TestBed.inject(SanremoLibraryStore);
    expect(library.profiles()).toBeUndefined();
    expect(library.find('any')).toBeUndefined();

    // The data chunk loads in its own time: a busy CI runner takes longer
    // than any fixed wait.
    while (!library.profiles()) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(library.profiles().length).toBe(56);
    expect(library.builtinNames()[0]).toBe('Damian LRv3');
    expect(library.builtinNames().length).toBe(11);
    const [first] = library.profiles();
    expect(library.find(first.id)).toBe(first);
    expect(library.find('unknown')).toBeUndefined();
  });
});
