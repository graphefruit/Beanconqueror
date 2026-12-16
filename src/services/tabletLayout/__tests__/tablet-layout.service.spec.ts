import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  splitLayout,
  TABLET_CLASS,
  TabletLayoutService,
} from '../tablet-layout.service';

describe('TabletLayoutService', () => {
  let root: HTMLElement;
  let screen: { width: number; height: number };
  let view: {
    innerWidth: number;
    screen: { width: number; height: number };
    addEventListener: (type: string, listener: () => void) => void;
  };
  let resize: () => void;

  function start(width: number, height: number) {
    screen = { width, height };
    root = document.implementation.createHTMLDocument('').documentElement;
    view = {
      innerWidth: width,
      screen,
      addEventListener: (type: string, listener: () => void) => {
        if (type === 'resize') {
          resize = listener;
        }
      },
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DOCUMENT,
          useValue: { documentElement: root, defaultView: view },
        },
      ],
    });
    const service = TestBed.inject(TabletLayoutService);
    service.start();
    return service;
  }

  it('marks a tablet in portrait and landscape', () => {
    const service = start(768, 1024);
    expect(root.classList).toContain(TABLET_CLASS);
    expect(service.tablet()).toBeTrue();
    screen.width = 1024;
    screen.height = 768;
    resize();
    expect(root.classList).toContain(TABLET_CLASS);
  });

  it('leaves a phone in landscape unmarked although it is wider than 768px', () => {
    const service = start(915, 412);
    expect(root.classList).not.toContain(TABLET_CLASS);
    expect(service.tablet()).toBeFalse();
  });

  it('follows a foldable that is folded and unfolded', () => {
    start(673, 841);
    expect(root.classList).toContain(TABLET_CLASS);
    screen.width = 344;
    screen.height = 882;
    resize();
    expect(root.classList).not.toContain(TABLET_CLASS);
  });

  it('splits a tablet in landscape, follows rotation and the window width', () => {
    const service = start(1024, 768);
    expect(service.split()).toBeTrue();
    screen.width = 768;
    screen.height = 1024;
    view.innerWidth = 768;
    resize();
    expect(service.split()).toBeFalse();
    screen.width = 1366;
    screen.height = 1024;
    view.innerWidth = 694;
    resize();
    expect(service.split()).toBeFalse();
  });

  it('never splits a phone in landscape', () => {
    expect(start(932, 430).split()).toBeFalse();
  });
});

describe('splitLayout', () => {
  it('needs a shortest side of 600 and a width of 900', () => {
    expect(splitLayout(1024, 768)).toBeTrue();
    expect(splitLayout(900, 600)).toBeTrue();
    expect(splitLayout(899, 768)).toBeFalse();
    expect(splitLayout(1024, 599)).toBeFalse();
    expect(splitLayout(768, 1024)).toBeFalse();
  });

  it('keeps an iPhone Pro Max in landscape a phone', () => {
    expect(splitLayout(932, 430)).toBeFalse();
  });
});
