import { ChangeDetectorRef, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Bean } from '../../../classes/bean/bean';
import { UIFileHelper } from '../../../services/uiFileHelper';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../test-utils/fake-clock';
import { PhotoViewComponent } from '../photo-view.component';

/** The bean details bind the photos as they do. */
@Component({
  imports: [PhotoViewComponent],
  template: `<photo-view [(data)]="bean" />`,
})
class DetailsComponent {
  public bean = new Bean();
}

describe('PhotoViewComponent', () => {
  let fixture: ComponentFixture<DetailsComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve('') },
        },
      ],
    });
  });

  const slides = (): number =>
    (fixture.nativeElement as HTMLElement).querySelectorAll('swiper-slide')
      .length;

  function start(attachments: string[]): void {
    fixture = TestBed.createComponent(DetailsComponent);
    fixture.componentInstance.bean.attachments = attachments;
    fixture.detectChanges();
  }

  it('shows nothing without photos', () => {
    start([]);
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('swiper-container'),
    ).toBeNull();
  });

  it('shows one slide per photo', () => {
    start(['https://example.com/a.png', 'https://example.com/b.png']);
    expect(slides()).toBe(2);
  });

  it('follows the photos when the details refill the same bean', () => {
    start(['https://example.com/a.png']);
    const bean = fixture.componentInstance.bean;
    bean.initializeByObject({
      ...bean,
      attachments: ['https://example.com/a.png', 'https://example.com/b.png'],
    });
    // The details are checked again, as zone.js does after the edit.
    fixture.debugElement.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
    expect(slides()).toBe(2);
  });

  it('updates the slider after the start, for iOS', () => {
    jasmine.clock().install();
    try {
      start(['https://example.com/a.png']);
      const slider = (fixture.nativeElement as HTMLElement).querySelector(
        'swiper-container',
      ) as HTMLElement & { swiper?: { update(): void } };
      const update = jasmine.createSpy('update');
      slider.swiper = { update };
      jasmine.clock().tick(500);
      expect(update).toHaveBeenCalledTimes(1);
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('does not update a slider that is not shown', () => {
    jasmine.clock().install();
    try {
      start([]);
      expect(() => jasmine.clock().tick(500)).not.toThrow();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('leaves no timer behind once the details are closed', async () => {
    installFakeClock();
    start(['https://example.com/a.png']);
    fixture.destroy();
    await advance();
    expect(() => uninstallFakeClock()).not.toThrow();
  });
});
