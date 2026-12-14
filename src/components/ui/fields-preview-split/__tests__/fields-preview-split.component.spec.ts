import {
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import {
  FieldsPreviewSplitComponent,
  SplitView,
} from '../fields-preview-split.component';

@Component({
  imports: [FieldsPreviewSplitComponent],
  template: `<app-fields-preview-split
    listLabel="PREPARATION_FORM_FIELDS"
    [split]="split()"
    [(view)]="view"
  >
    <ng-template #list><p class="list">Liste</p></ng-template>
    <ng-template #preview let-beside
      ><p class="preview">{{ beside ? 'daneben' : 'allein' }}</p></ng-template
    >
  </app-fields-preview-split>`,
})
class HostComponent {
  public readonly split = signal(false);
  public readonly view = signal<SplitView>('list');
}

describe('FieldsPreviewSplitComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const element = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideZonelessChangeDetection(), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
  });

  it('shows the list or the preview below a named segment on a phone', async () => {
    expect(
      element().querySelector('ion-segment')?.getAttribute('aria-label'),
    ).toBe(de.VIEW);
    expect(
      [...element().querySelectorAll('ion-segment-button')].map((button) =>
        button.textContent?.trim(),
      ),
    ).toEqual([de.PREPARATION_FORM_FIELDS, de.PREPARATION_FIELDS_PREVIEW]);
    expect(element().querySelector('[appTabPanel] .list')).not.toBeNull();
    expect(element().querySelector('.preview')).toBeNull();

    fixture.componentInstance.view.set('preview');
    await fixture.whenStable();

    expect(element().querySelector('.list')).toBeNull();
    expect(element().querySelector('.preview')?.textContent).toBe('allein');
  });

  it('shows both side by side on a wide tablet, without the segment', async () => {
    fixture.componentInstance.split.set(true);
    await fixture.whenStable();

    expect(element().querySelector('ion-segment')).toBeNull();
    expect(element().querySelector('.side-by-side .list')).not.toBeNull();
    expect(element().querySelector('.side-by-side .preview')?.textContent).toBe(
      'daneben',
    );
  });
});
