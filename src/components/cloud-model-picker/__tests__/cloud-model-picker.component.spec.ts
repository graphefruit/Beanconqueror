import { TestBed } from '@angular/core/testing';

import { ModalController, provideIonicAngular } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { CloudModelPickerComponent } from '../cloud-model-picker.component';

describe('CloudModelPickerComponent', () => {
  let dismiss: jasmine.Spy;
  let fetchModels: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    fetchModels = spyOn(window, 'fetch');
    TestBed.configureTestingModule({
      imports: [CloudModelPickerComponent],
      providers: [
        provideTranslateService(),
        provideIonicAngular(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(CloudModelPickerComponent);
    fixture.componentRef.setInput('provider', AI_PROVIDER_ENUM.OPENAI);
    fixture.componentRef.setInput('apiKey', 'key');
    await fixture.whenStable();
    return fixture;
  }

  const modelNames = (_element: HTMLElement) =>
    [..._element.querySelectorAll('ion-item .field-label')].map(
      (_label) => _label.textContent,
    );

  it('lists the models once they are loaded', async () => {
    fetchModels.and.resolveTo(
      new Response(
        JSON.stringify({ data: [{ id: 'gpt-5' }, { id: 'gpt-4o-mini' }] }),
      ),
    );
    const element = (await render()).nativeElement as HTMLElement;

    expect(fetchModels).toHaveBeenCalledTimes(1);
    expect(modelNames(element).length).toBe(2);
    expect(element.textContent).not.toContain('CLOUD_AI_MODELS_LOADING');
  });

  it('says so while the models load, and when there are none', async () => {
    let answer: (_response: Response) => void = () => undefined;
    fetchModels.and.returnValue(new Promise((resolve) => (answer = resolve)));
    const fixture = TestBed.createComponent(CloudModelPickerComponent);
    fixture.componentRef.setInput('provider', AI_PROVIDER_ENUM.OPENAI);
    fixture.componentRef.setInput('apiKey', 'key');
    await new Promise((resolve) => setTimeout(resolve));
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('CLOUD_AI_MODELS_LOADING');

    answer(new Response(JSON.stringify({ data: [] })));
    await fixture.whenStable();
    expect(element.textContent).toContain('CLOUD_AI_MODELS_NONE');
  });

  it('shows the models whose name or id holds the search', async () => {
    fetchModels.and.resolveTo(
      new Response(
        JSON.stringify({ data: [{ id: 'gpt-5' }, { id: 'gpt-4o-mini' }] }),
      ),
    );
    const fixture = await render();
    const all = modelNames(fixture.nativeElement as HTMLElement);

    // As the searchbar reports what is typed.
    const searchbar = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-searchbar',
    );
    searchbar.value = 'MINI';
    searchbar.dispatchEvent(new CustomEvent('ionInput'));
    await fixture.whenStable();

    expect(modelNames(fixture.nativeElement as HTMLElement)).toEqual(
      all.filter((_name) => _name.toLowerCase().includes('mini')),
    );
  });

  it('answers with the chosen model, or none when closed', async () => {
    fetchModels.and.resolveTo(
      new Response(JSON.stringify({ data: [{ id: 'gpt-5' }] })),
    );
    const fixture = await render();

    (
      (fixture.nativeElement as HTMLElement).querySelector(
        'ion-item',
      ) as HTMLElement
    ).click();
    fixture.componentInstance.dismiss();

    expect(dismiss.calls.allArgs()).toEqual([
      [{ modelId: 'gpt-5' }, 'confirm', CloudModelPickerComponent.COMPONENT_ID],
      [null, 'cancel', CloudModelPickerComponent.COMPONENT_ID],
    ]);
  });
});
