import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import { Settings } from '../../../classes/settings/settings';
import { Announcer } from '../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { BeanUsageStore } from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FieldsBeanCardPage } from '../fields-bean-card.page';

describe('FieldsBeanCardPage', () => {
  const route = { snapshot: { data: {} as Record<string, unknown> } };
  let split: ReturnType<typeof signal<boolean>>;
  let change: jasmine.Spy;

  beforeEach(() => {
    split = signal(false);
    route.snapshot.data = {};
    change = jasmine.createSpy('change').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: SettingsCommands, useValue: { change } },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        { provide: UIToast, useValue: {} },
        { provide: Announcer, useValue: { announce: () => undefined } },
        { provide: ModalController, useValue: {} },
        { provide: ActivatedRoute, useValue: route },
        { provide: BeanStore, useValue: { entries: signal([]) } },
        { provide: BeanUsageStore, useValue: { usage: signal(new Map()) } },
        {
          provide: TabletLayoutService,
          useValue: { split, tablet: split },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(): Promise<{
    fixture: ComponentFixture<FieldsBeanCardPage>;
    element: HTMLElement;
  }> {
    const fixture = TestBed.createComponent(FieldsBeanCardPage);
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('shows the views and, after "Preview", the card on a phone', async () => {
    const { fixture, element } = await render();

    expect(
      element
        .querySelector('[role="heading"][aria-level="1"]')
        ?.textContent?.trim(),
    ).toBe(de.BEAN_CARD_LEVELS_TITLE);
    expect(element.querySelector('app-bean-card-levels')).not.toBeNull();
    expect(element.querySelector('app-bean-card-preview')).toBeNull();

    const segment = element.querySelector('ion-segment');
    segment.value = 'preview';
    segment.dispatchEvent(
      new CustomEvent('ionChange', { detail: { value: 'preview' } }),
    );
    await fixture.whenStable();

    expect(element.querySelector('app-bean-card-levels')).toBeNull();
    expect(element.querySelector('app-bean-card-preview')).not.toBeNull();
    // Showing the views stores nothing.
    expect(change).not.toHaveBeenCalled();
  });

  it('shows the views and the card side by side on a wide tablet', async () => {
    split.set(true);
    const { element } = await render();

    expect(element.querySelector('ion-segment')).toBeNull();
    expect(
      element.querySelector('.side-by-side app-bean-card-levels'),
    ).not.toBeNull();
    // One named region for the preview, none around it.
    const preview = element.querySelector(
      '.side-by-side app-bean-card-preview',
    );
    expect(
      preview?.querySelector('section')?.getAttribute('aria-labelledby'),
    ).toBe('bean-card-preview-title');
    expect(preview?.closest('section')).toBeNull();
    expect(
      element.querySelectorAll('section[aria-labelledby], section[aria-label]')
        .length,
    ).toBe(5);
  });

  it('goes back to the list of the beans when opened from it', async () => {
    route.snapshot.data = { back: '/home/beans' };
    const { element } = await render();

    expect(element.querySelector('ion-back-button')?.defaultHref).toBe(
      '/home/beans',
    );
  });
});
