import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { Announcer } from '../announcer.service';
import {
  listStatusAnnouncer,
  listStatusSaid,
  ListStatusView,
  STATUS_PAUSE_MS,
} from '../list-status';

const text = (key: string, params: Record<string, string>) =>
  `${key} ${params.name} · ${params.count}`;

describe('listStatusSaid', () => {
  const narrowed: ListStatusView = {
    narrowed: true,
    status: '4 of 12 beans',
    count: '4 beans',
  };
  const all: ListStatusView = {
    narrowed: false,
    status: '12 of 12 beans',
    count: '12 beans',
  };

  it('says the status only while the list is narrowed', () => {
    expect(listStatusSaid(narrowed, undefined, text)).toBe('4 of 12 beans');
    expect(listStatusSaid(all, undefined, text)).toBe('');
  });

  it('names the removed filter with the count that shows now', () => {
    expect(listStatusSaid(all, 'Archive', text)).toBe(
      'LIST_FILTER_REMOVED Archive · 12 beans',
    );
  });

  it('keeps "n of m" while another filter still narrows the list', () => {
    expect(listStatusSaid(narrowed, 'Archive', text)).toBe(
      'LIST_FILTER_REMOVED Archive · 4 of 12 beans',
    );
  });
});

describe('listStatusAnnouncer', () => {
  let announce: jasmine.Spy;
  let view: WritableSignal<ListStatusView>;

  beforeEach(() => {
    jasmine.clock().install();
    announce = jasmine.createSpy('announce').and.returnValue(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: Announcer, useValue: { announce } },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string, params: Record<string, string>) =>
              text(key, params),
          },
        },
      ],
    });
    view = signal<ListStatusView>({
      narrowed: true,
      status: '4 of 12 beans',
      count: '4 beans',
    });
  });

  afterEach(() => jasmine.clock().uninstall());

  function start() {
    const said = TestBed.runInInjectionContext(() =>
      listStatusAnnouncer('bean-list-status', view),
    );
    TestBed.tick();
    return { said };
  }

  it('says the status once it stops changing', () => {
    start();
    view.set({ narrowed: true, status: '3 of 12 beans', count: '3 beans' });
    TestBed.tick();
    jasmine.clock().tick(STATUS_PAUSE_MS - 1);
    view.set({ narrowed: true, status: '2 of 12 beans', count: '2 beans' });
    TestBed.tick();
    jasmine.clock().tick(STATUS_PAUSE_MS);

    expect(announce).toHaveBeenCalledOnceWith(
      '2 of 12 beans',
      'polite',
      'bean-list-status',
    );
  });

  it('names the removed filter once, also when the last one goes', () => {
    const { said } = start();
    jasmine.clock().tick(STATUS_PAUSE_MS);
    announce.calls.reset();

    view.set({ narrowed: false, status: '12 of 12 beans', count: '12 beans' });
    said.removed('Archive');
    TestBed.tick();
    jasmine.clock().tick(STATUS_PAUSE_MS);

    expect(announce).toHaveBeenCalledOnceWith(
      'LIST_FILTER_REMOVED Archive · 12 beans',
      'polite',
      'bean-list-status',
    );
    view.set({ narrowed: true, status: '1 of 12 beans', count: '1 bean' });
    TestBed.tick();
    jasmine.clock().tick(STATUS_PAUSE_MS);
    expect(announce.calls.mostRecent().args[0]).toBe('1 of 12 beans');
  });

  it('names the removed filter when the count stays the same', () => {
    const { said } = start();
    jasmine.clock().tick(STATUS_PAUSE_MS);
    announce.calls.reset();

    said.removed('Favourites');
    jasmine.clock().tick(STATUS_PAUSE_MS);

    expect(announce).toHaveBeenCalledOnceWith(
      'LIST_FILTER_REMOVED Favourites · 4 of 12 beans',
      'polite',
      'bean-list-status',
    );
  });
});
