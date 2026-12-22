import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TakeFocusDirective } from './take-focus.directive';

@Component({
  standalone: true,
  imports: [TakeFocusDirective],
  template: `
    <input id="field" />
    @if (saved()) {
      <p id="saved" appTakeFocus>Saved</p>
    } @else {
      <button id="save">Save</button>
    }
  `,
})
class HostComponent {
  readonly saved = signal(false);
}

describe('TakeFocusDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
  });

  afterEach(() => fixture.nativeElement.remove());

  async function saveFrom(id: string): Promise<string | undefined> {
    document.getElementById(id)!.focus();
    fixture.componentInstance.saved.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    return document.activeElement?.id;
  }

  it('takes over from the button it replaced', async () => {
    expect(await saveFrom('save')).toBe('saved');
  });

  it('leaves a focus that is elsewhere alone', async () => {
    expect(await saveFrom('field')).toBe('field');
  });
});
