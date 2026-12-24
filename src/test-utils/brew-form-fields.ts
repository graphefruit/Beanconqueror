import { accessibleName } from './accessible-name';
import { advance } from './fake-clock';
import { tap } from './tap';
import { typeInto, typeText } from './type-into';

/** What the fields need of the app around the form. */
export interface AroundTheForm {
  /** The form as it is rendered. */
  form(): HTMLElement;
  /** The dialog a field has opened. */
  dialog(): HTMLElement;
  /** Closes the chooser a field has opened with the entries of these names. */
  chosen(names: readonly string[]): void;
}

/** How a kind of field says its name and shows its value. */
interface FieldKind {
  name(field: HTMLElement): string | Promise<string>;
  shown(field: HTMLElement): string | Promise<string>;
}

/** How a text is typed into a field. */
interface Writing {
  readonly capitals: string;
  readonly corrected: boolean;
  readonly spellchecked: boolean;
  readonly grows: boolean;
}

/** Below the scale: the rating somebody left out on purpose. */
const NO_RATING = -1;
/** What a field without a value shows: a number or a time shows 0, as if that had been entered. */
const NO_VALUE = /^(?:[0:.]*|No vessel)$/;

const TEXT: FieldKind = {
  name: async (field) => {
    const { label } = field as HTMLIonInputElement;
    if (label) {
      return label;
    }
    const { ariaLabel, ariaLabelledByElements } = await inputOf(field);
    const text = ariaLabelledByElements?.[0];
    // The name of an amount has the brew ratio below it.
    const name = text?.querySelector('.field-label') ?? text;
    return ariaLabel ?? name?.textContent.trim() ?? '';
  },
  shown: async (field) => (await inputOf(field)).value,
};

const KINDS: Readonly<Record<string, FieldKind>> = {
  'ion-input': TEXT,
  'ion-textarea': TEXT,
  'ion-select': {
    // Ionic names it "Unit, ml", with what is chosen behind its name.
    name: (field) =>
      (field as HTMLIonSelectElement).label ??
      field.shadowRoot.querySelector('button').ariaLabel.split(', ')[0],
    shown: (field) =>
      field.shadowRoot.querySelector('.select-text:not(.select-placeholder)')
        ?.textContent ?? '',
  },
  'ion-range': {
    name: (field) =>
      field.shadowRoot.querySelector('[role=slider]').ariaLabel ?? '',
    // The number stands above the slider.
    shown: (field) =>
      field
        .closest('ion-item')
        .previousElementSibling.querySelector('ion-badge').textContent,
  },
  'app-vessel-field': {
    name: (field) => field.querySelector('.label').textContent,
    shown: (field) => field.querySelector('.name').textContent,
  },
};

/** "12:00:00", "2:45" or "45", also with milliseconds behind: "0:28.500". */
const TIME = /^(?:(?:(\d+):)?(\d+):)?(\d+)(?:\.(\d{1,3}))?$/;

/**
 * The fields of a brew, filled in and read as a person does it, by the names
 * they have in English. How the form is built is known only here: a form that
 * is built anew brings a class of its own, and the tests stay as they are.
 */
export class BrewFormFields {
  public constructor(private readonly around: AroundTheForm) {}

  /** The names of all fields that are in the form. */
  public async names(): Promise<string[]> {
    return Promise.all(
      this.all().map(async (field) => kindOf(field).name(field)),
    );
  }

  /** What a field shows: its text or time, or the names of what is chosen. */
  public async shown(name: string): Promise<string> {
    const field = await this.find(name);
    return (await kindOf(field).shown(field)).trim();
  }

  /** Nobody gave the field a value. What it shows then is up to the form. */
  public async empty(name: string): Promise<boolean> {
    return NO_VALUE.test(await this.shown(name));
  }

  /** The form has the field, but nobody can change it. */
  public async locked(name: string): Promise<boolean> {
    return isLocked(await this.find(name));
  }

  /** Types a text in place of what the field holds, and leaves the field. */
  public async type(name: string, text: string): Promise<void> {
    typeText(await inputOf(await this.changeable(name)), text);
    await advance();
  }

  /** The keyboard the phone brings up for a field. */
  public async keyboard(name: string): Promise<string> {
    return (await inputOf(await this.find(name))).inputMode;
  }

  /** What the phone does with a text while it is typed, and whether the field grows with it. */
  public async writing(name: string): Promise<Writing> {
    const field = await this.find(name);
    const input = await inputOf(field);
    return {
      capitals: input.autocapitalize,
      corrected: input.getAttribute('autocorrect') !== 'off',
      spellchecked: input.spellcheck,
      grows: (field as HTMLIonTextareaElement).autoGrow === true,
    };
  }

  /** What a field offers to choose from, where it opens no list of stored entries. */
  public async offered(name: string): Promise<string[]> {
    return optionsOf(await this.find(name)).map(accessibleName);
  }

  public async choose(name: string, ...chosen: string[]): Promise<void> {
    const field = await this.changeable(name);
    if (optionsOf(field).length > 0) {
      chooseOption(field as HTMLIonSelectElement, chosen[0]);
    } else {
      (field.querySelector('button') ?? field).click();
      await advance();
      this.around.chosen(chosen);
    }
    // Another preparation connects its machine a moment later.
    await advance(200);
  }

  /** Taps a box, or one of a few options that stand in the form, by its text. */
  public async tick(name: string): Promise<void> {
    const boxes = [
      ...this.around
        .form()
        .querySelectorAll<HTMLElement>('ion-checkbox, ion-radio'),
    ];
    const names = boxes.map(accessibleName);
    if (!names.includes(name)) {
      throw new Error(`There is no box "${name}", only ${names.join(', ')}`);
    }
    boxes[names.indexOf(name)].click();
    await advance();
  }

