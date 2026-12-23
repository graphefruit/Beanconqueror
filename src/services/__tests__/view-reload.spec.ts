import { DOCUMENT, Injector } from '@angular/core';

import { ViewReload } from '../view-reload';

describe('ViewReload', () => {
  function create(loads: { type?: string }[], reload = () => undefined) {
    return Injector.create({
      providers: [
        { provide: ViewReload },
        {
          provide: DOCUMENT,
          useValue: {
            defaultView: {
              performance: { getEntriesByType: () => loads },
              location: { reload },
            },
          },
        },
      ],
    }).get(ViewReload);
  }

  it('knows the first load of the page from a later one', () => {
    expect(create([{ type: 'navigate' }]).isFirstLoad()).toBeTrue();
    expect(create([{ type: 'reload' }]).isFirstLoad()).toBeFalse();
  });

  it('takes a page for loaded again when the web view does not tell', () => {
    expect(create([]).isFirstLoad()).toBeFalse();
    expect(create([{}]).isFirstLoad()).toBeFalse();
  });

  it('loads the page again and lets nobody go on meanwhile', async () => {
    const reload = jasmine.createSpy('reload');

    const goesOn = await Promise.race([
      create([], reload)
        .reload()
        .then(() => true),
      Promise.resolve(false),
    ]);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(goesOn).toBeFalse();
  });
});
