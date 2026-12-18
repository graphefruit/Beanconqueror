import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  linkedSignal,
} from '@angular/core';

import {
  IonContent,
  IonFooter,
  IonItem,
  IonList,
  IonTextarea,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { SettingsEditor } from '../settings-editor';

/**
 * "Prompt appendix": the instructions added to every request that reads a
 * bean label. What is typed is saved once the sheet closes, however it is
 * closed, so a swipe does not lose it.
 */
@Component({
  selector: 'app-ai-prompt-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SheetHeadComponent,
    SaveLineComponent,
    IonContent,
    IonFooter,
    IonList,
    IonItem,
    IonTextarea,
  ],
  styles: `
    .hint {
      margin: var(--bq-space-1) var(--bq-gutter) 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    ion-list.bq-rows {
      margin-top: var(--bq-space-3);
    }
  `,
  template: `
    <app-sheet-head
      [title]="'CLOUD_AI_PROMPT_APPENDIX' | translate"
      (closed)="close()"
    />
    <ion-content>
      <p class="hint">{{ 'CLOUD_AI_PROMPT_APPENDIX_HINT' | translate }}</p>
      <ion-list class="bq-rows" inset>
        <ion-item>
          <ion-textarea
            labelPlacement="stacked"
            rows="4"
            [autoGrow]="true"
            [label]="'CLOUD_AI_PROMPT_APPENDIX_FIELD' | translate"
            [placeholder]="'CLOUD_AI_PROMPT_APPENDIX_EXAMPLE' | translate"
            [value]="draft()"
            (ionInput)="draft.set($event.detail.value ?? '')"
          />
        </ion-item>
      </ion-list>
    </ion-content>
    <ion-footer>
      <app-save-line label="CLOUD_AI_PROMPT_APPENDIX_DONE" (save)="close()" />
    </ion-footer>
  `,
})
export class AiPromptSheetComponent {
  private readonly editor = new SettingsEditor();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly stored = () =>
    this.editor.settings().cloud_ai_prompt_appendix;

  protected readonly draft = linkedSignal(this.stored);

  public constructor() {
    inject(DestroyRef).onDestroy(() => {
      const text = this.draft();
      if (text !== this.stored()) {
        void this.editor.change({ cloud_ai_prompt_appendix: text });
      }
    });
  }

  protected close(): void {
    void closeSheet(this.host.nativeElement);
  }
}
