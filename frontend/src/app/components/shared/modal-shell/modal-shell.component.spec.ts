import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstValueFrom } from 'rxjs';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';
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
          [unsaved]="unsaved()"
          (closed)="onClosed()"
        >
          <p class="body-text">Body</p>
          <input class="name" value="Spring" />
          <div modal-footer><button class="save" [disabled]="busy()">Save</button></div>
        </app-modal-shell>
      }
    </div>
  `,
})
class HostComponent {
  open = signal(true);
  busy = signal(false);
  unsaved = signal<boolean | 'typed'>(false);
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

  it('gives the focus back to a button that was greyed out while saving', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const save = dialog()!.querySelector<HTMLButtonElement>('.save')!;
    save.focus();

    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    // Browsers blur a focused button that becomes disabled; jsdom has to be told.
    save.blur();
    save.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(1);
    expect(document.activeElement).toBe(dialog());

    fixture.componentInstance.busy.set(false);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(1);
    expect(document.activeElement).toBe(save);
    fixture.destroy();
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

  describe('unsaved', () => {
    async function setup(unsaved: boolean | 'typed') {
      const fixture = TestBed.createComponent(HostComponent);
      fixture.componentInstance.unsaved.set(unsaved);
      fixture.detectChanges();
      const confirm = TestBed.inject(ConfirmDialogService);
      const close = (): void =>
        dialog()!.querySelector<HTMLButtonElement>('.modal-shell-close')!.click();
      return { fixture, confirm, close };
    }

    it('asks before closing, once, and stays open on "Keep editing"', async () => {
      const { fixture, confirm, close } = await setup(true);
      close();
      close();
      expect(await firstValueFrom(confirm.current$)).toBeTruthy();
      confirm.answer(false);
      await vi.advanceTimersByTimeAsync(300);
      expect(await firstValueFrom(confirm.current$)).toBeNull();
      expect(fixture.componentInstance.closedCount).toBe(0);

      close();
      confirm.answer(true);
      await vi.advanceTimersByTimeAsync(300);
      expect(fixture.componentInstance.closedCount).toBe(1);
      fixture.destroy();
    });

    it("'typed' asks only when a field changed", async () => {
      const { fixture, confirm, close } = await setup('typed');
      const field = dialog()!.querySelector<HTMLInputElement>('.name')!;
      field.dispatchEvent(new Event('focusin', { bubbles: true }));
      await Promise.resolve(); // a key press is always a later task than the focus
      field.value = 'Summer';
      close();
      expect(await firstValueFrom(confirm.current$)).toBeTruthy();
      confirm.answer(false);
      await vi.advanceTimersByTimeAsync(0);
      field.value = 'Spring';
      close();
      expect(await firstValueFrom(confirm.current$)).toBeNull();
      await vi.advanceTimersByTimeAsync(300);
      expect(fixture.componentInstance.closedCount).toBe(1);
      fixture.destroy();
    });
  });
});
