import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ThumbnailService } from '../../../../services/thumbnail/thumbnail.service';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { ThumbComponent } from '../thumb.component';

@Component({
  imports: [ThumbComponent],
  template: `<app-thumb [icon]="icon()" [image]="image()" [photo]="photo()" />`,
})
class HostComponent {
  public readonly icon = signal('beanconqueror-mill-hand');
  public readonly image = signal<string | undefined>(undefined);
  public readonly photo = signal<string | undefined>(undefined);
}

describe('ThumbComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function thumb(): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector('app-thumb');
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve(undefined) },
        },
      ],
    });
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  it('is 40 without a size, hidden from screen readers', () => {
    const { width, height } = getComputedStyle(thumb());
    expect([width, height]).toEqual(['40px', '40px']);
    expect(thumb().getAttribute('aria-hidden')).toBe('true');
  });

  it('shows the drawing, and the photo over it when there is one', async () => {
    expect(thumb().querySelector('ion-icon').getAttribute('name')).toBe(
      'beanconqueror-mill-hand',
    );
    expect(thumb().querySelector('async-image')).toBeNull();

    fixture.componentInstance.photo.set('mill.jpg');
    await settle();

    const photo = thumb().querySelector('async-image');
    expect(photo).not.toBeNull();
    expect(getComputedStyle(photo).position).toBe('absolute');
    // The drawing stays below: it shows while the photo loads or fails.
    expect(thumb().querySelector('ion-icon')).not.toBeNull();
  });

  it('fills the tile with a picture of the app, over the drawing', async () => {
    expect(thumb().querySelector('img')).toBeNull();

    fixture.componentInstance.image.set(
      'assets/img/water-presets/empirical-water-spring.png',
    );
    await settle();

    const image = thumb().querySelector('img');
    expect(image.getAttribute('src')).toBe(
      'assets/img/water-presets/empirical-water-spring.png',
    );
    expect(image.alt).toBe('');
    expect(getComputedStyle(image).position).toBe('absolute');
    expect(thumb().querySelector('ion-icon')).not.toBeNull();
  });

  it('shows a picture of the app whole on the tile, and the drawing only until it has loaded', async () => {
    fixture.componentInstance.image.set(
      'assets/custom-ion-icons/beanconqueror-preparation-xenia.svg',
    );
    await settle();

    const image = thumb().querySelector('img');
    // A photo of a machine is cut out: the drawing would show through it.
    const drawing = thumb().querySelector('ion-icon');
    expect(getComputedStyle(drawing).visibility).toBe('visible');
    image.dispatchEvent(new Event('load'));
    await settle();
    expect(getComputedStyle(drawing).visibility).toBe('hidden');

    // Another picture shows the drawing again until it has loaded.
    fixture.componentInstance.image.set(
      'assets/custom-ion-icons/beanconqueror-preparation-move2.svg',
    );
    await settle();
    expect(getComputedStyle(drawing).visibility).toBe('visible');
  });

  it('shows a picture of the app in place of a photo whose file is gone, and loads none beside a photo', async () => {
    const pack = 'assets/img/water-presets/empirical-water-spring.png';
    fixture.componentInstance.image.set(pack);
    fixture.componentInstance.photo.set('mine.jpg');
    const thumbnails = spyOn(
      TestBed.inject(ThumbnailService),
      'getThumbnailSrc',
    ).and.resolveTo('data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=');
    await settle();
    expect(thumb().querySelectorAll('img').length).toBe(1);
    expect(thumb().querySelector('async-image img')).not.toBeNull();

    thumbnails.and.resolveTo(undefined);
    fixture.componentInstance.photo.set('gone.jpg');
    await settle();
    expect(thumb().querySelector('async-image img')).toBeNull();
    expect(thumb().querySelector('img.cover')?.getAttribute('src')).toBe(pack);
  });
});
