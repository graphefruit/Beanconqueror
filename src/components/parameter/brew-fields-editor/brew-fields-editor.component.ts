import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonSegment, IonSegmentButton } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import {
  FieldsPreviewSplitComponent,
  SplitView,
} from '../../ui/fields-preview-split/fields-preview-split.component';
import { BrewCardLevelsComponent } from '../brew-card-levels/brew-card-levels.component';
import { BrewCardPreviewComponent } from '../brew-card-preview/brew-card-preview.component';
import { BrewFieldListComponent } from '../brew-field-list/brew-field-list.component';
import { BrewFieldPreviewComponent } from '../brew-field-preview/brew-field-preview.component';
import { CustomParameters } from '../custom-parameter-editor';

/** The tabs of the page of the fields: the brew form and the brew card. */
export type FieldsTab = 'form' | 'card';

/**
 * The fields of a method or of the template in two tabs: "Form", the fields
 * and the form they give, and "Card", the values of the brew card in its
 * views and the card they give. In each, "Fields · Preview" on a phone, side
 * by side on a wide tablet. A method that follows the template says so
 * above. What a host adds goes below the list of either tab.
 */
@Component({
  selector: 'app-brew-fields-editor',
  templateUrl: './brew-fields-editor.component.html',
  styleUrl: './brew-fields-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    TabPanelDirective,
    BrewFieldListComponent,
    BrewFieldPreviewComponent,
    BrewCardLevelsComponent,
    BrewCardPreviewComponent,
    IonSegment,
    IonSegmentButton,
    FieldsPreviewSplitComponent,
  ],
})
export class BrewFieldsEditorComponent {
  protected readonly split = inject(TabletLayoutService).split;

  public readonly data = input.required<CustomParameters>();
  /** The tab shown first. */
  public readonly tab = input<FieldsTab>('form');
  /** The name of a method that follows the template. */
  public readonly follows = input<string>();
  /** Changes with every change of a method made beside the list. */
  public readonly version = input(0);
  /** A field was switched or moved; a method changes in place. */
  public readonly changed = output<void>();

  protected readonly page = linkedSignal(() => this.tab());
  protected readonly segment = signal<SplitView>('list');
  /** Counts the changes made in the list, for the preview. */
  private readonly changes = signal(0);
  protected readonly previewVersion = computed(
    () => this.version() + this.changes(),
  );

  /** Another tab starts with its fields. */
  protected choosePage(page: FieldsTab): void {
    this.page.set(page);
    this.segment.set('list');
  }

  protected listChanged(): void {
    this.changes.update((changes) => changes + 1);
    this.changed.emit();
  }
}
