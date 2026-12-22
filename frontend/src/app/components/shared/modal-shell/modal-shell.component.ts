import {
  ApplicationRef,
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
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';
import { ModalStackRef, ModalStackService } from './modal-stack.service';
import { TypedFields } from './typed-fields';
import { SheetDragTracker, sheetDragOffset, shouldDismissSheet } from './sheet-drag';
import { returnFocus } from '../../../utils/return-focus.util';

import { IconComponent } from '../icon/icon.component';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';
/** How the dialog presents on phones (≤ 768px): a bottom sheet, or a full-screen page. */
export type ModalMobileMode = 'sheet' | 'fullscreen';

const PHONE_QUERY = '(max-width: 768px)';
const CLOSE_ANIMATION_MS = 200;

let nextModalId = 0;

/** `'typed'`, `true` / an empty attribute, or `false`. */
function unsavedAttribute(value: unknown): boolean | 'typed' {
  return value === 'typed' ? 'typed' : booleanAttribute(value);
}

/**
 * The one dialog frame of the app. Desktop: centred glass card. Phone: bottom sheet you can
 * swipe down (or a full-screen page for long flows), sticky header and footer, safe-area aware,
 * lifted above the on-screen keyboard. Escape, the backdrop and the phone back button close it.
 *
 * Dialogs with a form set `unsaved`, so nothing typed is lost by a stray tap or a back press:
 *   <app-modal-shell unsaved="typed" …>            the shell watches the fields itself
 *   <app-modal-shell [unsaved]="hasChanges()" …>   you know better (chips, dates, wizard steps)
 * Every way out (✕, Escape, backdrop, swipe, back) then asks "Discard your changes?" first. A
 * Cancel button in the footer must go the same way: `#modal` on the shell, `(click)="modal.dismiss()"`.
 * After a successful save just remove the dialog as usual: nothing is asked.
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
  host: { class: 'modal-shell-host', '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class ModalShellComponent implements OnInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private readonly appRef = inject(ApplicationRef);
  private readonly stack = inject(ModalStackService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly translate = inject(TranslateService);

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

  /** Ask before closing when true, or when a field changed (`'typed'`). See above. */
  readonly unsaved = input(false, { transform: unsavedAttribute });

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
  private readonly typedFields = new TypedFields();
  private asking = false;
  private greyedOut: MutationObserver | null = null;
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
    this.greyedOut?.disconnect();
    this.stackRef?.release();
    this.stackRef = null;
    this.host.nativeElement.remove();
    returnFocus(this.previousFocus, this.document);
  }

  /**
   * Close as the user asked: plays the exit animation, then emits `closed`. Returns false when the
   * dialog stays open: it is busy, or it first asks whether to discard what was typed.
   */
  dismiss(): boolean {
    if (!this.dismissible() || this.asking) return false;
    if (this.closing()) return true;
    // The `unsaved` input follows at the next render: a key pressed right before this one counts.
    this.appRef.tick();
    if (this.hasUnsaved()) {
      void this.askToDiscard();
      return false;
    }
    this.close();
    return true;
  }

  private hasUnsaved(): boolean {
    const unsaved = this.unsaved();
    return unsaved === 'typed' ? this.typedFields.changed() : unsaved;
  }

  private async askToDiscard(): Promise<void> {
    this.asking = true;
    this.dragOffset.set(0);
    const discard = await this.confirmDialog.ask({
      title: this.translate.instant('COMMON.DISCARD_TITLE') as string,
      message: this.translate.instant('COMMON.DISCARD_MESSAGE') as string,
      confirmLabel: this.translate.instant('COMMON.DISCARD') as string,
      cancelLabel: this.translate.instant('COMMON.KEEP_EDITING') as string,
      danger: true,
    });
    this.asking = false;
    if (discard && this.stackRef) this.close();
  }

  private close(): void {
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

  /** Reached before it changes: the focus, or a press on a checkbox, comes first. */
  onFieldReached(event: Event): void {
    this.typedFields.reached(event.target);
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsaved()) event.preventDefault();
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

  /**
   * When the focused element disappears (a step changes, a list re-renders) focus falls back to
   * <body>, outside the trap: bring it back to the dialog.
   */
  onFocusOut(event: FocusEvent): void {
    if (event.relatedTarget) return;
    const left = event.target as HTMLElement;
    setTimeout(() => {
      const active = this.document.activeElement;
      if (this.stackRef?.isTop() && (!active || active === this.document.body)) {
        this.panel().nativeElement.focus({ preventScroll: true });
        if (left.isConnected && left.matches(':disabled')) this.returnWhenEnabled(left);
      }
    });
  }

  /** A button greyed out while it saves gets the focus back, unless it went somewhere meanwhile. */
  private returnWhenEnabled(button: HTMLElement): void {
    this.greyedOut?.disconnect();
    this.greyedOut = new MutationObserver(() => {
      if (button.matches(':disabled')) return;
      this.greyedOut?.disconnect();
      if (this.document.activeElement === this.panel().nativeElement) {
        button.focus({ preventScroll: true });
      }
    });
    this.greyedOut.observe(button, { attributes: true, attributeFilter: ['disabled'] });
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
