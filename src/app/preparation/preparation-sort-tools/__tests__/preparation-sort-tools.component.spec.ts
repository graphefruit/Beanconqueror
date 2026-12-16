import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  ItemReorderEventDetail,
  ModalController,
  Platform,
} from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import en from '../../../../assets/i18n/en.json';
import { IPreparationTool } from '../../../../interfaces/preparation/iPreparationTool';
import { PreparationSortToolsComponent } from '../preparation-sort-tools.component';

function tool(uuid: string, name: string, archived = false): IPreparationTool {
  return { name, archived, config: { uuid, unix_timestamp: 1 } };
}

describe('PreparationSortToolsComponent', () => {
  let dismiss: jasmine.Spy;
  let subscribeWithPriority: jasmine.Spy;
  let back: Subscription;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    back = new Subscription();
    subscribeWithPriority = jasmine
      .createSpy('subscribeWithPriority')
      .and.returnValue(back);
    TestBed.configureTestingModule({
      imports: [PreparationSortToolsComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: Platform,
          useValue: { backButton: { subscribeWithPriority } },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render() {
    // Frozen: the dialog must not change what it is given.
    const form = Object.freeze({
      tools: Object.freeze([
        tool('paper', 'Paper'),
        tool('metal', 'Metal'),
        tool('cloth', 'Cloth', true),
      ]),
    });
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

  it('moves a tool with the buttons, shows the new order and closes with it', async () => {
    const { fixture, form, labels, sheet } = await render();

    sheet.moveTool({ from: 2, to: 0 });
    await fixture.whenStable();
    sheet.dismiss();

    expect(labels()[0]).toBe(`(${en.ARCHIVED}) - Cloth`);
    expect(
      (dismiss.calls.mostRecent().args[0] as IPreparationTool[]).map(
        (_tool) => _tool.name,
      ),
    ).toEqual(['Cloth', 'Paper', 'Metal']);
    expect(form.tools.map((_tool) => _tool.name)).toEqual([
      'Paper',
      'Metal',
      'Cloth',
    ]);
  });

  it('moves a dragged tool and lets the list finish the drag', async () => {
    const { sheet } = await render();
    const complete = jasmine.createSpy('complete');

    sheet.reorderTool({
      detail: { from: 0, to: 1, complete },
    } as unknown as CustomEvent<ItemReorderEventDetail>);

    expect(sheet.tools().map((_tool) => _tool.name)).toEqual([
      'Metal',
      'Paper',
      'Cloth',
    ]);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('closes with the tools unchanged', async () => {
    const { form, sheet } = await render();

    sheet.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith(
      [...form.tools],
      undefined,
      PreparationSortToolsComponent.COMPONENT_ID,
    );
  });

  it("closes with the order on Android's back and lets go of it when gone", async () => {
    const { fixture, sheet } = await render();
    sheet.moveTool({ from: 0, to: 2 });

    expect(subscribeWithPriority).toHaveBeenCalledOnceWith(
      101,
      jasmine.any(Function),
    );
    (subscribeWithPriority.calls.mostRecent().args[1] as () => void)();
    expect(
      (dismiss.calls.mostRecent().args[0] as IPreparationTool[]).map(
        (_tool) => _tool.name,
      ),
    ).toEqual(['Metal', 'Cloth', 'Paper']);

    fixture.destroy();
    expect(back.closed).toBeTrue();
  });
});
