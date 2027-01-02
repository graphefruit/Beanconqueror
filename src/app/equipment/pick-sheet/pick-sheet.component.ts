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

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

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
import { announceHits, hitsText } from '../../../services/a11y/announce-hits';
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
      @for (group of groups(); track group.label) {
        @if (group.isHeaded) {
          <h2 class="bq-section-title">{{ group.label }}</h2>
        }
        <app-pick-list
          [label]="group.label"
          [blocks]="group.blocks"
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
          @if (isUnfolded()) {
            <app-pick-list
              [label]="'TAB_ARCHIVE' | translate"
              [blocks]="archive()"
              [picked]="picked()"
              (taken)="take($event)"
            />
          }
        </app-fold-section>
      }
      @if (isSearching() && hits() === 0) {
        <app-empty-state
          [text]="
            shown.nothing?.(query().trim()) ??
            ('BREW_PICK.NOTHING' | translate: { query: query().trim() })
          "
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
    /* Within a chooser, which is the page then. */
    :host(:not(.ion-page)) {
      display: contents;
    }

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
  private readonly translate = inject(TranslateService);

  /** As it stands at any moment, also once one was added. */
  public readonly view = input.required<Signal<PickView>>();
  public readonly picked = input<string>();
  /** Opens the form for a new one; resolves to its key, undefined where none was saved. */
  public readonly add = input.required<() => Promise<string | undefined>>();

  /** Does what the view offers with what is chosen; the list stays. */
  public readonly act = input<() => Promise<void>>();
  /** What the sheet closes with; the key of the row without. */
  public readonly answer = input<(key: string) => unknown>((key) => key);

  protected readonly query = signal('');
  protected readonly isSearching = computed(() => this.query().trim() !== '');
  /** From the start where the chosen one is in there, and for a search that finds something. */
  protected readonly isUnfolded = linkedSignal(
    () =>
      this.isSearching() ||
      this.view()().archive.some(({ rows }) =>
        rows.some(({ key }) => key === this.picked()),
      ),
  );
  protected readonly isSearchable = computed(() => {
    const { recent = [], blocks, archive } = this.view()();
    return recent.length + blocks.length + archive.length >= SEARCH_FROM;
  });
  private readonly found = computed(() => {
    const { recent = [], blocks, archive } = this.view()();
    const query = this.query();
    return {
      recent: found(recent, query),
      blocks: found(blocks, query),
      archive: found(archive, query),
    };
  });
  protected readonly archive = computed(() => this.found().archive);
  protected readonly hits = computed(() => {
    const { recent, blocks, archive } = this.found();
    return recent.length + blocks.length + archive.length;
  });
  /** With a heading each as soon as there are two. */
  protected readonly groups = computed(() => {
    const { recent, blocks } = this.found();
    const { title, none } = this.view()();
    const all = none ? [...blocks, none] : blocks;
    const isHeaded = recent.length > 0 && all.length > 0;
    return [
      { key: 'PREPARATION_FORM_TOOLS_RECENT', blocks: recent },
      { key: 'PREPARATION_FORM_TOOLS_ALL', blocks: all },
    ]
      .filter((group) => group.blocks.length > 0)
      .map((group) => ({
        isHeaded,
        label: isHeaded ? (this.translate.instant(group.key) as string) : title,
        blocks: group.blocks,
      }));
  });
  protected readonly keys = computed<readonly SheetKey<'act' | 'add'>[]>(() => {
    const { act, actSaid, add } = this.view()();
    return [
      ...(act ? [{ press: 'act' as const, text: act, said: actSaid }] : []),
      { press: 'add', text: add, icon: 'add-outline' },
    ];
  });

  public constructor() {
    addIcons({ addOutline, archiveOutline });
    // Where nothing is found the sheet says so itself.
    announceHits(
      () => this.query(),
      () =>
        this.isSearching() && this.hits() > 0
          ? hitsText(this.translate, this.hits())
          : undefined,
    );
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
      this.host
        .querySelector<HTMLElement>('app-sheet-keys button:last-of-type')
        ?.focus();
    }
  }

  protected take(key: string): void {
    void closeSheet(this.host, this.answer()(key), CHOSEN_ROLE);
  }

  protected close(): void {
    void closeSheet(this.host);
  }
}
