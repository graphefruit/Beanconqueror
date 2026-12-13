import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ItemReorderEventDetail, ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { IPreparationTool } from '../../../../interfaces/preparation/iPreparationTool';
import { PreparationSortToolsComponent } from '../preparation-sort-tools.component';

function tool(uuid: string, name: string, archived = false): IPreparationTool {
  return { name, archived, config: { uuid, unix_timestamp: 1 } };
}

describe('PreparationSortToolsComponent', () => {
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [PreparationSortToolsComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render() {
    const form = {
      tools: [
        tool('paper', 'Paper'),
        tool('metal', 'Metal'),
        tool('cloth', 'Cloth', true),
      ],
    };
    const fixture = TestBed.createComponent(PreparationSortToolsComponent);
    fixture.componentRef.setInput('preparation', form);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const labels = () =>
      [...element.querySelectorAll('ion-label')].map((label) =>
        // Without what the label element renders of its own.
        [...label.childNodes]
          .filter(
            (node) =>
              node.nodeType === Node.TEXT_NODE || node.nodeName === 'SPAN',
          )
          .map((node) => node.textContent)
          .join('')
          .replace(/\s+/g, ' ')
          .trim(),
      );
    return { fixture, form, labels, sheet: fixture.componentInstance };
  }

  it('names the sheet and lists the tools in their order, the archived ones marked', async () => {
    const { fixture, labels } = await render();

    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('[role="heading"][aria-level="1"]')
        ?.textContent?.trim(),
    ).toBe(en.SORT_PREPARATION_TOOLS);
    expect(labels()).toEqual(['Paper', 'Metal', `(${en.ARCHIVED}) - Cloth`]);
  });

  it('moves a tool in the form with the buttons and shows the new order', async () => {
    const { fixture, form, labels, sheet } = await render();

    sheet.moveTool({ from: 2, to: 0 });
    await fixture.whenStable();

    expect(form.tools.map((_tool) => _tool.name)).toEqual([
      'Cloth',
      'Paper',
      'Metal',
    ]);
    expect(labels()[0]).toBe(`(${en.ARCHIVED}) - Cloth`);
  });

  it('moves a dragged tool and lets the list finish the drag', async () => {
    const { form, sheet } = await render();
    const complete = jasmine.createSpy('complete');

    sheet.reorderTool({
      detail: { from: 0, to: 1, complete },
    } as unknown as CustomEvent<ItemReorderEventDetail>);

    expect(form.tools.map((_tool) => _tool.name)).toEqual([
      'Metal',
      'Paper',
      'Cloth',
    ]);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('closes', async () => {
    const { sheet } = await render();

    sheet.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      PreparationSortToolsComponent.COMPONENT_ID,
    );
  });
});
