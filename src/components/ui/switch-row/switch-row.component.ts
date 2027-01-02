import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

import { IonToggle } from '@ionic/angular';

import { largeTextOfApp } from '../cell-grid/large-text';
import { EitherTextComponent } from '../either-text/either-text.component';

/**
 * A row with a switch in the middle of its name, and what the switch does below both: the
 * switch stays where it is when that text changes, comes or goes. A screen reader hears it
 * with the switch, as its description, and not once more below it. A tap anywhere in the row
 * switches. A place where it is a part of its own sets --switch-row-weight and --switch-row-gap. A place may bring the same name with a part of it marked (`bqName`).
 */
@Component({
  selector: 'app-switch-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonToggle, EitherTextComponent],
  host: { '[class.large]': 'large()', '(click)': 'tapped($event)' },
  template: `
    <ion-toggle
      #toggle
      justify="space-between"
      [checked]="on()"
      [disabled]="busy()"
      (ionChange)="switched.emit($event.detail.checked)"
      ><span class="name" [class.grey]="grey()"
        ><ng-content select="[bqName]">{{ name() }}</ng-content></span
      ></ion-toggle
    >
    @if (hintOff()) {
      <app-either-text
        class="hint"
        aria-hidden="true"
        [text]="hint()"
        [other]="hintOff()"
        [second]="!on()"
      />
    } @else if (hint()) {
      <p class="hint" aria-hidden="true">{{ hint() }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      justify-content: center;
      box-sizing: border-box;
      min-height: var(--bq-row-height);
      padding: var(--bq-space-3) var(--bq-section-pad);
      cursor: pointer;
    }

    /* Its target reaches over the padding of the row. */
    ion-toggle {
      width: 100%;
      margin-block: calc(-1 * var(--bq-space-3));
      padding-block: var(--bq-space-3);

      &::part(label) {
        margin-block: 0;
        margin-inline-end: var(--bq-space-2);
      }
    }

    .name {
      font-size: var(--bq-type-body);
      font-weight: var(--switch-row-weight, 500);
      line-height: var(--bq-leading-subhead);
      color: var(--bq-text-primary);
      /* A short word is never parted, one wider than the row with a hyphen. */
      hyphens: auto;
      hyphenate-limit-chars: 16 3 3;
      -webkit-hyphenate-limit-before: 3;
      -webkit-hyphenate-limit-after: 3;

      &.grey {
        color: var(--bq-text-secondary);
      }
    }

    /* Not below the switch, where it would read as its label. */
    .hint {
      margin: var(--switch-row-gap, var(--bq-space-1)) 0 0;
      padding-inline-end: calc(var(--bq-toggle-width) + var(--bq-space-3));
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    /* A word wider than the row breaks at a syllable, also one of ten letters. */
    :host(.large) .name {
      hyphens: auto;
      hyphenate-limit-chars: auto;
      -webkit-hyphenate-limit-before: 2;
      -webkit-hyphenate-limit-after: 2;
    }

    /* Large words need the width, and stand well below the switch. */
    :host(.large) .hint {
      padding-inline-end: 0;
    }
  `,
})
export class SwitchRowComponent {
  public readonly name = input.required<string>();
  /** What it does, below the name; while it is off `hintOff`, if there is one. */
  public readonly hint = input('');
  public readonly hintOff = input('');
  public readonly on = input.required<boolean>();
  /** What it switches does not show now. */
  public readonly grey = input(false, { transform: booleanAttribute });
  /** Not while the last change is on its way. */
  public readonly busy = input(false);
  public readonly switched = output<boolean>();

  protected readonly large = largeTextOfApp();
  private readonly toggle = viewChild.required<
    unknown,
    ElementRef<HTMLIonToggleElement>
  >('toggle', {
    read: ElementRef,
  });
  private readonly said = computed(() =>
    this.on() ? this.hint() : this.hintOff() || this.hint(),
  );

  public constructor() {
    afterRenderEffect((onCleanup) => {
      const text = this.said();
      const toggle = this.toggle().nativeElement;
      // Ionic takes what is set before it has loaded away from the switch, and gives it to an
      // input nobody hears. It marks the switch once it has loaded.
      const describe = () => {
        const isLoaded = toggle.classList.contains('hydrated');
        if (isLoaded) {
          toggle.setAttribute('aria-description', text);
        }
        return isLoaded;
      };
      if (!describe()) {
        const loading = new MutationObserver(
          () => describe() && loading.disconnect(),
        );
        loading.observe(toggle, { attributeFilter: ['class'] });
        onCleanup(() => loading.disconnect());
      }
    });
  }

  /** The change was not taken: `on` has not changed, so nothing else would set it back. */
  public restore(): void {
    const toggle = this.toggle().nativeElement;
    toggle.checked = this.on();
  }

  /** The switch takes a tap on itself and its name; one beside them is handed to it. */
  protected tapped(event: Event): void {
    const toggle = this.toggle().nativeElement;
    if (!toggle.contains(event.target as Node)) {
      toggle.click();
    }
  }
}
