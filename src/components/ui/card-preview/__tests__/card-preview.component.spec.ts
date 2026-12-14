import {
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { CardLevel } from '../../../../interfaces/parameter/iCardLevel';
import { CardPreviewComponent } from '../card-preview.component';

@Component({
  imports: [CardPreviewComponent],
  template: `<app-card-preview
    headId="preview-title"
    [sample]="sample()"
    [(level)]="level"
    ><p class="the-card">Karte</p></app-card-preview
  >`,
})
class HostComponent {
  public readonly sample = signal('');
  public readonly level = signal<CardLevel>('standard');
}

describe('CardPreviewComponent', () => {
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

  it('is a section named by its title, with the view as a named group of chips and the card', async () => {
    expect(
      element().querySelector('section')?.getAttribute('aria-labelledby'),
    ).toBe('preview-title');
    expect(element().querySelector('#preview-title')?.textContent?.trim()).toBe(
      de.CARD_PREVIEW_TITLE,
    );
    expect(
      element().querySelector('[role=radiogroup]')?.getAttribute('aria-label'),
    ).toBe(de.CARD_PREVIEW_LEVEL);
    const chips = [
      ...element().querySelectorAll<HTMLButtonElement>('[role=radio]'),
    ];
    expect(chips.map((chip) => chip.textContent?.trim())).toEqual([
      de.CARD_LEVEL_COMPACT,
      de.CARD_LEVEL_STANDARD,
      de.CARD_LEVEL_DETAILED,
    ]);
    expect(element().querySelector('.card .the-card')).not.toBeNull();
    expect(element().querySelector('.sample')).toBeNull();

    chips[0].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.level()).toBe('compact');
  });

  it('says that it shows examples and draws the card with a dashed edge', async () => {
    fixture.componentInstance.sample.set('Noch keine Brühung');
    await fixture.whenStable();

    expect(element().querySelector('.sample')?.textContent?.trim()).toBe(
      'Noch keine Brühung',
    );
    expect(element().querySelector('.card')?.classList).toContain(
      'sample-card',
    );
  });
});
