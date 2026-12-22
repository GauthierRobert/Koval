const LIST_HIDDEN_KEY = 'koval.history.listHidden';

/** The activity list is shown unless the user hid it last time. */
export function readListHidden(): boolean {
  try {
    return localStorage.getItem(LIST_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function storeListHidden(hidden: boolean): void {
  try {
    localStorage.setItem(LIST_HIDDEN_KEY, hidden ? '1' : '0');
  } catch {
    /* storage unavailable: kept for this visit only */
  }
}
