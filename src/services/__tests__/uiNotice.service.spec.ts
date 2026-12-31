import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../uiAlert';
import { UINotice } from '../uiNotice.service';
import { UIToast } from '../uiToast';

describe('UINotice', () => {
  it('shows a toast for what goes by itself and a dialog for what has to be read', () => {
    const shown: string[] = [];
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIAlert,
          useValue: { showMessage: (key: string) => shown.push(`! ${key}`) },
        },
        {
          provide: UIToast,
          useValue: { showInfoToast: (key: string) => shown.push(key) },
        },
      ],
    });
    const notice = TestBed.inject(UINotice);
    notice.show('CONNECTED', 'toast');
    notice.show('STILL_BREWS', 'dialog');
    expect(shown).toEqual(['CONNECTED', '! STILL_BREWS']);
  });
});
