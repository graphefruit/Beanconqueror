import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { ActiveChipsComponent } from '../active-chips.component';

describe('ActiveChipsComponent', () => {
  let fixture: ComponentFixture<ActiveChipsComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      LIST_LIMITS: 'Eingrenzungen',
      LIST_LIMIT_REMOVE: '{{name}}, Filter entfernen',
    });
    translate.use('de');
    fixture = TestBed.createComponent(ActiveChipsComponent);
    fixture.componentRef.setInput('chips', [{ key: 'show', label: 'Archiv' }]);
    fixture.componentRef.setInput('status', '4 von 11 Zubereitungen');
    await settle();
  });

  it('shows a chip for each limit, which removes it, and the count', () => {
    const group = element().querySelector('[role="group"]');
    expect(group.getAttribute('aria-label')).toBe('Eingrenzungen');
    const chip = group.querySelector('button');
    expect(chip.textContent.trim()).toBe('Archiv');
    expect(chip.getAttribute('aria-label')).toBe('Archiv, Filter entfernen');
    expect(element().querySelector('.status').textContent).toBe(
      '4 von 11 Zubereitungen',
    );

    const removed: string[] = [];
    fixture.componentInstance.removed.subscribe((key) => removed.push(key));
    chip.click();
    expect(removed).toEqual(['show']);
  });

  it('shows only the count while a search alone narrows the list', async () => {
    fixture.componentRef.setInput('chips', []);
    await settle();
    expect(element().querySelector('[role="group"]')).toBeNull();
    expect(element().querySelector('.status').textContent).toBe(
      '4 von 11 Zubereitungen',
    );
  });
});
