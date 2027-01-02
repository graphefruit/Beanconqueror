import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DrawnSheet } from './drawn-sheets';

interface Closed {
  readonly data?: unknown;
  readonly role?: string;
}

const textOf = (element: Element) =>
  (element.textContent ?? '').replace(/\s+/g, ' ').trim();

/** A chooser of one entry in its sheet, as somebody reads and uses it. */
export class DrawnChooser {
  /** What the sheet closed with; undefined while it is open. */
  public closed?: Closed;
  private readonly sheet: DrawnSheet;

  constructor(component: Type<unknown>, inputs: Record<string, unknown>) {
    this.sheet = new DrawnSheet({ component, componentProps: inputs });
    void (this.sheet.element as unknown as { onWillDismiss(): Promise<Closed> })
      .onWillDismiss()
      .then((closed) => (this.closed = closed));
  }

  public static async open(
    component: Type<unknown>,
    inputs: Record<string, unknown> = {},
  ): Promise<DrawnChooser> {
    const chooser = new DrawnChooser(component, inputs);
    await chooser.drawn();
    return chooser;
  }

  public async drawn(): Promise<void> {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  }

  public find(selector: string): HTMLElement {
    return this.sheet.find(selector);
  }

  public texts(selector: string): string[] {
    return this.sheet.all(selector).map(textOf);
  }

  public get rows(): HTMLElement[] {
    return this.sheet.all('[role="radio"]');
  }

  public get names(): string[] {
    return this.rows.map((row) => textOf(row.querySelector('.name')));
  }

  public row(name: string): HTMLElement {
    const found = this.rows.find(
      (row) => textOf(row.querySelector('.name')) === name,
    );
    if (!found) {
      throw new Error(`There is no row ${name}`);
    }
    return found;
  }

  public get checked(): string[] {
    return this.rows
      .filter((row) => row.ariaChecked === 'true')
      .map((row) => textOf(row.querySelector('.name')));
  }

  public async tap(row: string): Promise<void> {
    this.row(row).click();
    await this.drawn();
  }

  public async press(words: string): Promise<void> {
    this.sheet.tap(words);
    await this.drawn();
  }

  public async search(value: string): Promise<void> {
    this.find('ion-searchbar').dispatchEvent(
      new CustomEvent('ionInput', { detail: { value } }),
    );
    await this.drawn();
  }

  public remove(): void {
    this.sheet.remove();
  }
}
