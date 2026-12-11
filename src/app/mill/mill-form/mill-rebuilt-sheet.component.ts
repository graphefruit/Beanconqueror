import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { nameDialogAfterTitle } from '../../../services/a11y/overlay-stack-a11y.service';
import {
  isBlank,
  RequiredFields,
} from '../../../services/a11y/required-fields.service';
import { countKey } from '../../../stores/mills/mill-card-rules';
import { focusControl } from '../../settings/group/focus-setting';

/** How "Rebuilt?" was answered; cancelling answers nothing. */
export type RebuiltChoice =
  | { readonly rebuilt: false }
  | {
      readonly rebuilt: true;
      readonly baseName: string;
      readonly name: string;
    };

/** Role the sheet closes with when it was answered. */
export const ANSWERED_ROLE = 'answer';

/**
 * "Scale changed", asked when "Save" changes the scale that old brews were
 * made with. The new scale counts for the whole grinder, old brews
 * included, and it says how many old grind sizes would then not fit. It has
 * no default: "Yes, rebuilt" names the burrs so far and the new ones in a
 * second step, so statistics and suggestions start afresh for them; "No"
 * keeps the installed burrs. Each answer is a button on a card of its own,
 * named by its title and described by the line below.
 */
@Component({
  selector: 'app-mill-rebuilt-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonInput,
    IonTitle,
    IonToolbar,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head bq-head--sheet">
        <ion-buttons slot="start">
          <ion-button [attr.aria-label]="'CLOSE' | translate" (click)="close()">
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{ title() | translate }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @if (!naming()) {
        <p class="bq-lead ask">{{ brewsText() }}</p>
        <p class="bq-lead fit" role="status">{{ fitText() }}</p>
        <div class="answers">
          <button
            type="button"
            class="answer"
            aria-labelledby="mill-rebuilt-yes-title"
            aria-describedby="mill-rebuilt-yes-hint"
            (click)="startNaming()"
          >
            <span class="title" id="mill-rebuilt-yes-title">{{
              'MILL_REBUILT_YES' | translate
            }}</span>
            <span class="hint" id="mill-rebuilt-yes-hint">{{
              'MILL_REBUILT_YES_HINT' | translate
            }}</span>
          </button>
          <button
            type="button"
            class="answer"
            aria-labelledby="mill-rebuilt-no-title"
            aria-describedby="mill-rebuilt-no-hint"
            (click)="answer({ rebuilt: false })"
          >
            <span class="title" id="mill-rebuilt-no-title">{{
              'MILL_REBUILT_NO' | translate
            }}</span>
            <span class="hint" id="mill-rebuilt-no-hint">{{
              'MILL_REBUILT_NO_HINT' | translate
            }}</span>
          </button>
        </div>
        <div class="bq-btnline cancel">
          <ion-button class="bq-text" fill="clear" (click)="close()">{{
            'CANCEL' | translate
          }}</ion-button>
        </div>
      } @else {
        <div class="bq-card names">
          @if (askBaseName()) {
            <div class="bq-field-group">
              <span class="bq-field-label" id="mill-rebuilt-old-label">{{
                'MILL_BURR_NAME_OLD' | translate
              }}</span>
              <ion-input
                class="bq-field"
                aria-labelledby="mill-rebuilt-old-label"
                [value]="baseName()"
                [errorText]="'NAME_REQUIRED' | translate"
                required
                (ionInput)="baseName.set($event.detail.value ?? '')"
              />
            </div>
          }
          <div class="bq-field-group">
            <span class="bq-field-label" id="mill-rebuilt-new-label">{{
              'MILL_BURR_NAME_NEW' | translate
            }}</span>
            <ion-input
              class="bq-field"
              aria-labelledby="mill-rebuilt-new-label"
              [value]="name()"
              [errorText]="'NAME_REQUIRED' | translate"
              required
              (ionInput)="name.set($event.detail.value ?? '')"
            />
          </div>
        </div>
      }
    </ion-content>
    @if (naming()) {
      <ion-footer class="ion-no-border">
        <div class="bq-btnline">
          <ion-button class="bq-primary" color="accent" (click)="saveNames()">{{
            'SAVE' | translate
          }}</ion-button>
        </div>
      </ion-footer>
    }
  `,
  styles: `
    /* The question itself reads like the answers, not like a hint. */
    .bq-lead.ask {
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-body);
      color: var(--bq-text-primary);
    }

    .fit {
      padding-top: 0;
    }

    .title,
    .hint {
      display: block;
    }

    /* Two answers, each a card of its own with the edge of a control. */
    .answers {
      display: flex;
      flex-direction: column;
      gap: var(--bq-space-3);
      margin: 0 var(--bq-gutter);
    }

    .answer {
      width: 100%;
      padding: var(--bq-space-3) var(--bq-space-4);
      border: 1px solid var(--bq-border-strong);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      color: var(--bq-text-primary);
      font: inherit;
      text-align: start;
      hyphens: manual;
      cursor: pointer;

      &:focus-visible {
        outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
        outline-offset: 2px;
      }
    }

    .title {
      font-weight: 600;
    }

    .hint {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    /* The names in one card, 12 apart, 16 below the head. */
    .bq-card.names {
      display: flex;
      flex-direction: column;
      gap: var(--bq-space-3);
      margin-top: var(--bq-space-4);
    }

    .cancel {
      justify-content: center;
      padding: var(--bq-space-2) var(--bq-space-3);
    }

    ion-footer .bq-btnline {
      padding: var(--bq-space-2) var(--bq-space-3);

      ion-button {
        flex: 1;
      }
    }
  `,
})
export class MillRebuiltSheetComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly translate = inject(TranslateService);
  private readonly requiredFields = inject(RequiredFields);

  /** Brews made with the old scale. */
  public readonly brews = input.required<number>();
  /** Their grind sizes that would not fit the new scale. */
  public readonly unfitting = input.required<number>();
  /** The old scale in short, e.g. "Clicks 0 to 40". */
  public readonly oldScale = input('');
  /** Whether the burrs so far get a name: only a grinder without burrs. */
  public readonly askBaseName = input(true);

  protected readonly naming = signal(false);
  protected readonly baseName = signal(
    this.translate.instant('MILL_BURR_BASE_NAME') as string,
  );
  protected readonly name = signal('');
  protected readonly title = computed(() =>
    !this.naming()
      ? 'MILL_REBUILT_TITLE'
      : this.askBaseName()
        ? 'MILL_REBUILT_NAMES'
        : 'MILL_REBUILT_NAME_NEW',
  );
  protected readonly brewsText = computed(() =>
    this.say('MILL_REBUILT_TEXT', this.brews(), { scale: this.oldScale() }),
  );
  protected readonly fitText = computed(() =>
    this.unfitting() === 0
      ? (this.translate.instant('MILL_REBUILT_FIT_ALL') as string)
      : this.say('MILL_REBUILT_FIT', this.unfitting()),
  );

  public constructor() {
    addIcons({ closeOutline });
  }

  /**
   * The pressed answer is gone, so the focus goes to the first name, and the
   * dialog is named after its new title.
   */
  protected startNaming(): void {
    this.naming.set(true);
    afterNextRender(
      () => {
        const sheet = this.sheet();
        if (sheet) {
          nameDialogAfterTitle(sheet, true);
        }
        const field =
          this.host.nativeElement.querySelector<HTMLElement>('ion-input');
        if (field) {
          void focusControl(field);
        }
      },
      { injector: this.injector },
    );
  }

  protected async saveNames(): Promise<void> {
    if (
      isBlank(this.name()) ||
      (this.askBaseName() && isBlank(this.baseName()))
    ) {
      await this.requiredFields.report(this.host.nativeElement);
      return;
    }
    await this.answer({
      rebuilt: true,
      baseName: this.baseName().trim(),
      name: this.name().trim(),
    });
  }

  protected async answer(choice: RebuiltChoice): Promise<void> {
    await this.sheet()?.dismiss(choice, ANSWERED_ROLE);
  }

  protected async close(): Promise<void> {
    await this.sheet()?.dismiss(undefined, 'cancel');
  }

  private sheet(): HTMLIonModalElement | null {
    return this.host.nativeElement.closest('ion-modal');
  }

  private say(
    prefix: string,
    count: number,
    params: Record<string, string> = {},
  ): string {
    const text = countKey(
      prefix,
      count,
      this.translate.getCurrentLang() ?? 'en',
    );
    return this.translate.instant(text.key, {
      ...text.params,
      ...params,
    }) as string;
  }
}
