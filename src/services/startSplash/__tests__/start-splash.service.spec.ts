import { ApplicationRef, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';

import { Subject } from 'rxjs';

import { UILog } from '../../uiLog';
import {
  LONGEST_SPLASH_MS,
  SPLASH_SCREEN,
  StartSplashService,
} from '../start-splash.service';

describe('StartSplashService', () => {
  let events: Subject<unknown>;
  let hide: jasmine.Spy;
  let info: jasmine.Spy;

  function startSplash(): StartSplashService {
    const splash = TestBed.inject(StartSplashService);
    splash.start();
    return splash;
  }

  /** Lets the pending promises of the service settle. */
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
  }

  beforeEach(() => {
    events = new Subject();
    info = jasmine.createSpy('info');
    hide = jasmine.createSpy('hide').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: Router, useValue: { events } },
        { provide: UILog, useValue: { info } },
        { provide: SPLASH_SCREEN, useValue: { hide } },
      ],
    });
  });

  afterEach(() => TestBed.resetTestingModule());

  it('keeps the splash screen while the start reads the data', async () => {
    startSplash();
    events.next(new NavigationStart(1, '/home/dashboard'));
    TestBed.inject(ApplicationRef).tick();
    await settle();

    expect(hide).not.toHaveBeenCalled();
  });

  it('hides the splash screen after the render that shows the first page', async () => {
    const splash = startSplash();
    events.next(new NavigationEnd(1, '/', '/home/dashboard'));
    expect(hide).not.toHaveBeenCalled();

    TestBed.inject(ApplicationRef).tick();
    await splash.shown;

    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('hides the splash screen when a dialog of the start opens', async () => {
    const splash = startSplash();
    document.body.dispatchEvent(
      new CustomEvent('willPresent', { bubbles: true }),
    );
    await splash.shown;

    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('hides the splash screen only once', async () => {
    const splash = startSplash();
    document.body.dispatchEvent(
      new CustomEvent('willPresent', { bubbles: true }),
    );
    await splash.shown;
    document.body.dispatchEvent(
      new CustomEvent('willPresent', { bubbles: true }),
    );
    events.next(new NavigationEnd(1, '/', '/home/dashboard'));
    TestBed.inject(ApplicationRef).tick();
    await settle();

    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('hides the splash screen after the longest wait when the start hangs', () => {
    jasmine.clock().install();
    try {
      startSplash();
      jasmine.clock().tick(LONGEST_SPLASH_MS - 1);
      expect(hide).not.toHaveBeenCalled();
      jasmine.clock().tick(1);
      expect(hide).toHaveBeenCalledTimes(1);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('counts the splash screen as gone when hiding it fails', async () => {
    hide.and.rejectWith(new Error('not implemented'));
    const splash = startSplash();
    document.body.dispatchEvent(
      new CustomEvent('willPresent', { bubbles: true }),
    );
    await splash.shown;

    expect(info).toHaveBeenCalledWith(
      'Splash screen could not be hidden',
      jasmine.any(Error),
    );
  });

  it('stops waiting for the first page and the longest wait once hidden', async () => {
    const clearTimeout = spyOn(window, 'clearTimeout').and.callThrough();
    const splash = startSplash();
    expect(events.observed).toBeTrue();

    document.body.dispatchEvent(
      new CustomEvent('willPresent', { bubbles: true }),
    );
    await splash.shown;

    expect(events.observed).toBeFalse();
    expect(clearTimeout).toHaveBeenCalled();
  });
});
