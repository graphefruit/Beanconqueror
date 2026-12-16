import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { IBaristamodeBrew } from '../../../../interfaces/brew/iBaristamodeBrew';
import {
  BaristamodeBrewStore,
  ingestShot,
} from '../../../../stores/baristamode/baristamode-brew.store';
import { DeepReadonly, freezeInDev } from '../../../../stores/core/read-only';
import { BaristamodeBrewsPage } from '../baristamode-brews.page';

type Shot = DeepReadonly<IBaristamodeBrew>;

function shot(uuid: string, unix: number): Shot {
  return freezeInDev(
    ingestShot(JSON.stringify({ config: { uuid, unix_timestamp: unix } })),
  );
}

describe('BaristamodeBrewsPage', () => {
  const entries = signal<readonly Shot[]>([]);

  beforeEach(() => {
    entries.set([]);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: BaristamodeBrewStore, useValue: { entries } },
      ],
    });
  });

  it('lists the shots newest first without sorting the stored ones, following the store', () => {
    const page = TestBed.runInInjectionContext(
      () => new BaristamodeBrewsPage(),
    );
    const stored = freezeInDev([
      shot('old', 1),
      shot('new', 3),
      shot('mid', 2),
    ]);
    entries.set(stored);

    expect(page.shots().map(page.shotKey)).toEqual(['new', 'mid', 'old']);
    expect(stored.map((entry) => entry.config.uuid)).toEqual([
      'old',
      'new',
      'mid',
    ]);

    entries.set([shot('latest', 4), ...stored]);
    expect(page.shots().map(page.shotKey)).toEqual([
      'latest',
      'new',
      'mid',
      'old',
    ]);
  });

  it('says when there are no shots', () => {
    const fixture = TestBed.createComponent(BaristamodeBrewsPage);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'PAGE_BREWS_NO_ENTRIES',
    );
  });
});
