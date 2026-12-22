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

  it('is settled only once the step back of a closed dialog has landed', async () => {
    vi.spyOn(history, 'pushState');
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    const ref = service.register({ dismiss: () => {} });
    const state = vi
      .spyOn(history, 'state', 'get')
      .mockReturnValue({ [MODAL_HISTORY_KEY]: ref.id });
    const settled = vi.fn();

    ref.release();
    void service.whenSettled().then(settled);
    await vi.waitFor(() => expect(back).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(settled).not.toHaveBeenCalled();

    state.mockReturnValue(null);
    popTo(null);
    await vi.waitFor(() => expect(settled).toHaveBeenCalled(), { timeout: 200 });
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

  it('a dialog that asks first keeps its history entry', () => {
    const push = vi.spyOn(history, 'pushState');
    const ref = service.register({ dismiss: () => false });
    popTo(null);
    // Back was answered with a question: the entry is there again for the next back press.
    expect(push).toHaveBeenCalledTimes(2);
    ref.release();
  });

  it('leaves the entries of dialogs closed together one by one', () => {
    vi.useFakeTimers();
    vi.spyOn(history, 'pushState');
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    const outer = service.register({ dismiss: () => {} });
    const inner = service.register({ dismiss: () => {} });
    const state = vi.spyOn(history, 'state', 'get');
    state.mockReturnValue({ [MODAL_HISTORY_KEY]: inner.id });
    inner.release();
    outer.release();
    vi.advanceTimersByTime(50);
    expect(back).toHaveBeenCalledTimes(1);

    state.mockReturnValue({ [MODAL_HISTORY_KEY]: outer.id });
    popTo({ [MODAL_HISTORY_KEY]: outer.id });
    vi.advanceTimersByTime(50);
    expect(back).toHaveBeenCalledTimes(2);

    state.mockReturnValue({});
    popTo(null);
    vi.advanceTimersByTime(50);
    expect(back).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('a dialog opened while a closed one leaves the history stays open', () => {
    vi.useFakeTimers();
    const push = vi.spyOn(history, 'pushState');
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    const state = vi.spyOn(history, 'state', 'get');
    const palette = service.register({ dismiss: () => {} });
    state.mockReturnValue({ [MODAL_HISTORY_KEY]: palette.id });
    palette.release();
    vi.advanceTimersByTime(1);
    expect(back).toHaveBeenCalledTimes(1); // under way, not landed

    const dismiss = vi.fn();
    const next = service.register({ dismiss });
    expect(push).toHaveBeenCalledTimes(1);
    state.mockReturnValue({});
    popTo(null);
    vi.advanceTimersByTime(50);
    expect(dismiss).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledTimes(2); // it has its own entry now

    popTo(null);
    expect(dismiss).toHaveBeenCalledTimes(1);
    next.release();
    vi.useRealTimers();
  });

  it('back onto the entry of a dialog closed earlier closes only what was opened after it', () => {
    vi.useFakeTimers();
    vi.spyOn(history, 'pushState');
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    const state = vi.spyOn(history, 'state', 'get').mockReturnValue({});
    const outer = vi.fn();
    const top = vi.fn();
    const outerRef = service.register({ dismiss: outer });
    const gone = service.register({ dismiss: () => {} });
    gone.release();
    const topRef = service.register({ dismiss: top }); // on top of the entry not left yet
    state.mockReturnValue({ [MODAL_HISTORY_KEY]: topRef.id });
    vi.advanceTimersByTime(50);
    expect(back).not.toHaveBeenCalled();

    state.mockReturnValue({ [MODAL_HISTORY_KEY]: gone.id });
    popTo({ [MODAL_HISTORY_KEY]: gone.id });
    expect(top).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    vi.advanceTimersByTime(50);
    expect(back).toHaveBeenCalledTimes(1); // steps over it by itself
    topRef.release();
    outerRef.release();
    vi.useRealTimers();
  });

  describe('a click made while the entry of a closed dialog is being left', () => {
    /** Closes a dialog whose step back is under way, with a link under the pointer. */
    function closeWithStepUnderWay() {
      vi.useFakeTimers();
      vi.spyOn(history, 'pushState');
      vi.spyOn(history, 'back').mockImplementation(() => {});
      const listen = vi.spyOn(document, 'addEventListener');
      const state = vi.spyOn(history, 'state', 'get');
      const ref = service.register({ dismiss: () => {} });
      state.mockReturnValue({ [MODAL_HISTORY_KEY]: ref.id });
      ref.release();
      vi.advanceTimersByTime(1);

      const link = document.body.appendChild(document.createElement('button'));
      const followed = vi.fn();
      link.addEventListener('click', followed);
      // A test cannot make a trusted event: the listener gets what a real click looks like.
      const hold = listen.mock.calls.find(([type]) => type === 'click')![1] as (e: unknown) => void;
      const click = (more: object = {}) => {
        const event = {
          isTrusted: true,
          button: 0,
          target: link,
          preventDefault: vi.fn(),
          stopImmediatePropagation: vi.fn(),
          ...more,
        };
        hold(event);
        return event;
      };
      const land = () => {
        state.mockReturnValue({});
        popTo(null);
        vi.advanceTimersByTime(50);
      };
      return { link, followed, click, land };
    }

    afterEach(() => vi.useRealTimers());

    it('waits for the step to land, then is done once', () => {
      const { link, followed, click, land } = closeWithStepUnderWay();
      expect(click().preventDefault).toHaveBeenCalled();
      expect(followed).not.toHaveBeenCalled();
      land();
      expect(followed).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      expect(followed).toHaveBeenCalledTimes(1);
      link.remove();
    });

    it('is done even when the step never lands', () => {
      const { link, followed, click } = closeWithStepUnderWay();
      click();
      vi.advanceTimersByTime(600);
      expect(followed).toHaveBeenCalledTimes(1);
      link.remove();
    });

    it('leaves alone the clicks of code and those that open another tab', () => {
      const { link, followed, click, land } = closeWithStepUnderWay();
      expect(click({ isTrusted: false }).preventDefault).not.toHaveBeenCalled();
      expect(click({ ctrlKey: true }).preventDefault).not.toHaveBeenCalled();
      link.click();
      expect(followed).toHaveBeenCalledTimes(1);
      land();
      expect(followed).toHaveBeenCalledTimes(1);
      link.remove();
    });
  });
});
