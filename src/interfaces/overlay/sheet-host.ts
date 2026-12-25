/** What a sheet says of itself on its host, for whoever cares for what lies below it. */
export interface SheetHost {
  /**
   * It ends at the upper edge of this, which stays in use below it, alone of all that lies
   * behind: the bar of a brew that runs.
   */
  endsAbove?: HTMLElement;
}
