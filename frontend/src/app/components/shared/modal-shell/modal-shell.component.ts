import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  OnDestroy,
  OnInit,
  ViewEncapsulation,
  afterNextRender,
  booleanAttribute,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalStackRef, ModalStackService } from './modal-stack.service';
import { SheetDragTracker, sheetDragOffset, shouldDismissSheet } from './sheet-drag';

import { IconComponent } from '../icon/icon.component';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';
/** How the dialog presents on phones (≤ 768px): a bottom sheet, or a full-screen page. */
export type ModalMobileMode = 'sheet' | 'fullscreen';

const PHONE_QUERY = '(max-width: 768px)';
const CLOSE_ANIMATION_MS = 200;

let nextModalId = 0;

/**
 * The one dialog frame of the app. Desktop: centred glass card. Phone: bottom sheet you can
 * swipe down (or a full-screen page for long flows), sticky header and footer, safe-area aware,
 * lifted above the on-screen keyboard. Escape, the backdrop and the phone back button close it.
 *
 * Content slots: default (scrolling body), `[modal-header]` (sticky under the title: tabs,
 * meta), `[modal-header-actions]` (next to the close button), `[modal-footer]` (sticky actions).
 */
@Component({
  selector: 'app-modal-shell',
  standalone: true,
  imports: [IconComponent, A11yModule, TranslatePipe],
  templateUrl: './modal-shell.component.html',
  styleUrl: './modal-shell.component.css',
  // Styles are prefixed `modal-shell-*` and must reach projected footer buttons.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'modal-shell-host' },
})
export class ModalShellComponent implements OnInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private readonly stack = inject(ModalStackService);
  private readonly destroyRef = inject(DestroyRef);

  readonly title = input('');
  readonly subtitle = input('');
  /** Accessible name when the dialog has no visible title. */
  readonly ariaLabel = input('');
  readonly size = input<ModalSize>('md');
  readonly mobile = input<ModalMobileMode>('sheet');
  readonly closeOnBackdrop = input(true, { transform: booleanAttribute });
  readonly showCloseButton = input(true, { transform: booleanAttribute });
  /** False blocks every dismissal (close button, Escape, backdrop, swipe, back) — e.g. while saving. */
  readonly dismissible = input(true, { transform: booleanAttribute });
  /** Remove body padding for edge-to-edge content (lists, charts, maps). */
  readonly flush = input(false, { transform: booleanAttribute });
  /** `alertdialog` for confirmations that interrupt the user. */
  readonly role = input<'dialog' | 'alertdialog'>('dialog');
  /** Push a history entry so the back button closes the dialog. */
  readonly closeOnBack = input(true, { transform: booleanAttribute });

  readonly closed = output<void>();

  readonly titleId = `modal-shell-title-${++nextModalId}`;
  readonly closing = signal(false);
  readonly dragging = signal(false);
  readonly dragOffset = signal(0);
  readonly keyboardInset = signal(0);

  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  private stackRef: ModalStackRef | null = null;
  private previousFocus: HTMLElement | null = null;
  private backdropPointerDown = false;
  private drag: { tracker: SheetDragTracker; pointerId: number } | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    afterNextRender(() => this.captureFocus());
    this.watchKeyboard();
  }

  ngOnInit(): void {
    // Live under <body> so no transformed / blurred ancestor can trap `position: fixed`.
    this.document.body.appendChild(this.host.nativeElement);
    this.previousFocus = this.document.activeElement as HTMLElement | null;
    this.stackRef = this.stack.register({
      dismiss: () => this.dismiss(),
      canDismiss: () => this.dismissible(),
      history: this.closeOnBack(),
    });
  }

  ngOnDestroy(): void {
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.stackRef?.release();
    this.host.nativeElement.remove();
    this.restoreFocus();
  }

  /** Close as the user asked: plays the exit animation, then emits `closed`. */
  dismiss(): void {
    if (!this.dismissible() || this.closing()) return;
    if (this.prefersReducedMotion()) {
      this.closed.emit();
      return;
    }
    this.closing.set(true);
    this.closeTimer = setTimeout(() => {
      this.closeTimer = null;
      this.closed.emit();
      // The parent may keep us open (e.g. it refused); be usable again.
      this.closing.set(false);
      this.dragOffset.set(0);
    }, CLOSE_ANIMATION_MS);
  }

  onBackdropPointerDown(event: PointerEvent): void {
    this.backdropPointerDown = event.target === event.currentTarget;
  }

  onBackdropClick(event: MouseEvent): void {
    // Only a press that started AND ended on the backdrop closes (not a text-selection drag).
    const startedHere = this.backdropPointerDown;
    this.backdropPointerDown = false;
    if (event.target !== event.currentTarget || !startedHere) return;
    if (this.closeOnBackdrop()) this.dismiss();
  }

  // ── Swipe down to dismiss (phone sheet) ───────────────────────

  onDragStart(event: PointerEvent): void {
    if (!this.canDrag() || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button, a, input, select, textarea, [role="tab"]')) {
      return;
    }
    this.drag = {
      tracker: new SheetDragTracker(event.clientY, event.timeStamp),
      pointerId: event.pointerId,
    };
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    this.dragging.set(true);
  }

  onDragMove(event: PointerEvent): void {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const delta = this.drag.tracker.move(event.clientY, event.timeStamp);
    this.dragOffset.set(sheetDragOffset(delta));
  }

  onDragEnd(event: PointerEvent): void {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const delta = this.drag.tracker.move(event.clientY, event.timeStamp);
    const velocity = this.drag.tracker.velocity();
    this.drag = null;
    this.dragging.set(false);
    const height = this.panel().nativeElement.offsetHeight;
    if (event.type !== 'pointercancel' && shouldDismissSheet(delta, velocity, height)) {
      this.dismiss();
    } else {
      this.dragOffset.set(0);
    }
  }

  private canDrag(): boolean {
    return this.mobile() === 'sheet' && this.dismissible() && this.isPhone();
  }

  // ── Focus ──────────────────────────────────────────────────────

  private captureFocus(): void {
    const panel = this.panel().nativeElement;
    const initial = panel.querySelector<HTMLElement>('[cdkFocusInitial], [cdkfocusinitial]');
    // On touch screens never auto-focus a field: it would pop the keyboard over the sheet.
    if (initial && !this.isCoarsePointer()) {
      initial.focus();
    } else {
      panel.focus({ preventScroll: true });
    }
  }

  private restoreFocus(): void {
    const el = this.previousFocus;
    if (el && el.isConnected && typeof el.focus === 'function') el.focus({ preventScroll: true });
  }

  /**
   * When the focused element disappears (a step changes, a list re-renders) focus falls back to
   * <body>, outside the trap: bring it back to the dialog.
   */
  onFocusOut(event: FocusEvent): void {
    if (event.relatedTarget) return;
    setTimeout(() => {
      const active = this.document.activeElement;
      if (this.stackRef?.isTop() && (!active || active === this.document.body)) {
        this.panel().nativeElement.focus({ preventScroll: true });
      }
    });
  }

  // ── On-screen keyboard ─────────────────────────────────────────

  /** Lift the sheet above the virtual keyboard so the focused field and footer stay visible. */
  private watchKeyboard(): void {
    const win = this.document.defaultView;
    const vv = win?.visualViewport;
    if (!win || !vv) return;
    const update = (): void => {
      const inset = Math.max(0, win.innerHeight - vv.height - vv.offsetTop);
      // Ignore tiny differences (browser chrome collapsing).
      const next = inset > 80 ? Math.round(inset) : 0;
      if (next !== this.keyboardInset()) this.zone.run(() => this.keyboardInset.set(next));
    };
    this.zone.runOutsideAngular(() => {
      vv.addEventListener('resize', update);
      vv.addEventListener('scroll', update);
    });
    this.destroyRef.onDestroy(() => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    });
  }

  // ── Environment ────────────────────────────────────────────────

  private isPhone(): boolean {
    return !!this.document.defaultView?.matchMedia?.(PHONE_QUERY).matches;
  }

  private isCoarsePointer(): boolean {
    return !!this.document.defaultView?.matchMedia?.('(pointer: coarse)').matches;
  }

  private prefersReducedMotion(): boolean {
    return !!this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  }
}
