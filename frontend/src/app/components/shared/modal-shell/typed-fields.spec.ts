import { describe, expect, it } from 'vitest';
import { TypedFields } from './typed-fields';

function input(type: string, value = ''): HTMLInputElement {
  const el = document.createElement('input');
  el.type = type;
  el.value = value;
  return el;
}

describe('TypedFields', () => {
  it('is unchanged until a reached field holds something else, and again once it is undone', () => {
    const fields = new TypedFields();
    const name = input('text', 'Spring');
    fields.reached(name);
    expect(fields.changed()).toBe(false);
    name.value = 'Spring race';
    fields.reached(name);
    expect(fields.changed()).toBe(true);
    name.value = 'Spring';
    expect(fields.changed()).toBe(false);
  });

  it('takes the value ngModel writes just after the focus as the starting one', async () => {
    const fields = new TypedFields();
    const name = input('text');
    void Promise.resolve().then(() => (name.value = 'Morning riders'));
    fields.reached(name);
    await new Promise((done) => setTimeout(done));
    expect(fields.changed()).toBe(false);
    name.value = 'Evening riders';
    expect(fields.changed()).toBe(true);
  });

  it('follows checkboxes and ignores search boxes', () => {
    const fields = new TypedFields();
    const search = input('search');
    const box = input('checkbox');
    fields.reached(search);
    fields.reached(box);
    search.value = 'zone';
    expect(fields.changed()).toBe(false);
    box.checked = true;
    expect(fields.changed()).toBe(true);
  });
});
