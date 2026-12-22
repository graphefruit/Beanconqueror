import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  input,
  model,
  TemplateRef,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonLabel, IonSegment, IonSegmentButton } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { TabPanelDirective } from '../../../directive/tab-panel.directive';

/** What the segment shows on a phone. */
export type SplitView = 'list' | 'preview';

/**
 * A list and what it gives, as the pages of the fields and of the
 * statistics show them: "Fields · Preview" as a segment with its tab panel
 * on a phone, side by side on a wide tablet (`split`), the preview below
 * the list there once the text is large. The page hands in the list and the
 * preview as templates named `list` and `preview`; the preview gets whether
 * it stands beside the list as its context (`let-split`).
 */
@Component({
  selector: 'app-fields-preview-split',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    FormsModule,
    TranslatePipe,
    TabPanelDirective,
    IonSegment,
    IonSegmentButton,
    IonLabel,
  ],
  styleUrl: './fields-preview-split.component.scss',
  template: `
    @if (split()) {
      <div class="side-by-side">
        <div class="pane">
          <div class="pane-inner">
            <ng-container [ngTemplateOutlet]="list()" />
          </div>
        </div>
        <div class="pane preview">
          <div class="pane-inner">
            <ng-container
              [ngTemplateOutlet]="preview()"
              [ngTemplateOutletContext]="{ $implicit: true }"
            />
          </div>
        </div>
      </div>
    } @else {
      <div class="segment">
        <ion-segment
          [attr.aria-label]="segmentLabel() | translate"
          [ngModel]="view()"
          (ngModelChange)="view.set($event)"
        >
          <ion-segment-button value="list">
            <ion-label
              ><span class="word">{{
                listLabel() | translate
              }}</span></ion-label
            >
          </ion-segment-button>
          <ion-segment-button value="preview">
            <ion-label
              ><span class="word">{{
                previewLabel() | translate
              }}</span></ion-label
            >
          </ion-segment-button>
        </ion-segment>
      </div>
      <div appTabPanel>
        @if (view() === 'list') {
          <ng-container [ngTemplateOutlet]="list()" />
        } @else {
          <ng-container
            [ngTemplateOutlet]="preview()"
            [ngTemplateOutletContext]="{ $implicit: false }"
          />
        }
      </div>
    }
  `,
})
export class FieldsPreviewSplitComponent {
  /** Side by side, as on a wide tablet. */
  public readonly split = input.required<boolean>();
  /** The name of the list in the segment, a key of the translations. */
  public readonly listLabel = input.required<string>();
  public readonly previewLabel = input('PREPARATION_FIELDS_PREVIEW');
  /** The name of the segment for screen readers. */
  public readonly segmentLabel = input('VIEW');
  /** What the segment shows; a page may show the list again. */
  public readonly view = model<SplitView>('list');

  protected readonly list = contentChild.required<TemplateRef<unknown>>('list');
  protected readonly preview =
    contentChild.required<TemplateRef<unknown>>('preview');
}
