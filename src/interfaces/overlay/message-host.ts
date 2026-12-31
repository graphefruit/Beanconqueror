/** What a message says of itself on its host, for whoever keeps the focus in a dialog. */
export interface MessageHost {
  /** Its keys stay in use beside the dialog that it lies over: "Undo" of something done there. */
  isInReach?: boolean;
}
