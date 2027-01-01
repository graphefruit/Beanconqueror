import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { GroupHeadComponent } from '../group-head/group-head.component';
import { ThumbComponent } from '../thumb/thumb.component';

/** A type as a tile: its picture over its name, a machine with how it is reached. */
export interface TypeTile {
  readonly value: string;
  /** May hold soft hyphens where a long word is to break. */
  readonly name: string;
  /** e.g. "Machine · Wi-Fi". */
  readonly sub?: string;
  readonly icon: string;
  /** Shown in place of the icon, e.g. the photo of a machine. */
  readonly image?: string;
}

/** A group of the grid under its heading. */
export interface TypeGridGroup {
  readonly title: string;
  /** The heading said with how many types there are. */
  readonly said: string;
  readonly tiles: readonly TypeTile[];
}

/**
 * The types of something as tiles with their pictures, in groups under
 * headings: two or three columns, six on a tablet; one with large text, the picture
 * beside the name. A tile is a button named by
 * its type (and how a machine is reached); with `selected` set each tile
 * says whether it is the chosen one (Change type).
 */
@Component({
  selector: 'app-type-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GroupHeadComponent, ThumbComponent],
  template: `
    @for (group of shown(); track group.title) {
      <app-group-head
        strong
        [label]="group.title"
        [count]="group.tiles.length"
        [say]="group.said"
      />
      <div class="grid" role="group" [attr.aria-label]="group.title">
        @for (tile of group.tiles; track tile.value) {
          <button
            type="button"
            class="tile"
            [attr.aria-label]="tile.say"
            [attr.aria-pressed]="tile.pressed"
            (click)="chosen.emit(tile.value)"
          >
            <app-thumb
              class="picture"
              fill
              lazy
              [icon]="tile.icon"
              [image]="tile.image"
            />
            <span class="text" aria-hidden="true">
              <span class="name">{{ tile.name }}</span>
              @if (tile.sub) {
                <span class="sub">{{ tile.sub }}</span>
              }
            </span>
            @if (tile.pressed === 'true') {
              <span class="tick" aria-hidden="true">
                <svg viewBox="0 0 24 24" focusable="false">
                  <path d="M5 12.5l4.5 4.5L19 7" />
                </svg>
              </span>
            }
          </button>
        }
      </div>
    }
  `,
  styleUrl: './type-grid.component.scss',
})
export class TypeGridComponent {
  public readonly groups = input.required<readonly TypeGridGroup[]>();
  /** The chosen type; unset when a type is chosen anew. */
  public readonly selected = input<string | undefined>(undefined);
  /** A tile was tapped. */
  public readonly chosen = output<string>();

  protected readonly shown = computed(() => {
    const selected = this.selected();
    return this.groups().map((group) => ({
      title: group.title,
      said: group.said,
      tiles: group.tiles.map((tile) => ({
        ...tile,
        say: [
          tile.name.replace(/\u00ad/g, ''),
          ...(tile.sub?.split(' · ') ?? []),
        ].join(', '),
        pressed:
          selected === undefined ? null : String(tile.value === selected),
      })),
    }));
  });
}
