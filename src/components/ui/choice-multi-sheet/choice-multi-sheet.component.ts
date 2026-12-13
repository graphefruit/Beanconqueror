import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonSearchbar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { focusControl } from '../../../app/settings/group/focus-setting';
import { SEARCH_FROM } from '../../../data/search';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { CHOSEN_ROLE } from '../choice-sheet/choice-sheet.component';

/** A value in the sheet; `count` is shown at the end of its row. */
export interface MultiChoiceOption {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
}

/** A section of the sheet under its heading, which may count the chosen values. */
export interface MultiChoiceSection {
  readonly title: string | ((chosen: number) => string);
  readonly options: readonly MultiChoiceOption[];
}

/** What "Done" closes the sheet with: the values chosen, new ones last. */
export interface MultiChoiceResult {
  readonly chosen: string[];
}

/**
 * Several values of a choice as boxes in sections of a sheet (a centred
 * dialog on tablets), with a row to add a new value first. A value may stand
 * in two sections; its boxes go together. "Done" closes the sheet with the
 * chosen values (role `choose`), a typed new one among them, the close
 * button without.
 */
@Component({
  selector: 'app-choice-multi-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SearchbarNameDirective,
    IonButton,
    IonButtons,
    IonCheckbox,
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonList,
    IonSearchbar,
    IonTitle,
    IonToolbar,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="bq-head bq-head--sheet">
        <ion-buttons slot="start">
          <ion-button
            class="close"
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target, undefined, 'cancel')"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{ title() }}</span>
        </ion-title>
        <ion-buttons slot="end">
          <ion-button class="done bq-text" (click)="done($event.target)">{{
            doneLabel()
          }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @if (addLabel()) {
        <ion-list class="bq-rows" inset>
          @if (adding()) {
            <ion-item>
              <ion-input
                #newField
                [label]="addLabel()"
                labelPlacement="stacked"
                [placeholder]="'NAME' | translate"
                [value]="newName()"
                (ionInput)="newName.set($event.detail.value ?? '')"
                (keyup.enter)="add()"
                autocapitalize="sentences"
              />
              <ion-button
                slot="end"
                fill="clear"
                [attr.aria-label]="'ADD' | translate"
                (click)="add()"
              >
                <ion-icon slot="icon-only" name="add" aria-hidden="true" />
              </ion-button>
            </ion-item>
          } @else {
            <ion-item
              #newRow
              button
              detail="false"
              lines="none"
              class="new"
              (click)="startAdding()"
            >
              <ion-icon slot="start" name="add" aria-hidden="true" />
              <span class="bq-action">{{ addLabel() }}</span>
            </ion-item>
          }
        </ion-list>
      }
      @if (searchable()) {
        <ion-searchbar
          class="search bq-field"
          [placeholder]="searchLabel()"
          [searchName]="searchName()"
          [value]="query()"
          (ionInput)="query.set($event.detail.value ?? '')"
        />
        @if (searchText() && shown().length === 0) {
          <p class="none">{{ none()(searchText()) }}</p>
        }
      }
      @for (section of shown(); track $index) {
        @if (section.title) {
          <h2 class="bq-section-title">{{ section.title }}</h2>
        }
        <ion-list class="bq-rows" inset>
          @for (option of section.options; track option.value) {
            <ion-item lines="full">
              <ion-checkbox
                #box
                justify="start"
                label-placement="end"
                [checked]="option.checked"
                (ionChange)="toggle(option.value, $event.detail.checked)"
                ><span class="label">{{ option.label }}</span>
                @if (option.count !== undefined) {
                  <span class="count">{{ option.count }}</span>
                }
              </ion-checkbox>
            </ion-item>
          }
        </ion-list>
      }
    </ion-content>
  `,
  styleUrl: './choice-multi-sheet.component.scss',
})
export class ChoiceMultiSheetComponent {
  public readonly title = input.required<string>();
  public readonly sections = input.required<readonly MultiChoiceSection[]>();
  /** The values chosen when the sheet opens. */
  public readonly chosen = input<readonly string[]>([]);
  /** e.g. "Done". */
  public readonly doneLabel = input.required<string>();
  /** e.g. "New accessory"; without it no value can be added. */
  public readonly addLabel = input('');
  /** Placeholder of the search, e.g. "Search". */
  public readonly searchLabel = input.required<string>();
  /** What a screen reader calls the search, e.g. "Search accessories". */
  public readonly searchName = input.required<string>();
  /** What a search without hits says, e.g. "No accessory for “x”.". */
  public readonly none = input.required<(query: string) => string>();

  // Read as element: the reference alone is the IonInput, without nativeElement.
  private readonly newField = viewChild('newField', {
    read: ElementRef<HTMLElement>,
  });
  private readonly newRow = viewChild('newRow', {
    read: ElementRef<HTMLElement>,
  });
  private readonly boxes = viewChildren('box', {
    read: ElementRef<HTMLElement>,
  });
  /** What takes the focus once a value was added: its row, else "New …". */
  private readonly focusAfterAdd = signal<{ value?: string } | null>(null);
  protected readonly picked = linkedSignal(() => [...this.chosen()]);
  /** Values added here, shown first among the chosen. */
  private readonly added = signal<string[]>([]);
  protected readonly adding = signal(false);
  protected readonly newName = signal('');
  protected readonly query = signal('');

  private readonly all = computed(() => [
    ...new Set([
      ...this.sections().flatMap((section) =>
        section.options.map((option) => option.value),
      ),
      ...this.added(),
    ]),
  ]);
  protected readonly searchable = computed(
    () => this.all().length >= SEARCH_FROM,
  );
  protected readonly searchText = computed(() => this.query().trim());
  protected readonly shown = computed(() => {
    const picked = new Set(this.picked());
    const query = this.searchText().toLocaleLowerCase();
    const sections: MultiChoiceSection[] = [...this.sections()];
    if (this.added().length > 0) {
      const first = sections[0];
      sections[0] = {
        title: first?.title ?? '',
        options: [
          ...(first?.options ?? []),
          ...this.added().map((value) => ({ value, label: value })),
        ],
      };
    }
    return sections
      .map((section) => ({
        title:
          typeof section.title === 'function'
            ? section.title(picked.size)
            : section.title,
        options: section.options
          .filter(
            (option) =>
              query === '' || option.label.toLocaleLowerCase().includes(query),
          )
          .map((option) => ({ ...option, checked: picked.has(option.value) })),
      }))
      .filter((section) => section.options.length > 0);
  });

  public constructor() {
    addIcons({ add, closeOutline });
    // The field for a new value takes the focus once Ionic has rendered it.
    afterRenderEffect(() => {
      const field = this.newField()?.nativeElement;
      if (field) {
        void focusControl(field);
      }
    });
    afterRenderEffect(() => {
      const added = this.focusAfterAdd();
      if (!added) {
        return;
      }
      this.focusAfterAdd.set(null);
      const at = this.shown()
        .flatMap((section) => section.options)
        .findIndex((option) => option.value === added.value);
      const target = this.boxes()[at] ?? this.newRow();
      if (target) {
        void focusControl(target.nativeElement);
      }
    });
  }

  protected toggle(value: string, checked: boolean): void {
    this.picked.update((picked) =>
      checked
        ? [...picked.filter((other) => other !== value), value]
        : picked.filter((other) => other !== value),
    );
  }

  protected startAdding(): void {
    this.adding.set(true);
  }

  /**
   * Adds the typed name and keeps the focus in the sheet: on the row of the
   * name, else (nothing typed, or hidden by the search) on "New …".
   */
  protected add(): void {
    this.focusAfterAdd.set({ value: this.addNew() });
  }

  /**
   * Adds the typed name as chosen; a name already there is only chosen.
   * Returns the value chosen, if any.
   */
  private addNew(): string | undefined {
    const name = this.newName().trim();
    this.newName.set('');
    this.adding.set(false);
    if (name === '') {
      return undefined;
    }
    const known = this.all().find(
      (value) => value.toLocaleLowerCase() === name.toLocaleLowerCase(),
    );
    if (known === undefined) {
      this.added.update((added) => [...added, name]);
    }
    this.toggle(known ?? name, true);
    return known ?? name;
  }

  /** A name typed but not yet added goes along as if added. */
  protected done(from: EventTarget | null): Promise<void> {
    this.addNew();
    const picked = new Set(this.picked());
    return this.close(
      from,
      { chosen: this.all().filter((value) => picked.has(value)) },
      CHOSEN_ROLE,
    );
  }

  /** Closes the sheet the element sits in. */
  protected async close(
    from: EventTarget | null,
    data: MultiChoiceResult | undefined,
    role: string,
  ): Promise<void> {
    await (from as HTMLElement | null)
      ?.closest('ion-modal')
      ?.dismiss(data, role);
  }
}
