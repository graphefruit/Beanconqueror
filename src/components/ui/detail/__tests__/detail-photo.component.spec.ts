import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { DetailPhotoComponent } from '../detail-photo.component';

describe('DetailPhotoComponent', () => {
  let fixture: ComponentFixture<DetailPhotoComponent>;
  let opened: jasmine.Spy;

  const element = () => fixture.nativeElement as HTMLElement;
  const button = () => element().querySelector('button');

  async function show(inputs: Record<string, unknown>): Promise<void> {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DetailPhotoComponent],
      providers: [provideTranslateService()],
    });
    fixture = TestBed.createComponent(DetailPhotoComponent);
    opened = jasmine.createSpy('opened');
    fixture.componentInstance.opened.subscribe(opened);
  });

  it('is the drawing without a photo, with nothing to tap', async () => {
    await show({ icon: 'beanconqueror-nodo-coffee' });

    expect(button()).toBeNull();
    expect(element().querySelector('app-thumb')?.ariaHidden).toBe('true');
  });

  it('is the first photo as a named button, with their number from two on', async () => {
    await show({ icon: 'x', photos: ['a.jpg'], label: 'Photo 1 of 1' });
    expect(button()?.ariaLabel).toBe('Photo 1 of 1');
    expect(element().querySelector('.count')).toBeNull();

    await show({ photos: ['a.jpg', 'b.jpg'] });
    expect(element().querySelector('.count')?.getAttribute('data-text')).toBe(
      '1 / 2',
    );
    button()?.click();
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('is a word where the head has no room for a picture', async () => {
    await show({ word: true, label: 'Photos of the grinder' });

    expect(element().querySelector('app-thumb')).toBeNull();
    expect(button()?.textContent.trim()).toBe('PHOTOS');
    button()?.click();
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('is large enough to tap also as a short word', async () => {
    element().style.setProperty('--bq-touch-target', '44px');
    await show({ word: true, label: 'Photos of the grinder' });
    button().textContent = 'x';

    const { width, height } = button().getBoundingClientRect();
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
  });
});
