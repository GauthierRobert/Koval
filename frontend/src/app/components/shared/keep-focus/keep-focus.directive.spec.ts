import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeepFocusDirective } from './keep-focus.directive';

@Component({
  standalone: true,
  imports: [KeepFocusDirective],
  template: `
    <button id="outside">Outside</button>
    <div id="list" appKeepFocus>
      <p>
        @for (row of rows(); track row) {
          <button [id]="row" [disabled]="busy()">{{ row }}</button>
        }
      </p>
      @if (section()) {
        <button id="next-section">Other section</button>
      }
    </div>
    @if (dialog()) {
      <div role="dialog"><button id="in-dialog">Delete</button></div>
    }
  `,
})
class HostComponent {
  readonly rows = signal(['a', 'b', 'c']);
  readonly busy = signal(false);
  readonly section = signal(false);
  readonly dialog = signal(false);
}

describe('KeepFocusDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const focus = (id: string) => document.getElementById(id)!.focus();
  const focused = () => document.activeElement?.id;
  const settle = () => fixture.whenStable();

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await settle();
  });

  afterEach(() => fixture.nativeElement.remove());

  it('moves to the row that took the place of the removed one', async () => {
    focus('b');
    host.rows.set(['a', 'c']);
    fixture.detectChanges();
    await vi.waitFor(() => expect(focused()).toBe('c'));
  });

  it('stays on the last row when the last one goes, and on the list when nothing is left', async () => {
    focus('c');
    host.rows.set(['a', 'b']);
    fixture.detectChanges();
    await vi.waitFor(() => expect(focused()).toBe('b'));
    host.rows.set([]);
    fixture.detectChanges();
    await vi.waitFor(() => expect(focused()).toBe('list'));
  });

  it('stays in the same part of the page when its last row goes', async () => {
    host.section.set(true);
    fixture.detectChanges();
    focus('c');
    host.rows.set(['a', 'b']);
    fixture.detectChanges();
    await vi.waitFor(() => expect(focused()).toBe('b'));
  });

  it('gives the focus back to a button that was greyed out while saving', async () => {
    focus('b');
    host.busy.set(true);
    fixture.detectChanges();
    (document.activeElement as HTMLElement).blur();
    host.busy.set(false);
    fixture.detectChanges();
    await vi.waitFor(() => expect(focused()).toBe('b'));
  });

  it('comes back after a dialog that removed its opener', async () => {
    focus('a');
    host.dialog.set(true);
    fixture.detectChanges();
    focus('in-dialog');
    host.rows.set(['b', 'c']);
    fixture.detectChanges();
    host.dialog.set(false);
    fixture.detectChanges();
    await vi.waitFor(() => expect(focused()).toBe('b'));
  });

  it('takes over from the frame of the dialog it is in', async () => {
    const frame = fixture.nativeElement as HTMLElement;
    frame.setAttribute('role', 'dialog');
    frame.tabIndex = -1;
    focus('b');
    frame.focus();
    host.rows.set(['a', 'c']);
    fixture.detectChanges();
    await vi.waitFor(() => expect(focused()).toBe('c'));
  });

  it('leaves the focus alone once the user went elsewhere', async () => {
    focus('b');
    focus('outside');
    host.rows.set(['a', 'c']);
    fixture.detectChanges();
    await settle();
    expect(focused()).toBe('outside');
  });

  it('does not reopen what the user closed, like the phone keyboard', async () => {
    focus('b');
    document.getElementById('b')!.blur();
    await new Promise((resolve) => setTimeout(resolve, 20));
    host.rows.set(['a', 'b', 'c', 'new message']);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement).toBe(document.body);
  });
});
