import { afterEach, describe, expect, it } from 'vitest';
import { firstInvalid } from './focus-invalid.util';

describe('firstInvalid', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('takes the first marked field of the form', () => {
    document.body.innerHTML = `<app-form><input id="ok" /><input id="a" aria-invalid="true" />
      <input id="b" aria-invalid="true" /></app-form>`;
    expect(firstInvalid(document.querySelector('app-form')!)?.id).toBe('a');
  });

  it('finds it in the dialog on top, which hangs on the body', () => {
    document.body.innerHTML = `<app-form></app-form>
      <app-modal-shell><input id="below" aria-invalid="true" /></app-modal-shell>
      <app-modal-shell><input id="top" aria-invalid="true" /></app-modal-shell>`;
    expect(firstInvalid(document.querySelector('app-form')!)?.id).toBe('top');
  });

  it('is null when nothing is wrong', () => {
    document.body.innerHTML = '<app-form><input /></app-form>';
    expect(firstInvalid(document.querySelector('app-form')!)).toBeNull();
  });
});
