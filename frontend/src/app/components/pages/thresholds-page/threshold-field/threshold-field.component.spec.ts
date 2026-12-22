import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThresholdFieldComponent } from './threshold-field.component';

describe('ThresholdFieldComponent', () => {
  let emitted: (number | null)[];

  function create(kind: 'number' | 'pace', value: number | null) {
    const fixture = TestBed.createComponent(ThresholdFieldComponent);
    const set = (name: string, v: unknown) => fixture.componentRef.setInput(name, v);
    set('fieldId', 'f');
    set('labelKey', 'Label');
    set('kind', kind);
    set('emitInvalid', true);
    set('value', value);
    emitted = [];
    fixture.componentInstance.valueChange.subscribe((v) => {
      emitted.push(v);
      set('value', v);
    });
    fixture.detectChanges();
    const box = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const type = (text: string) => {
      box.value = text;
      box.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const leave = () => {
      box.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
    };
    return { fixture, box, type, leave, set };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  });

  it('emits numbers as they are typed and rounds them when the field is left', () => {
    const { box, type, leave } = create('number', 70);
    type('70,5');
    leave();
    expect(emitted).toEqual([70.5, 71]);
    expect(box.value).toBe('71');
  });

  it('emits NaN for text that is not a value, and keeps the text', () => {
    const { box, type, leave } = create('number', 280);
    type('-3');
    leave();
    expect(emitted).toEqual([NaN]);
    expect(box.value).toBe('-3');
  });

  it('puts the saved pace back after a wrong one', () => {
    const { fixture, box, type, leave, set } = create('pace', 245);
    type('4:75');
    leave();
    expect(emitted).toEqual([NaN]);
    set('value', 245);
    fixture.detectChanges();
    expect(box.value).toBe('4:05');
  });

  it('on its own, keeps the last good value and checks min and max', () => {
    const { fixture, type, leave, set } = create('number', 280);
    const alert = () => fixture.nativeElement.querySelector('[role="alert"]');
    set('emitInvalid', false);
    set('min', 50);
    set('max', 600);
    type('abc');
    leave();
    expect(emitted).toEqual([]);
    expect(alert().textContent).toContain('NUMBER_INVALID');
    type('9000');
    leave();
    expect(emitted).toEqual([9000]);
    expect(alert().textContent).toContain('OUT_OF_RANGE');
    type('300');
    expect(alert()).toBeNull();
  });

  it('says what is wrong only once the field was left, or on save', () => {
    const { fixture, type, leave, set } = create('number', 280);
    const alert = () => fixture.nativeElement.querySelector('[role="alert"]');
    set('problem', { key: 'WRONG' });
    type('2');
    expect(alert()).toBeNull();
    leave();
    expect(alert().textContent).toContain('WRONG');

    const other = create('number', 280);
    other.set('problem', { key: 'WRONG' });
    other.set('reveal', true);
    other.fixture.detectChanges();
    expect(other.fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
  });
});
