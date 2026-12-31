import type {
  AroundTheForm,
  BrewFormFields,
  Writing,
} from './brew-form-fields';
import { advance } from './fake-clock';
import { notBuilt } from './new-brew-form';
import { typeText } from './type-into';

type Typed = HTMLInputElement | HTMLTextAreaElement;

/** A field as the form shows it. */
interface Box {
  readonly name: string;
  /** What stands in it, a dash for nothing. */
  readonly shown: string;
  /** Undefined where it is chosen, or only read. */
  readonly typed?: Typed;
  /** Opens what it is chosen from; undefined where it is typed. */
  readonly key?: HTMLButtonElement;
  readonly isLocked: boolean;
}

/** How a kind of box says all that. */
const KINDS: Readonly<Record<string, (box: HTMLElement) => Box>> = {
  'app-cell': (box) => {
    const typed = box.querySelector<Typed>('input, textarea') ?? undefined;
    return {
      name: nameIn(box, '.label > span'),
      shown: typed
        ? typed.value || typed.placeholder
        : textIn(box, '.figure .value'),
      typed,
      isLocked: !typed,
    };
  },
  '.bq-pick.box': (box) => ({
    name: nameIn(box, '.bq-pick-label'),
    shown: textIn(box, '.bq-pick-value'),
    key: box as HTMLButtonElement,
    isLocked: box.ariaDisabled === 'true',
  }),
};

/** The names that the tests go by, where a unit stands behind the number and not in its name now. */
const CALLED: Readonly<Record<string, string>> = {
  'Dose (g)': 'Dose',
  'Bean weight (g)': 'Bean weight',
  'Grind Speed (rpm)': 'Grind speed',
  'Total dissolved solids %': 'Total dissolved solids (TDS)',
  'Extraction Yield %': 'Extraction yield',
};

/** The fields of a brew in the form that is built anew: each is typed where it stands. */
export class NewBrewFields implements BrewFormFields {
  /** Whoever builds one of them says here how it is worked. */
  public readonly offered = notBuilt;
  public readonly tick = notBuilt;
  public readonly pickDate = notBuilt;
  public readonly rate = notBuilt;
  public readonly rating = notBuilt;
  public readonly saidRating = notBuilt;
  public readonly machine = notBuilt;
  /** A time that is typed counts as it is left, as any other number does. */
  public readonly giveUpTime = notBuilt;

  public constructor(private readonly around: AroundTheForm) {}

  public names(): Promise<string[]> {
    const asked = Object.entries(CALLED);
    return Promise.resolve(
      this.all().map(
        ({ name }) => asked.find(([, now]) => now === name)?.[0] ?? name,
      ),
    );
  }

  public shown(name: string): Promise<string> {
    return Promise.resolve(this.find(name).shown);
  }

  public empty(name: string): Promise<boolean> {
    const { typed, shown } = this.find(name);
    return Promise.resolve(typed ? typed.value === '' : shown === '–');
  }

  public locked(name: string): Promise<boolean> {
    return Promise.resolve(this.find(name).isLocked);
  }

  public async type(name: string, text: string): Promise<void> {
    typeText(this.typed(name), text);
    await advance();
  }

  public keyboard(name: string): Promise<string> {
    return Promise.resolve(this.typed(name).inputMode);
  }

  public writing(name: string): Promise<Writing> {
    const field = this.typed(name);
    return Promise.resolve({
      capitals: field.autocapitalize || 'sentences',
      corrected: field.getAttribute('autocorrect') !== 'off',
      spellchecked: field.spellcheck,
      grows: field.localName === 'textarea',
    });
  }

  public async choose(name: string, ...chosen: string[]): Promise<void> {
    const { key, isLocked } = this.find(name);
    if (!key || isLocked) {
      throw new Error(`Nothing can be chosen for "${name}"`);
    }
    key.click();
    await advance();
    this.around.chosen(chosen);
    // Another method connects its machine a moment later.
    await advance(200);
  }

  public setTime(name: string, time: string): Promise<void> {
    return this.type(name, time);
  }

  public deleteTime(name: string): Promise<void> {
    return this.type(name, '');
  }

  public async confirmTime(name: string): Promise<void> {
    const field = this.typed(name);
    field.dispatchEvent(new FocusEvent('focus'));
    field.dispatchEvent(new FocusEvent('blur'));
    await advance();
  }

  public async tapTimeTwice(name: string): Promise<void> {
    const field = this.typed(name);
    field.click();
    field.click();
    await advance();
  }

  private typed(name: string): Typed {
    const { typed } = this.find(name);
    if (!typed) {
      throw new Error(`Nobody can type into "${name}"`);
    }
    return typed;
  }

  private find(name: string): Box {
    const boxes = this.all();
    const box = boxes.find((one) => one.name === (CALLED[name] ?? name));
    if (!box) {
      const names = boxes.map((one) => one.name).join(', ');
      throw new Error(`The form has no "${name}", only ${names}`);
    }
    return box;
  }

  private all(): Box[] {
    const kinds = Object.entries(KINDS);
    return [
      ...this.around
        .form()
        .querySelectorAll<HTMLElement>(Object.keys(KINDS).join()),
    ].map((box) => kinds.find(([kind]) => box.matches(kind))[1](box));
  }
}

function textIn(box: HTMLElement, selector: string): string {
  return box.querySelector(selector).textContent.trim();
}

/** Without what says where a long one may break. */
function nameIn(box: HTMLElement, selector: string): string {
  return textIn(box, selector).replace(/\u00ad/g, '');
}
