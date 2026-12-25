import { NgTemplateOutlet } from '@angular/common';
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

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, warningOutline } from 'ionicons/icons';

import { refitOnResize } from '../../../classes/angular/refit-on-resize';
import type { Sentence } from '../../../interfaces/i18n/sentence';
import { fitLine } from '../../ui/brew-bar/fit-line';
import { SentenceComponent } from '../../ui/sentence/sentence.component';

/**
 * Where a key with › leads: to a sheet over the page, which a screen reader is told, or to
 * another page. One outside the app is named in what the key is `said` as: "View on
 * Visualizer, opens the browser".
 */
export type NoteDestination = 'sheet' | 'page';

/** What can be done about a line, a key at its end. */
export interface NoteAction<P extends string = string> {
  /** Told by `acted`. */
  readonly press: P;
  readonly text: string;
  /** With what it acts on, for a screen reader: "Try again, pressure sensor". */
  readonly said?: string;
  /** A sign in the place of the text, which names it then. */
  readonly icon?: string;
  /** What the line is there for, e.g. "Take over": a pill instead of a word. */
  readonly isMain?: boolean;
  readonly opens?: NoteDestination;
  /** Not now, e.g. while it is tried. It keeps its place and its focus. */
  readonly isBlocked?: boolean;
}

function lookOf({ icon, isMain }: NoteAction): string {
  if (icon) {
    return 'only-sign';
  }
  return isMain ? 'bq-outline-pill bq-outline-pill-key' : 'word bq-textlink';
}

/**
 * One thing that somebody has to know, in a line of a card: what has changed, what is
 * missing, what is not saved yet. Below it quietly what that means, at the end up to two
 * keys, which move below where they leave the words too little room. The card gives it
 * its sides and the line to its neighbour.
 *
 * All that it says stands there in words: a sign or a colour is only added to it. It
 * announces nothing, the page does that when something happens.
 */
@Component({
  selector: 'app-note-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, NgTemplateOutlet, SentenceComponent],
  host: {
    '[class.plain]': 'tone() === "plain"',
    '[class.quiet]': 'tone() === "quiet"',
    '[class.warn]': 'warn()',
    '[class.signed]': 'sign() !== ""',
    '[class.inverted]': 'inverted()',
    '[class.fitted]': 'shorter().length > 0',
  },
  templateUrl: './note-line.component.html',
  styleUrl: './note-line.component.scss',
})
export class NoteLineComponent<P extends string = string> {
  /** What it says; without it the line is its keys alone. */
  public readonly text = input<Sentence>('');
  /** The same in ever fewer words, up to twice: the first that has room is seen. */
  public readonly shorter = input<readonly Sentence[]>([]);
  /** What it means, or what helps. */
  public readonly more = input<Sentence>('');
  /** 'plain' for an offer or a hint, 'quiet' for what goes on by itself, e.g. an upload. */
  public readonly tone = input<'strong' | 'plain' | 'quiet'>('strong');
  /** Something is wrong: with the sign of a warning. */
  public readonly warn = input(false);
  /** Another sign before it; none when empty. */
  public readonly icon = input('');
  /** The words lead on, e.g. to what has changed: they are a key themselves, with ›. */
  public readonly opens = input<NoteDestination>();
  /** A message over the page, e.g. above the bar of a form: it brings its ground along. */
  public readonly inverted = input(false, { transform: booleanAttribute });
  public readonly actions = input<readonly NoteAction<P>[]>([]);
  /** A key at the end was pressed. */
  public readonly acted = output<P>();
  /** The words were tapped. */
  public readonly opened = output();

  protected readonly texts = computed(() => [this.text(), ...this.shorter()]);
  private readonly room = viewChild<ElementRef<HTMLElement>>('room');

  protected readonly sign = computed(() =>
    this.warn() ? 'warning-outline' : this.icon(),
  );

  protected readonly keys = computed(() =>
    this.actions().map((action) => ({ ...action, look: lookOf(action) })),
  );

  public constructor() {
    addIcons({ chevronForwardOutline, warningOutline });
    afterRenderEffect(() => {
      this.texts();
      this.fit();
    });
    refitOnResize(this.room, () => this.fit());
  }

  /** In one line as long as any of its texts fits there. */
  private fit(): void {
    const line = this.room()?.nativeElement;
    if (line && this.shorter().length > 0) {
      const steps = this.shorter().map((_, at) => `shorter-${at + 1}`);
      fitLine(line, line, [...steps, 'wraps']);
    }
  }

  protected act({ press, isBlocked }: NoteAction<P>): void {
    if (!isBlocked) {
      this.acted.emit(press);
    }
  }
}
