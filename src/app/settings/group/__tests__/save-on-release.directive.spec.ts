import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SaveOnReleaseDirective } from '../save-on-release.directive';

@Component({
  imports: [SaveOnReleaseDirective],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <ion-range
      #range="bqRange"
      [appSaveOnRelease]="stored()"
      (released)="save($event)"
    >
      <span slot="end">{{ range.shown() }}</span>
    </ion-range>
  `,
})
class SliderComponent {
  public readonly stored = signal(400);
  public readonly save = jasmine.createSpy('save');
}

describe('SaveOnReleaseDirective', () => {
  function slide(element: HTMLElement, type: string, value: number): void {
    element.dispatchEvent(new CustomEvent(type, { detail: { value } }));
  }

  it('saves once per release and shows the value while it is dragged', async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(SliderComponent);
    await fixture.whenStable();
    const range = (fixture.nativeElement as HTMLElement).querySelector<
      HTMLElement & { value: number }
    >('ion-range');
    const shown = () => range.querySelector('span').textContent;
    expect(range.value).toBe(400);

    for (const value of [410, 420, 430]) {
      slide(range, 'ionInput', value);
    }
    await fixture.whenStable();
    expect(shown()).toBe('430');
    expect(fixture.componentInstance.save).not.toHaveBeenCalled();

    slide(range, 'ionChange', 430);
    expect(fixture.componentInstance.save).toHaveBeenCalledOnceWith(430);

    // A value stored elsewhere shows again.
    fixture.componentInstance.stored.set(500);
    await fixture.whenStable();
    expect(shown()).toBe('500');
    expect(range.value).toBe(500);
  });
});
