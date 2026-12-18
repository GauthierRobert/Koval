import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { RovingRadiosDirective } from './roving-radios.directive';

@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RovingRadiosDirective],
  template: `
    <div role="radiogroup" appRovingRadios>
      @for (option of options; track option) {
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="chosen() === option"
          (click)="chosen.set(option)"
        >
          {{ option }}
        </button>
      }
    </div>
  `,
})
class HostComponent {
  readonly options = ['a', 'b', 'c'];
  readonly chosen = signal('b');
}

function mount() {
  const fixture = TestBed.createComponent(HostComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const radios = () => [...fixture.nativeElement.querySelectorAll('button')] as HTMLElement[];
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };
  return { fixture, radios, press };
}

describe('RovingRadiosDirective', () => {
  it('leaves one Tab stop, on the checked radio', () => {
    const { radios } = mount();
    expect(radios().map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
  });

  it('moves to the next radio and chooses it with the arrow keys, around the ends', () => {
    const { fixture, radios, press } = mount();
    radios()[1].focus();
    const event = press('ArrowRight');
    expect(event.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.chosen()).toBe('c');
    expect(document.activeElement).toBe(radios()[2]);
    expect(radios().map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '-1', '0']);

    press('ArrowDown');
    expect(fixture.componentInstance.chosen()).toBe('a');
    press('ArrowUp');
    expect(fixture.componentInstance.chosen()).toBe('c');
    press('Home');
    expect(fixture.componentInstance.chosen()).toBe('a');
    press('End');
    expect(fixture.componentInstance.chosen()).toBe('c');
  });

  it('keeps the arrow keys from reaching the shortcuts of the page', () => {
    const { radios, press } = mount();
    let reached = false;
    const listener = () => (reached = true);
    document.addEventListener('keydown', listener);
    radios()[1].focus();
    press('ArrowLeft');
    document.removeEventListener('keydown', listener);
    expect(reached).toBe(false);
  });

  it('leaves other keys alone', () => {
    const { fixture, radios, press } = mount();
    radios()[1].focus();
    expect(press('Enter').defaultPrevented).toBe(false);
    expect(fixture.componentInstance.chosen()).toBe('b');
  });
});
