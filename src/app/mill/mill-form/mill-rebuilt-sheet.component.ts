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
  IonItem,
  IonList,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  isBlank,
  RequiredFields,
} from '../../../services/a11y/required-fields.service';
import { countKey } from '../../../stores/mills/mill-card-rules';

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
 * keeps one set of burrs. Each answer is one button, title and line below
 * as one name, on a card of its own.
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
    IonItem,
    IonList,
    IonTitle,
    IonToolbar,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head">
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
          <span role="heading" aria-level="1">{{
            (naming() ? 'MILL_REBUILT_NAMES' : 'MILL_REBUILT_TITLE') | translate
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @if (!naming()) {
        <p class="bq-lead ask">{{ brewsText() }}</p>
        <p class="bq-lead fit" role="status">{{ fitText() }}</p>
        <ion-list class="bq-rows" inset>
          <ion-item
            button
            detail="false"
            (click)="naming.set(true); focusName()"
          >
            <span class="answer">
              <span class="title">{{
                'MILL_REBUILT_YES' | translate
              }}</span>&ngsp;
              <span class="hint">{{
                'MILL_REBUILT_YES_HINT' | translate
              }}</span>
            </span>
          </ion-item>
        </ion-list>
        <ion-list class="bq-rows" inset>
          <ion-item button detail="false" (click)="answer({ rebuilt: false })">
            <span class="answer">
              <span class="title">{{
                'MILL_REBUILT_NO' | translate
              }}</span>&ngsp;
              <span class="hint">{{ 'MILL_REBUILT_NO_HINT' | translate }}</span>
            </span>
          </ion-item>
        </ion-list>
        <div class="bq-btnline cancel">
          <ion-button class="bq-text" fill="clear" (click)="close()">{{
            'CANCEL' | translate
          }}</ion-button>
        </div>
      } @else {
        <ion-list class="bq-rows" inset>
          @if (askBaseName()) {
            <ion-item>
              <ion-input
                label-placement="stacked"
                [label]="('MILL_BURR_NAME_OLD' | translate) + '*'"
                [value]="baseName()"
                [errorText]="'NAME_REQUIRED' | translate"
                required
                (ionInput)="baseName.set($event.detail.value ?? '')"
              />
            </ion-item>
          }
          <ion-item>
            <ion-input
              label-placement="stacked"
              [label]="('MILL_BURR_NAME_NEW' | translate) + '*'"
              [value]="name()"
              [errorText]="'NAME_REQUIRED' | translate"
              required
              (ionInput)="name.set($event.detail.value ?? '')"
            />
          </ion-item>
        </ion-list>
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
    // The question itself reads like the answers, not like a hint.
    .bq-lead.ask {
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-body);
      color: var(--bq-text-primary);
    }

    .fit {
      padding-top: 0;
    }

    .answer,
    .title,
    .hint {
      display: block;
    }

    .answer {
      padding-block: var(--bq-space-3);
      hyphens: manual;
    }

    .title {
      font-weight: 600;
    }

    .hint {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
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

  protected focusName(): void {
    afterNextRender(
      () =>
        void this.host.nativeElement
          .querySelector<HTMLIonInputElement>('ion-input')
          ?.setFocus(),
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
    const text = countKey(prefix, count);
    return this.translate.instant(text.key, {
      ...text.params,
      ...params,
    }) as string;
  }
}
