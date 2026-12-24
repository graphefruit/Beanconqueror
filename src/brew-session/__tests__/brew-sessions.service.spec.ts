import { TestBed } from '@angular/core/testing';

import { BREW_FORM } from '../brew-modes';
import type {
  BrewPlan,
  BrewSession,
  BrewSessionOptions,
} from '../brew-session';
import { BrewSessions } from '../brew-sessions.service';

describe('BrewSessions', () => {
  it('can be replaced where a screen is shown without a brew behind it', () => {
    const opened: BrewSessionOptions[] = [];
    const standIn = {} as BrewSession;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BrewSessions,
          useValue: {
            open: (options: BrewSessionOptions) => {
              opened.push(options);
              return standIn;
            },
          },
        },
      ],
    });
    const options = { mode: BREW_FORM, plan: () => ({}) as BrewPlan };

    expect(TestBed.inject(BrewSessions).open(options)).toBe(standIn);
    expect(opened).toEqual([options]);
  });
});
