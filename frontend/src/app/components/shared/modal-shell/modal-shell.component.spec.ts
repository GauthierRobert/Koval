import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModalShellComponent } from './modal-shell.component';

@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ModalShellComponent],
  template: `
    <div class="page-wrapper">
      @if (open()) {
        <app-modal-shell
          title="Edit goal"
          subtitle="Spring block"
          [dismissible]="!busy()"
          [closeOnBack]="false"
          (closed)="onClosed()"
        >
          <p class="body-text">Body</p>
          <div modal-footer><button class="save">Save</button></div>
        </app-modal-shell>
      }
    </div>
  `,
})
class HostComponent {
  open = signal(true);
  busy = signal(false);
  closedCount = 0;
  onClosed(): void {
    this.closedCount++;
    this.open.set(false);
  }
}

function dialog(): HTMLElement | null {
  return document.querySelector('[role="dialog"]');
}

describe('ModalShellComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders a labelled dialog under <body> with projected body and footer', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();

    const el = dialog()!;
    expect(el).toBeTruthy();
    expect(el.closest('.page-wrapper')).toBeNull();
    expect(el.getAttribute('aria-modal')).toBe('true');
    const labelId = el.getAttribute('aria-labelledby')!;
    expect(document.getElementById(labelId)?.textContent).toContain('Edit goal');
    expect(el.querySelector('.modal-shell-subtitle')?.textContent).toContain('Spring block');
    expect(el.querySelector('.modal-shell-body .body-text')).toBeTruthy();
    expect(el.querySelector('.modal-shell-footer .save')).toBeTruthy();
    fixture.destroy();
    expect(dialog()).toBeNull();
  });

  it('the close button closes after the exit animation', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();

    dialog()!.querySelector<HTMLButtonElement>('.modal-shell-close')!.click();
    expect(fixture.componentInstance.closedCount).toBe(0);
    vi.advanceTimersByTime(250);
    fixture.detectChanges();
    expect(fixture.componentInstance.closedCount).toBe(1);
    expect(dialog()).toBeNull();
  });

  it('closes on a backdrop click but not on a click that started inside the panel', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const backdrop = document.querySelector<HTMLElement>('.modal-shell-backdrop')!;

    // Press inside the panel, release on the backdrop (text selection drag).
    dialog()!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    backdrop.click();
    vi.advanceTimersByTime(250);
    expect(fixture.componentInstance.closedCount).toBe(0);

    backdrop.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    backdrop.click();
    vi.advanceTimersByTime(250);
    expect(fixture.componentInstance.closedCount).toBe(1);
  });

  it('refuses every dismissal while not dismissible', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();

    const close = dialog()!.querySelector<HTMLButtonElement>('.modal-shell-close')!;
    expect(close.disabled).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    vi.advanceTimersByTime(250);
    expect(fixture.componentInstance.closedCount).toBe(0);
    expect(dialog()!.getAttribute('aria-busy')).toBe('true');
    fixture.destroy();
  });
});
