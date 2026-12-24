/** What the fields need of the app around the form. */
export interface AroundTheForm {
  /** The form as it is rendered. */
  form(): HTMLElement;
  /** Closes the chooser a field has opened with the entries of these names. */
  chosen(names: readonly string[]): void;
}

/** How a text is typed into a field. */
export interface Writing {
  readonly capitals: string;
  readonly corrected: boolean;
  readonly spellchecked: boolean;
  readonly grows: boolean;
}

/**
 * The fields of a brew, filled in and read as a person does it, by the names
 * they have in English. How the form is built is known only to the class behind
 * it: a form that is built anew brings its own, and the tests stay as they are.
 */
export interface BrewFormFields {
  /** The names of all fields that are in the form. */
  names(): Promise<string[]>;
  /** What a field shows: its text or time, or the names of what is chosen. */
  shown(name: string): Promise<string>;
  /** Nobody gave the field a value. What it shows then is up to the form. */
  empty(name: string): Promise<boolean>;
  /** The form has the field, but nobody can change it. */
  locked(name: string): Promise<boolean>;

  /** Types a text in place of what the field holds, and leaves the field. */
  type(name: string, text: string): Promise<void>;
  /** The keyboard the phone brings up for a field. */
  keyboard(name: string): Promise<string>;
  /** What the phone does with a text while it is typed, and whether the field grows with it. */
  writing(name: string): Promise<Writing>;

  /** What a field offers to choose from, where it opens no list of stored entries. */
  offered(name: string): Promise<string[]>;
  choose(name: string, ...chosen: string[]): Promise<void>;
  /** Taps a box, or one of a few options that stand in the form, by its text. */
  tick(name: string): Promise<void>;

  /** Enters a time as "1:02:03", "2:45" or "45", also with milliseconds behind: "0:28.500". */
  setTime(name: string, time: string): Promise<void>;
  /** Enters a time, but leaves it without taking it. */
  giveUpTime(name: string, time: string): Promise<void>;
  /** Opens a time and takes it as it is. */
  confirmTime(name: string): Promise<void>;
  /** Taps a time twice in a row, as which some phones hand over a single tap. */
  tapTimeTwice(name: string): Promise<void>;
  deleteTime(name: string): Promise<void>;
  /** Picks date and time in the picker of the phone, or closes it without. */
  pickDate(name: string, date: Date | undefined): Promise<void>;

  /** Gives the brew a rating of its scale; 'none' is below that. */
  rate(rating: number | 'none'): Promise<void>;
  rating(): Promise<number | 'none'>;
  /** What a screen reader says for the rating. */
  saidRating(): Promise<string>;

  /** What the form says about the machine of the brew; nothing without one. */
  machine(): string;
}
