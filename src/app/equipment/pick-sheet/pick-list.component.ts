import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  checkmarkCircleOutline,
  checkmarkOutline,
  removeOutline,
} from 'ionicons/icons';

import {
  radioKeyTarget,
  radioTabStop,
} from '../../../components/ui/radio-keys/radio-keys';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import type { PickBlock } from './pick-view';

/**
 * Rows to choose one from. A tap, Space or Enter takes one; the arrow keys only move the focus, so
 * that nothing is chosen while somebody reads them.
 */
@Component({
  selector: 'app-pick-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, ThumbComponent],
  host: { role: 'radiogroup', '[attr.aria-label]': 'label()' },
  template: `
    @for (block of blocks(); track $index) {
      <div class="block" [class.several]="block.head">
        @if (block.head; as head) {
          <div class="head">
            <app-thumb
              size="row"
              [icon]="head.picture.icon"
              [image]="head.picture.image"
              [photo]="head.picture.photo"
            />
            <span class="words">
              <span class="name">{{ head.name }}</span>
              <span class="note">{{ head.note }}</span>
            </span>
          </div>
        }
        @for (row of block.rows; track row.key) {
          <div
            class="row"
            role="radio"
            [attr.aria-label]="row.said"
            [attr.aria-checked]="row.key === picked()"
            [attr.tabindex]="row.key === tabStop() ? 0 : -1"
            [attr.data-key]="row.key"
            (click)="taken.emit(row.key)"
            (keydown)="press($event, row.key)"
          >
            @let picture = row.picture;
            @if (picture === 'none') {
              <span class="nothing" aria-hidden="true"
                ><ion-icon name="remove-outline"
              /></span>
            } @else if (picture) {
              <app-thumb
                size="row"
                [icon]="picture.icon"
                [image]="picture.image"
                [photo]="picture.photo"
              />
            }
            <span class="words">
              @if (block.head; as head) {
                <span class="visually-hidden">{{ head.name }}, </span>
              }
              <span class="name">{{ row.name }}</span>
              @for (note of row.notes; track $index) {
                &ngsp;<span class="note">{{ note }}</span>
              }
              @if (row.live; as live) {
                &ngsp;<span class="note live"
                  ><span class="bq-dot" aria-hidden="true"></span
                  >{{ live }}</span
                >
              }
              @if (row.mark; as mark) {
                &ngsp;<span class="note"
                  ><ion-icon
                    name="checkmark-circle-outline"
                    aria-hidden="true"
                  />{{ mark }}</span
                >
              }
            </span>
            @if (row.end; as end) {
              &ngsp;<span class="end">
                @if (end.label) {
                  <span class="note">{{ end.label }}</span>
                }
                @if (end.value; as value) {
                  &ngsp;<span class="value"
                    ><b class="bq-figure">{{ value.number }}</b>
                    {{ value.unit }}</span
                  >
                }
                @if (end.note) {
                  &ngsp;<span class="note">{{ end.note }}</span>
                }
              </span>
            }
            @if (row.key === picked()) {
              <ion-icon
                class="tick"
                name="checkmark-outline"
                aria-hidden="true"
              />
            }
          </div>
        }
      </div>
    }
  `,
  styleUrl: './pick-list.component.scss',
})
export class PickListComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  public readonly blocks = input.required<readonly PickBlock[]>();
  public readonly label = input.required<string>();
  public readonly picked = input<string>();
  /** Also for the one that is chosen already. */
  public readonly taken = output<string>();

  private readonly keys = computed(() =>
    this.blocks().flatMap(({ rows }) => rows.map(({ key }) => key)),
  );
  protected readonly tabStop = computed(() =>
    radioTabStop(this.keys(), this.picked()),
  );

  public constructor() {
    addIcons({ checkmarkCircleOutline, checkmarkOutline, removeOutline });
  }

  protected press(event: KeyboardEvent, key: string): void {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      this.taken.emit(key);
      return;
    }
    const keys = this.keys();
    const next = radioKeyTarget(event, keys.indexOf(key), keys.length, {
      homeEnd: true,
      // Down the page, left and right keep their meaning in RTL.
      rtl: false,
    });
    if (next !== undefined) {
      event.preventDefault();
      this.host.querySelectorAll<HTMLElement>('.row')[next]?.focus();
    }
  }
}
