type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** What the user can lose: typed text and choices, but not a search box or a button. */
function guardedField(target: EventTarget | null): Field | null {
  if (!(target instanceof Element) || !target.matches('input, textarea, select')) return null;
  const field = target as Field;
  return ['search', 'button', 'submit', 'file'].includes(field.type) ? null : field;
}

function valueOf(field: Field): string {
  return field instanceof HTMLInputElement && ['checkbox', 'radio'].includes(field.type)
    ? String(field.checked)
    : field.value;
}

/**
 * Remembers what each field of a dialog held when the user first reached it, to know whether
 * something they typed would be lost. Typing a word and erasing it again counts as unchanged.
 */
export class TypedFields {
  private readonly initial = new Map<Field, string>();

  /** A field got the focus, or is about to change by a press on it. */
  reached(target: EventTarget | null): void {
    const field = guardedField(target);
    if (!field || this.initial.has(field)) return;
    this.initial.set(field, valueOf(field));
    // The first field gets the focus before ngModel writes its value, in a promise already
    // waiting: read again once it has run. No key press can come in between.
    queueMicrotask(() => this.initial.set(field, valueOf(field)));
  }

  /** True when a reached field holds something else now (also one a wizard step took away). */
  changed(): boolean {
    return [...this.initial].some(([field, value]) => valueOf(field) !== value);
  }
}
