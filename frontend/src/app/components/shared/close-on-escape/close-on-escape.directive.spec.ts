import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { CloseOnEscapeDirective } from './close-on-escape.directive';

@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CloseOnEscapeDirective],
  template: `
    @if (outerOpen) {
      <div (appCloseOnEscape)="outerOpen = false"></div>
    }
    @if (innerOpen) {
      <div (appCloseOnEscape)="innerOpen = false"></div>
    }
  `,
})
class HostComponent {
  outerOpen = true;
  innerOpen = true;
}

function pressEscape(): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
}

describe('CloseOnEscapeDirective', () => {
  it('closes only the top-most dialog per Escape press', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const host = fixture.componentInstance;

    pressEscape();
    fixture.detectChanges();
    expect(host.innerOpen).toBe(false);
    expect(host.outerOpen).toBe(true);

    pressEscape();
    fixture.detectChanges();
    expect(host.outerOpen).toBe(false);
  });
});
