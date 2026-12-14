import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonLabel, IonSegment, IonSegmentButton } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { BrewFieldListComponent } from '../brew-field-list/brew-field-list.component';
import { BrewFieldPreviewComponent } from '../brew-field-preview/brew-field-preview.component';
import { CustomParameters } from '../custom-parameter-editor';

/**
 * The fields of a method or of the template and the form they give: "Fields
 * · Preview" on a phone, side by side on a wide tablet (V5 T9). A method that
 * follows the template says so above. What a host adds goes below the list.
 */
@Component({
  selector: 'app-brew-fields-editor',
  templateUrl: './brew-fields-editor.component.html',
  styleUrl: './brew-fields-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    FormsModule,
    TranslatePipe,
    TabPanelDirective,
    BrewFieldListComponent,
    BrewFieldPreviewComponent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
  ],
})
export class BrewFieldsEditorComponent {
  protected readonly split = inject(TabletLayoutService).split;

  public readonly data = input.required<CustomParameters>();
  /** The name of a method that follows the template. */
  public readonly follows = input<string>();
  /** Changes with every change of a method made beside the list. */
  public readonly version = input(0);
  /** A field was switched or moved; a method changes in place. */
  public readonly changed = output<void>();

  protected readonly segment = signal<'fields' | 'preview'>('fields');
  /** Counts the changes made in the list, for the preview. */
  private readonly changes = signal(0);
  protected readonly previewVersion = computed(
    () => this.version() + this.changes(),
  );

  protected listChanged(): void {
    this.changes.update((changes) => changes + 1);
    this.changed.emit();
  }
}
