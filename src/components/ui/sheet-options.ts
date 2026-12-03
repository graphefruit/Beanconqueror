import type { ModalOptions } from '@ionic/angular';

/** The one class of every redesigned sheet (_bq-blocks.scss). */
export const SHEET_CLASS = 'bq-sheet';

/**
 * Opens a modal as a sheet as high as its content on phones, and as a
 * centred dialog on tablets (W14), where a sheet would span the whole width.
 */
export function bqSheetOptions(
  tablet: boolean,
): Pick<ModalOptions, 'cssClass' | 'breakpoints' | 'initialBreakpoint'> {
  return tablet
    ? { cssClass: SHEET_CLASS }
    : { cssClass: SHEET_CLASS, breakpoints: [0, 1], initialBreakpoint: 1 };
}
