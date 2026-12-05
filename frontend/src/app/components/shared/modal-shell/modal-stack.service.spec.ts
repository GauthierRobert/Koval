import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MODAL_HISTORY_KEY, ModalStackService } from './modal-stack.service';

function pressEscape(): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
  document.dispatchEvent(event);
  return event;
}

function popTo(state: unknown): void {
  window.dispatchEvent(new PopStateEvent('popstate', { state }));
}

describe('ModalStackService', () => {
  let service: ModalStackService;

  beforeEach(() => {
    service = TestBed.inject(ModalStackService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.classList.remove('modal-open');
  });

  it('Escape dismisses only the top-most dialog', () => {
    const outer = vi.fn();
    const inner = vi.fn();
    service.register({ dismiss: outer, history: false });
    const innerRef = service.register({ dismiss: inner, history: false });

    expect(pressEscape().defaultPrevented).toBe(true);
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();

    innerRef.release();
    pressEscape();
    expect(outer).toHaveBeenCalledTimes(1);
  });

  it('leaves Escape alone when something inside already handled it', () => {
    const dismiss = vi.fn();
    const ref = service.register({ dismiss, history: false });
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    event.preventDefault();
    document.dispatchEvent(event);
    expect(dismiss).not.toHaveBeenCalled();
    ref.release();
  });

  it('respects canDismiss', () => {
    const dismiss = vi.fn();
    const ref = service.register({ dismiss, canDismiss: () => false, history: false });
    pressEscape();
    expect(dismiss).not.toHaveBeenCalled();
    ref.release();
  });

  it('locks page scroll while any dialog is open', () => {
    const a = service.register({ dismiss: () => {}, history: false });
    const b = service.register({ dismiss: () => {}, history: false });
    expect(document.documentElement.classList.contains('modal-open')).toBe(true);
    a.release();
    expect(document.documentElement.classList.contains('modal-open')).toBe(true);
    b.release();
    expect(document.documentElement.classList.contains('modal-open')).toBe(false);
  });

  it('lets lightweight overlays opt out of the scroll lock', () => {
    const ref = service.register({ dismiss: () => {}, history: false, lockScroll: false });
    expect(document.documentElement.classList.contains('modal-open')).toBe(false);
    ref.release();
  });

  it('the back button closes dialogs opened after the entry it lands on', () => {
    const push = vi.spyOn(history, 'pushState');
    const outer = vi.fn();
    const inner = vi.fn();
    const outerRef = service.register({ dismiss: outer });
    const innerRef = service.register({ dismiss: inner });
    expect(push).toHaveBeenCalledTimes(2);

    // Back from the inner entry lands on the outer one.
    popTo({ [MODAL_HISTORY_KEY]: outerRef.id });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    innerRef.release();

    // Back again lands on the page itself.
    popTo(null);
    expect(outer).toHaveBeenCalledTimes(1);
    outerRef.release();
  });

  it('closing from the UI pops its own history entry', async () => {
    vi.spyOn(history, 'pushState');
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    const ref = service.register({ dismiss: () => {} });
    vi.spyOn(history, 'state', 'get').mockReturnValue({ [MODAL_HISTORY_KEY]: ref.id });

    ref.release();
    await new Promise((r) => setTimeout(r));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('adds no history entry for a dialog opened during a navigation (guards)', () => {
    const push = vi.spyOn(history, 'pushState');
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'currentNavigation').mockReturnValue({} as never);
    const ref = service.register({ dismiss: () => {} });
    expect(push).not.toHaveBeenCalled();
    ref.release();
  });

  it('does not go back when a navigation replaced the entry', async () => {
    vi.spyOn(history, 'pushState');
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    const ref = service.register({ dismiss: () => {} });
    vi.spyOn(history, 'state', 'get').mockReturnValue({ navigationId: 7 });

    ref.release();
    await new Promise((r) => setTimeout(r));
    expect(back).not.toHaveBeenCalled();
  });
});
