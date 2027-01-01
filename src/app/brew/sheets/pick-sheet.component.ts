import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  type Signal,
} from '@angular/core';

import { IonContent, IonSearchbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, archiveOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import { FoldSectionComponent } from '../../../components/ui/fold-section/fold-section.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKeysComponent,
  type SheetKey,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { SEARCH_FROM } from '../../../data/search';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { PickListComponent } from './pick-list.component';
import type { PickBlock, PickView } from './pick-view';

/** The blocks with something of this name, each with all of its rows. */
function found(
  blocks: readonly PickBlock[],
  query: string,
): readonly PickBlock[] {
  const wanted = query.trim().toLocaleLowerCase();
  return blocks.filter(({ head, rows }) =>
    [head?.name ?? '', ...rows.map(({ name }) => name)].some((name) =>
      name.toLocaleLowerCase().includes(wanted),
    ),
  );
}

/**
 * Something that a brew is made with, from the list of it: one tap chooses and closes. At its foot
 * the way to a new one, which is chosen once it is saved.
 */
@Component({
  selector: 'app-pick-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    EmptyStateComponent,
    FoldSectionComponent,
    IonContent,
    IonSearchbar,
    PickListComponent,
    SearchbarNameDirective,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    TranslatePipe,
  ],
  template: `
    @let shown = view()();
    <app-sheet-head [title]="shown.title" (closed)="close()" />
    @if (isSearchable()) {
      <ion-searchbar
        class="bq-search"
        namePlaceholder
        [searchName]="shown.search"
        [debounce]="0"
        [value]="query()"
        (ionInput)="query.set($event.detail.value ?? '')"
      />
    }
    <ion-content>
      <app-sheet-edge />
      @if (blocks().length > 0) {
        <app-pick-list
          [label]="shown.title"
          [blocks]="blocks()"
          [picked]="picked()"
          (taken)="take($event)"
        />
      }
      @if (archive().length > 0) {
        <app-fold-section
          icon="archive-outline"
          [heading]="'TAB_ARCHIVE' | translate"
          [said]="('TAB_ARCHIVE' | translate) + ', ' + archive().length"
          [count]="archive().length"
          [expanded]="isUnfolded()"
          (expandedChange)="isUnfolded.set($event)"
        >
          <app-pick-list
            [label]="'TAB_ARCHIVE' | translate"
            [blocks]="archive()"
            [picked]="picked()"
            (taken)="take($event)"
          />
        </app-fold-section>
      }
      @if (blocks().length + archive().length === 0) {
        <app-empty-state
          [text]="'BREW_PICK.NOTHING' | translate: { query: query().trim() }"
          [live]="true"
        />
      }
      @if (shown.foot) {
        <p>{{ shown.foot }}</p>
      }
      <span #end class="bq-sheet-end"></span>
    </ion-content>
    <app-sheet-keys [keys]="keys()" [below]="end" (pressed)="press($event)" />
  `,
  styles: `
    ion-searchbar {
      flex: none;
    }

    p {
      margin: var(--bq-space-4) var(--bq-gutter) var(--bq-space-2);
      font-size: var(--bq-type-group);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
  `,
})
export class PickSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** As it stands at any moment, also once one was added. */
  public readonly view = input.required<Signal<PickView>>();
  public readonly picked = input<string>();
  /** Opens the form for a new one; resolves to its key, undefined where none was saved. */
  public readonly add = input.required<() => Promise<string | undefined>>();

  /** Does what the view offers with what is chosen; the list stays. */
  public readonly act = input<() => Promise<void>>();

  protected readonly query = signal('');
  /** From the start where the chosen one is in there, and for a search that finds something. */
  protected readonly isUnfolded = linkedSignal(
    () =>
      this.query().trim() !== '' ||
      this.view()().archive.some(({ rows }) =>
        rows.some(({ key }) => key === this.picked()),
      ),
  );
  protected readonly isSearchable = computed(() => {
    const { blocks, archive } = this.view()();
    return blocks.length + archive.length >= SEARCH_FROM;
  });
  protected readonly blocks = computed(() =>
    found(this.view()().blocks, this.query()),
  );
  protected readonly archive = computed(() =>
    found(this.view()().archive, this.query()),
  );
  protected readonly keys = computed<readonly SheetKey<'act' | 'add'>[]>(() => {
    const { act, add } = this.view()();
    return [
      ...(act ? [{ press: 'act' as const, text: act }] : []),
      { press: 'add', text: add, icon: 'add-outline' },
    ];
  });

  public constructor() {
    addIcons({ addOutline, archiveOutline });
    afterNextRender(() =>
      this.host
        .querySelector('.row[aria-checked="true"]')
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  protected async press(key: 'act' | 'add'): Promise<void> {
    if (key === 'add') {
      return this.addNew();
    }
    await this.act()?.();
    // Its key has gone.
    const row =
      this.host.querySelector<HTMLElement>('.row[aria-checked="true"]') ??
      this.host.querySelector<HTMLElement>('app-sheet-keys button');
    row?.focus();
  }

  private async addNew(): Promise<void> {
    const added = await this.add()();
    if (added !== undefined) {
      this.take(added);
    } else {
      this.host.querySelector<HTMLElement>('app-sheet-keys button')?.focus();
    }
  }

  protected take(key: string): void {
    void closeSheet(this.host, key, CHOSEN_ROLE);
  }

  protected close(): void {
    void closeSheet(this.host);
  }
}
