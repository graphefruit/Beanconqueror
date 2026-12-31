import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../../../components/ui/sheet/open-sheet';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appLanguage } from '../../../services/i18n/app-language';
import type {
  AiImportAction,
  AiImportProblemView,
} from '../../../stores/beans/bean-ai-import-rules';
import { numberText } from '../../../stores/core/number-text';

/** The role the sheet closes with when one of its ways on was chosen. */
const CHOSEN = 'chosen';

/**
 * Why the AI import stopped: the cause as the title, one sentence and the
 * way on that fits; "Your photos are kept" where they are. An alert dialog
 * named after its title, which takes the focus.
 */
@Component({
  selector: 'app-ai-import-problem-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonButton,
    IonContent,
    IonFooter,
    SheetEdgeComponent,
    SheetHeadComponent,
  ],
  styles: `
    ion-content {
      --padding-top: 0;
    }

    p {
      margin-block: 0 var(--bq-space-3);
    }

    /* A model ID is one word: it breaks only where it must, never hyphenated. */
    #ai-import-problem-text {
      hyphens: manual;
      overflow-wrap: anywhere;
    }

    ol {
      margin-block: 0 var(--bq-space-3);
      padding-inline-start: 1.4em;
      line-height: var(--bq-leading-body);
    }

    .small {
      font-size: var(--bq-type-caption);
      color: var(--bq-text-secondary);
    }

    /* Up to three long answers: each has its own line, the main one first. */
    .bq-answers.bq-sheet-foot ion-button {
      flex-basis: 100%;
    }
  `,
  template: `
    <app-sheet-head [title]="title()" (closed)="choose($event, undefined)" />
    <ion-content class="ion-padding">
      <app-sheet-edge />
      <p id="ai-import-problem-text" class="bq-measure">
        {{ view().text | translate: params() }}
      </p>
      @if (view().steps; as steps) {
        <ol>
          @for (step of steps; track step) {
            <li>{{ step | translate }}</li>
          }
        </ol>
      }
      @if (status(); as status) {
        <p class="small">{{ 'AI_IMPORT_STATUS' | translate: status }}</p>
      }
      @if (view().kept) {
        <p class="small">{{ 'AI_IMPORT_KEPT' | translate }}</p>
      }
    </ion-content>
    <ion-footer class="ion-no-border">
      <div class="bq-answers bq-sheet-foot">
        @for (
          answer of view().actions;
          track answer.action;
          let first = $first
        ) {
          @if (first) {
            <ion-button
              class="bq-primary"
              color="accent"
              (click)="choose($event.target, answer.action)"
              >{{ answer.label | translate }}</ion-button
            >
          } @else {
            <ion-button
              class="bq-secondary"
              fill="outline"
              (click)="choose($event.target, answer.action)"
              >{{ answer.label | translate }}</ion-button
            >
          }
        }
      </div>
    </ion-footer>
  `,
})
export class AiImportProblemSheetComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  public readonly view = input.required<AiImportProblemView>();
  /** The provider and model the sentence may name. */
  public readonly params = input<Readonly<Record<string, string>>>({});
  /** The title, translated by the opener, who names the dialog with it. */
  public readonly title = input.required<string>();

  private readonly language = appLanguage();
  protected readonly status = computed(() => {
    const status = this.view().status;
    return status === undefined
      ? undefined
      : {
          status: numberText(status, this.language(), {
            max: 0,
            grouping: false,
          }),
        };
  });

  public constructor() {
    focusAfterRender(inject(Injector), () =>
      this.host.nativeElement.querySelector<HTMLElement>('app-sheet-head h1'),
    );
  }

  /** Opens the sheet, a dialog on a wide tablet; resolves the way chosen. */
  public static async ask(
    modalController: ModalController,
    tablet: boolean,
    view: AiImportProblemView,
    title: string,
    params: Readonly<Record<string, string>> = {},
  ): Promise<AiImportAction | undefined> {
    const { data, role } = await openSheet<AiImportAction>(modalController, {
      component: AiImportProblemSheetComponent,
      props: { view, params, title },
      tablet,
      label: title,
      alert: true,
    });
    return role === CHOSEN ? data : undefined;
  }

  protected async choose(
    from: EventTarget | null,
    action: AiImportAction | undefined,
  ): Promise<void> {
    await closeSheet(from, action, action ? CHOSEN : 'cancel');
  }
}
