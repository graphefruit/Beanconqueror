import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../uiAlert';
import { UILog } from '../../uiLog';
import { ScreenLoader } from '../screen-loader.service';

describe('ScreenLoader', () => {
  let showMessageWithDetails: jasmine.Spy;
  let error: jasmine.Spy;
  let loader: ScreenLoader;

  beforeEach(() => {
    showMessageWithDetails = jasmine
      .createSpy('showMessageWithDetails')
      .and.resolveTo();
    error = jasmine.createSpy('error');
    TestBed.configureTestingModule({
      providers: [
        { provide: UIAlert, useValue: { showMessageWithDetails } },
        { provide: UILog, useValue: { error } },
      ],
    });
    loader = TestBed.inject(ScreenLoader);
  });

  it('resolves the loaded module', async () => {
    const module = { Screen: class {} };

    await expectAsync(
      loader.load(() => Promise.resolve(module)),
    ).toBeResolvedTo(module);
    expect(showMessageWithDetails).not.toHaveBeenCalled();
  });

  it('tells the user and resolves nothing when the code cannot be loaded', async () => {
    const failure = new TypeError(
      'Failed to fetch dynamically imported module',
    );

    await expectAsync(
      loader.load(() => Promise.reject(failure)),
    ).toBeResolvedTo(undefined);
    expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
      'ERROR_OCCURED',
      failure,
    );
    expect(error).toHaveBeenCalledOnceWith(
      'Screen could not be loaded',
      failure,
    );
  });
});
