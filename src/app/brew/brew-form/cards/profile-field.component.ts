import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import type { Suggest } from '../../../../interfaces/suggestion/iSuggestion';
import type { FieldView } from '../../../../stores/brews/field-view';
import { FieldCellComponent } from '../fields/field-cell.component';
import type { Told } from '../told';

/** The profile of a brew in words of one's own, or the address of a page about it. */
@Component({
  selector: 'app-profile-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldCellComponent, TranslatePipe],
  template: `
    <app-field-cell
      [view]="view()"
      [suggest]="suggest()"
      (told)="told.emit($event)"
    />
    @if (isAddress()) {
      <button
        type="button"
        class="bq-outline-pill bq-outline-pill-key"
        (click)="told.emit({ do: 'link' })"
      >
        {{ 'BREW_PROFILE.OPEN' | translate }}
      </button>
    }
  `,
  styleUrl: './profile-field.component.scss',
})
export class ProfileFieldComponent {
  public readonly view = input.required<FieldView>();
  /** Those of earlier brews. */
  public readonly suggest = input<Suggest>();
  public readonly told = output<Told>();

  protected readonly isAddress = computed(() =>
    this.view().tools.includes('link'),
  );
}
