import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { CellComponent } from '../../../../components/ui/cell/cell.component';
import type { Suggest } from '../../../../interfaces/suggestion/iSuggestion';
import { suggestionCountAnnouncer } from '../../../../services/a11y/suggestion-count';
import type { FieldView } from '../../../../stores/brews/field-view';
import type { Told } from '../told';

/** The profile of a brew in words of one's own, or the address of a page about it. */
@Component({
  selector: 'app-profile-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CellComponent, TranslatePipe],
  template: `
    <app-cell
      box
      kind="text"
      [terms]="true"
      [label]="view().label"
      [placeholder]="'BREW_PROFILE.PLACEHOLDER' | translate"
      [(value)]="typed"
      [fresh]="view().fresh"
      [suggest]="suggest()"
      [suggestOnFocus]="true"
      (suggestionCount)="announceCount($event)"
      (left)="leave()"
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

  protected readonly announceCount = suggestionCountAnnouncer();
  protected readonly typed = linkedSignal(() => this.view().text);
  protected readonly isAddress = computed(() =>
    this.view().tools.includes('link'),
  );

  protected leave(): void {
    const text = this.typed();
    if (text !== this.view().text) {
      this.told.emit({ do: 'enter', field: 'pressure_profile', text });
    }
  }
}