  /** Enters a time in its dialog and takes it. */
  public async setTime(name: string, time: string): Promise<void> {
    await this.enterTime(name, time);
    await this.closeTime('Choose');
  }

  /** Enters a time in its dialog, but leaves it without taking it. */
  public async giveUpTime(name: string, time: string): Promise<void> {
    await this.enterTime(name, time);
    await this.closeTime('Cancel');
  }

  /** Opens the dialog of a time and takes it as it is. */
  public async confirmTime(name: string): Promise<void> {
    await this.openTime(name);
    await this.closeTime('Choose');
  }

  /** Taps a time twice in a row, as which some phones hand over a single tap. */
  public async tapTimeTwice(name: string): Promise<void> {
    const input = await inputOf(await this.changeable(name));
    input.click();
    input.click();
    await advance();
  }

  public async deleteTime(name: string): Promise<void> {
    await this.openTime(name);
    tap(this.around.dialog(), 'Delete');
    await this.closeTime('Choose');
  }

  /** Picks date and time in the picker of the phone, or closes it without. */
  public async pickDate(name: string, date: Date | undefined): Promise<void> {
    const input = await inputOf(await this.changeable(name));
    const phone = window as { cordova?: object };
    const { cordova } = phone;
    phone.cordova = {
      plugins: {
        DateTimePicker: {
          show: (picker: {
            success(picked: Date): void;
            error(reason: string): void;
          }) => (date ? picker.success(date) : picker.error('cancelled')),
        },
      },
    };
    input.click();
    phone.cordova = cordova;
    await advance(50);
  }

  /** Moves the rating step by step, as with a keyboard; 'none' is below its scale. */
  public async rate(rating: number | 'none'): Promise<void> {
    const range = (await this.changeable('Rating')) as HTMLIonRangeElement;
    const knob = range.shadowRoot.querySelector('[role=slider]');
    const wanted = rating === 'none' ? NO_RATING : rating;
    const value = () => range.value as number;
    const key = value() < wanted ? 'ArrowRight' : 'ArrowLeft';
    while (value() !== wanted) {
      const before = value();
      knob.dispatchEvent(new KeyboardEvent('keydown', { key }));
      const passed = before < wanted !== value() < wanted;
      if (value() === before || (passed && value() !== wanted)) {
        throw new Error(`The scale has no rating of ${rating}`);
      }
    }
    await advance();
  }

  public async rating(): Promise<number | 'none'> {
    const rating = Number(await this.shown('Rating'));
    return rating === NO_RATING ? 'none' : rating;
  }

  /** What a screen reader says for the rating. */
  public async saidRating(): Promise<string> {
    const range = await this.find('Rating');
    return range.shadowRoot.querySelector('[role=slider]').ariaValueText;
  }

  /** What the form says about the machine of the brew; nothing without one. */
  public machine(): string {
    return accessibleName(
      this.around.form().querySelector('brew-brewing-preparation-device'),
    );
  }

  private async enterTime(name: string, time: string): Promise<void> {
    const [, hours, minutes, seconds, fraction] = TIME.exec(time) ?? [];
    await this.openTime(name);
    const parts = {
      Hours: hours,
      Minutes: minutes,
      Seconds: seconds,
      MS: fraction?.padEnd(3, '0'),
    };
    for (const [part, value] of Object.entries(parts)) {
      if (value !== undefined) {
        await typeInto(this.around.dialog(), part, value);
      }
    }
    await advance();
  }

  private async openTime(name: string): Promise<void> {
    (await inputOf(await this.changeable(name))).click();
    await advance();
  }

  private async closeTime(button: 'Choose' | 'Cancel'): Promise<void> {
    tap(this.around.dialog(), button);
    await advance();
  }

  /** The field with this name, which a person can change. */
  private async changeable(name: string): Promise<HTMLElement> {
    const field = await this.find(name);
    if (isLocked(field)) {
      throw new Error(`"${name}" cannot be changed`);
    }
    return field;
  }

  private all(): HTMLElement[] {
    return [
      ...this.around
        .form()
        .querySelectorAll<HTMLElement>(Object.keys(KINDS).join()),
    ];
  }

  private async find(name: string): Promise<HTMLElement> {
    const names = await this.names();
    const field = this.all()[names.indexOf(name)];
    if (!field) {
      throw new Error(`The form has no "${name}", only ${names.join(', ')}`);
    }
    return field;
  }
}

function kindOf(field: HTMLElement): FieldKind {
  return KINDS[field.localName];
}

/** What Ionic renders for a field to type into. */
function inputOf(
  field: HTMLElement,
): Promise<HTMLInputElement | HTMLTextAreaElement> {
  return (
    field as HTMLIonInputElement | HTMLIonTextareaElement
  ).getInputElement();
}

/** By itself or with the row it stands in. */
function isLocked(field: HTMLElement): boolean {
  return (
    (field as HTMLIonInputElement).disabled ||
    field.closest('ion-item')?.disabled === true
  );
}

function optionsOf(field: HTMLElement): HTMLIonSelectOptionElement[] {
  return [...field.querySelectorAll('ion-select-option')];
}

function chooseOption(select: HTMLIonSelectElement, name: string): void {
  const option = optionsOf(select).find(
    (candidate) => accessibleName(candidate) === name,
  );
  if (!option) {
    throw new Error(`"${name}" is not offered`);
  }
  select.value = option.value as unknown;
  select.dispatchEvent(new CustomEvent('ionChange', { bubbles: true }));
}
