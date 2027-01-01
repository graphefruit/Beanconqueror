import { TestBed } from '@angular/core/testing';

import { provideIonicAngular } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { AI_PROVIDER_ENUM } from '../../../enums/settings/aiProvider';
import { CHOSEN_ROLE } from '../../ui/choice-sheet/choice-sheet.component';
import { CloudModelPickerComponent } from '../cloud-model-picker.component';

describe('CloudModelPickerComponent', () => {
  let fetchModels: jasmine.Spy;
  let modal: HTMLElement & { dismiss: jasmine.Spy };

  beforeEach(() => {
    fetchModels = spyOn(window, 'fetch');
    TestBed.configureTestingModule({
      imports: [CloudModelPickerComponent],
      providers: [provideTranslateService(), provideIonicAngular()],
    });
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    document.body.append(modal);
  });

  afterEach(() => modal.remove());

  function create(value = '') {
    const fixture = TestBed.createComponent(CloudModelPickerComponent);
    fixture.componentRef.setInput('provider', AI_PROVIDER_ENUM.OPENAI);
    fixture.componentRef.setInput('providerName', 'OpenAI');
    fixture.componentRef.setInput('apiKey', 'key');
    fixture.componentRef.setInput('value', value);
    // The sheet sits in the modal that opened it.
    modal.append(fixture.nativeElement as HTMLElement);
    return fixture;
  }

  async function render(value = '') {
    const fixture = create(value);
    await fixture.whenStable();
    return fixture;
  }

  function answer(models: object[]): void {
    fetchModels.and.callFake(() =>
      Promise.resolve(new Response(JSON.stringify({ data: models }))),
    );
  }

  const rows = (element: HTMLElement) =>
    [...element.querySelectorAll('ion-radio')].map((radio) =>
      [...radio.querySelectorAll('span')].map((span) => span.textContent),
    );

  it('names the provider below its title', async () => {
    answer([]);
    const element = (await render()).nativeElement as HTMLElement;

    expect(element.querySelector('app-sheet-head h1').textContent).toBe(
      'CLOUD_AI_SELECT_MODEL',
    );
    expect(element.querySelector('app-sheet-head .provider').textContent).toBe(
      'OpenAI',
    );
  });

  it('lists the models once they are loaded, the id below a name of its own', async () => {
    fetchModels.and.resolveTo(
      new Response(
        JSON.stringify({ data: [{ id: 'gpt-5' }, { id: 'gpt-4o-mini' }] }),
      ),
    );
    const element = (await render()).nativeElement as HTMLElement;

    expect(fetchModels).toHaveBeenCalledTimes(1);
    expect(rows(element)).toEqual([['gpt-4o-mini'], ['gpt-5']]);
    expect(element.textContent).not.toContain('CLOUD_AI_MODELS_LOADING');
  });

  it('marks the stored model, and none when the list does not have it', async () => {
    answer([{ id: 'gpt-5' }]);
    const group = async (value: string): Promise<unknown> =>
      (
        (await render(value)).nativeElement as HTMLElement
      ).querySelector<HTMLIonRadioGroupElement>('ion-radio-group').value;

    expect(await group('gpt-5')).toBe('gpt-5');
    expect(await group('gpt-4-old')).toBe('gpt-4-old');
    expect(
      [...document.querySelectorAll<HTMLIonRadioElement>('ion-radio')].some(
        (radio) => radio.value === 'gpt-4-old',
      ),
    ).toBeFalse();
  });

  it('says so while the models load, and when there are none', async () => {
    let respond: (_response: Response) => void = () => undefined;
    fetchModels.and.returnValue(new Promise((resolve) => (respond = resolve)));
    const fixture = create();
    await new Promise((resolve) => setTimeout(resolve));
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="status"]').textContent).toContain(
      'CLOUD_AI_MODELS_LOADING',
    );
    expect(
      element.querySelector('[role="status"] app-busy-mark[data-size="row"]'),
    ).not.toBeNull();

    respond(new Response(JSON.stringify({ data: [] })));
    await fixture.whenStable();
    expect(element.querySelector('[role="status"]').textContent).toContain(
      'CLOUD_AI_MODELS_NONE',
    );
  });

  it('shows the models with a word of name or id starting with the search', async () => {
    answer([{ id: 'gpt-5' }, { id: 'gpt-4o-mini' }]);
    const fixture = await render();

    // As the searchbar reports what is typed.
    const searchbar = (fixture.nativeElement as HTMLElement).querySelector(
      'ion-searchbar',
    );
    searchbar.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: 'MINI' } }),
    );
    await fixture.whenStable();

    expect(rows(fixture.nativeElement as HTMLElement)).toEqual([
      ['gpt-4o-mini'],
    ]);
  });

  it('answers with the chosen model, or none when closed', async () => {
    answer([{ id: 'gpt-5' }]);
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    element
      .querySelector('ion-radio-group')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { value: 'gpt-5' } }),
      );
    element.querySelector<HTMLElement>('app-sheet-head button.close').click();

    expect(modal.dismiss.calls.allArgs()).toEqual([
      ['gpt-5', CHOSEN_ROLE],
      [undefined, 'cancel'],
    ]);
  });

  it('chooses the focused model with Enter', async () => {
    answer([{ id: 'gpt-5' }]);
    const element = (await render()).nativeElement as HTMLElement;
    const radio = element.querySelector('ion-radio');

    radio.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );

    expect(modal.dismiss).toHaveBeenCalledOnceWith('gpt-5', CHOSEN_ROLE);
  });

  describe('its height', () => {
    const tall = () => modal.classList.contains('bq-sheet--tall');

    it('is 90 % while the list shows, so a search never moves it', async () => {
      answer([{ id: 'gpt-5' }]);
      await render();

      expect(tall()).toBeTrue();
    });

    it('follows its content while it loads and while a name is typed', async () => {
      let respond: (_response: Response) => void = () => undefined;
      fetchModels.and.returnValue(
        new Promise((resolve) => (respond = resolve)),
      );
      const fixture = create();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      expect(tall()).toBeFalse();

      respond(new Response('{}', { status: 401 }));
      await fixture.whenStable();
      expect(tall()).toBeFalse();
    });

    it('stays as high as its content as a dialog on a tablet', async () => {
      answer([{ id: 'gpt-5' }]);
      const fixture = create();
      fixture.componentRef.setInput('tablet', true);
      await fixture.whenStable();

      expect(tall()).toBeFalse();
    });
  });

  describe('typing the name by hand', () => {
    function typeRow(element: HTMLElement): HTMLElement | undefined {
      return [
        ...element.querySelectorAll<HTMLElement>('ion-item[button]'),
      ].find((item) => item.textContent.trim() === 'CLOUD_AI_MODEL_TYPE');
    }

    it('is offered below the list, starting with what was searched', async () => {
      answer([{ id: 'gpt-5' }]);
      const fixture = await render('gpt-5');
      const element = fixture.nativeElement as HTMLElement;
      element
        .querySelector('ion-searchbar')
        .dispatchEvent(
          new CustomEvent('ionInput', { detail: { value: 'ft:gpt-4o:own ' } }),
        );
      await fixture.whenStable();
      expect(element.querySelector('ion-input')).toBeNull();

      typeRow(element).click();
      await fixture.whenStable();

      expect(element.querySelector('ion-input').value).toBe('ft:gpt-4o:own');
      expect(element.querySelector('ion-searchbar')).toBeNull();
      expect(element.querySelector('app-save-line')).not.toBeNull();
      expect(element.textContent).not.toContain('CLOUD_AI_MODELS_LOAD_FAILED');
    });

    it('is offered when the provider lists no model, starting with the stored one', async () => {
      answer([]);
      const fixture = await render('own-model');
      const element = fixture.nativeElement as HTMLElement;

      typeRow(element).click();
      await fixture.whenStable();
      element.querySelector<HTMLElement>('app-save-line ion-button').click();

      expect(modal.dismiss).toHaveBeenCalledOnceWith('own-model', CHOSEN_ROLE);
    });
  });

  describe('when the models cannot be loaded', () => {
    let element: HTMLElement;

    beforeEach(async () => {
      fetchModels.and.resolveTo(new Response('{}', { status: 401 }));
      const fixture = await render('gpt-4o');
      element = fixture.nativeElement as HTMLElement;
    });

    function typeName(name: string): void {
      element
        .querySelector('ion-input')
        .dispatchEvent(
          new CustomEvent('ionInput', { detail: { value: name } }),
        );
    }

    it('says so and asks for the model name, starting with the stored one', () => {
      expect(element.querySelector('[role="status"]').textContent).toContain(
        'CLOUD_AI_MODELS_LOAD_FAILED',
      );
      expect(element.querySelector('ion-searchbar')).toBeNull();
      const field = element.querySelector('ion-input');
      expect(field.value).toBe('gpt-4o');
      expect(field.placeholder).toBe('gpt-4o-mini');
    });

    it('takes the typed name with "Apply"', () => {
      typeName('  gpt-4.1  ');

      element.querySelector<HTMLElement>('app-save-line ion-button').click();

      expect(modal.dismiss).toHaveBeenCalledOnceWith('gpt-4.1', CHOSEN_ROLE);
    });

    it('takes no blank name', () => {
      typeName('  ');

      element
        .querySelector('ion-input')
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      expect(modal.dismiss).not.toHaveBeenCalled();
    });
  });
});
