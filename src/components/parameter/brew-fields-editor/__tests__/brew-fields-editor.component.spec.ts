import {
  Component,
  provideZonelessChangeDetection,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { BrewFieldListComponent } from '../../brew-field-list/brew-field-list.component';
import { BrewFieldPreviewComponent } from '../../brew-field-preview/brew-field-preview.component';
import { CustomParameters } from '../../custom-parameter-editor';
import { BrewFieldsEditorComponent } from '../brew-fields-editor.component';

@Component({
  imports: [BrewFieldsEditorComponent],
  template: `<app-brew-fields-editor [data]="data()" [follows]="follows()">
    <p class="added">added</p>
  </app-brew-fields-editor>`,
})
class HostComponent {
  public readonly data = signal<CustomParameters>(new Preparation());
  public readonly follows = signal<string | undefined>(undefined);
}

describe('BrewFieldsEditorComponent', () => {
  let split: WritableSignal<boolean>;

  beforeEach(() => {
    split = signal(false);
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: {} },
        { provide: PreparationCommands, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: TabletLayoutService,
          useValue: { split, tablet: signal(false) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  async function render(): Promise<ComponentFixture<HostComponent>> {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    return fixture;
  }

  const shown = (fixture: ComponentFixture<unknown>, type: unknown) =>
    fixture.debugElement.query(By.directive(type as never));

  it('shows "Fields · Preview" on a phone with the list and what the host adds below it', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    expect(
      [...element.querySelectorAll('ion-segment-button')].map((tab) =>
        tab.textContent?.trim(),
      ),
    ).toEqual([de.PREPARATION_FORM_FIELDS, de.PREPARATION_FIELDS_PREVIEW]);
    expect(shown(fixture, BrewFieldListComponent)).not.toBeNull();
    expect(shown(fixture, BrewFieldPreviewComponent)).toBeNull();
    expect(element.querySelector('[appTabPanel] .added')).not.toBeNull();
    expect(element.querySelector('.follows')).toBeNull();
  });

  it('says that a method follows the template, above everything', async () => {
    const fixture = await render();
    fixture.componentInstance.follows.set('AeroPress');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.follows')?.textContent?.trim()).toBe(
      'Wie Vorlage. Eine Änderung legt eigene Felder für AeroPress an.',
    );
    expect(
      element
        .querySelector('.follows')
        ?.compareDocumentPosition(element.querySelector('ion-segment')),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows list and preview side by side on a wide tablet, for the template too', async () => {
    split.set(true);
    const fixture = await render();
    fixture.componentInstance.data.set(new Settings());
    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('ion-segment'),
    ).toBeNull();
    expect(shown(fixture, BrewFieldListComponent)).not.toBeNull();
    expect(shown(fixture, BrewFieldPreviewComponent)).not.toBeNull();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '.side-by-side .added',
      ),
    ).not.toBeNull();
  });
});
