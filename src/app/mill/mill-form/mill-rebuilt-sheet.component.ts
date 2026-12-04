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
 * "Rebuilt?" (K10 §5.4), asked when "Save" changes a scale that old brews
 * were made with. It has no default: "Yes, rebuilt" names the burrs so far
 * and the new ones in a second step, "No, the scale was wrong" says how many
 * old grind sizes would then not fit. Each answer is one button, title and
 * line below as one name.
 */
@Component({
  selector: 'app-mill-rebuilt-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
    <ion-content class="bq-page">
      @if (!naming()) {
        <p class="lead">{{ brewsText() }}</p>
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
          <ion-item button detail="false" (click)="answer({ rebuilt: false })">
            <span class="answer">
              <span class="title">{{
                'MILL_REBUILT_NO' | translate
              }}</span>&ngsp;
              <span class="hint">{{ noHint() }}</span>
            </span>
          </ion-item>
        </ion-list>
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
    .lead {
      margin: var(--bq-space-4) var(--bq-content-gutter) 0;
    }

    .answer,
    .title,
    .hint {
      display: block;
    }

    .answer {
      padding-block: var(--bq-space-2);
    }

    .title {
      font-weight: 600;
    }

    .hint {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    ion-footer .bq-btnline {
      justify-content: flex-end;
      padding: var(--bq-space-2) var(--bq-content-gutter);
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
  /** Whether the burrs so far get a name: only a grinder without burrs. */
  public readonly askBaseName = input(true);

  protected readonly naming = signal(false);
  protected readonly baseName = signal(
    this.translate.instant('MILL_BURR_BASE_NAME') as string,
  );
  protected readonly name = signal('');
  protected readonly brewsText = computed(() =>
    this.say('MILL_REBUILT_TEXT', this.brews()),
  );
  protected readonly noHint = computed(() =>
    this.unfitting() === 0
      ? (this.translate.instant('MILL_REBUILT_NO_HINT_ALL') as string)
      : this.say('MILL_REBUILT_NO_HINT', this.unfitting()),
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
    await this.modal()?.dismiss(choice, ANSWERED_ROLE);
  }

  protected async close(): Promise<void> {
    await this.modal()?.dismiss(undefined, 'cancel');
  }

  private modal(): HTMLIonModalElement | null {
    return this.host.nativeElement.closest('ion-modal');
  }

  private say(prefix: string, count: number): string {
    const text = countKey(prefix, count);
    return this.translate.instant(text.key, text.params) as string;
  }
}
