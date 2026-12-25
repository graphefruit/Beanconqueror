import { TestBed } from '@angular/core/testing';

import { UIHelper } from '../../../../services/uiHelper';
import { NEW } from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { ProfileLink } from '../profile-link';
import { HeldBrew } from './held-brew';

describe('the page that a brew profile names', () => {
  it('opens in the browser of the phone, as it is shown now', () => {
    const opened: string[] = [];
    TestBed.configureTestingModule({
      providers: [
        ProfileLink,
        {
          provide: UIHelper,
          useValue: { openExternalWebpage: (url: string) => opened.push(url) },
        },
      ],
    });
    const brew = new HeldBrew(NEW);
    brew.editor.type('pressure_profile', 'https://example.org/9-bar');
    TestBed.inject(ProfileLink).open();

    // What the machine has told covers what was typed.
    brew.brews({ profile: 'https://example.org/lever' });
    TestBed.inject(ProfileLink).open();

    expect(opened).toEqual([
      'https://example.org/9-bar',
      'https://example.org/lever',
    ]);
  });
});
