import { provideTranslateService } from '@ngx-translate/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REGIONS } from '../grandma-game/maps/world/world-regions';
import { RideLoadingComponent } from './ride-loading.component';

describe('RideLoadingComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  });
  afterEach(() => vi.useRealTimers());

  function setup(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(RideLoadingComponent);
    const set = (values: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(values)) fixture.componentRef.setInput(key, value);
      fixture.detectChanges();
    };
    const went = vi.fn();
    fixture.componentInstance.go.subscribe(went);
    set({ region: REGIONS.polder, ...inputs });
    const el = fixture.nativeElement as HTMLElement;
    return { set, went, el, button: () => el.querySelector<HTMLButtonElement>('.go') };
  }

  it('tells how far it is and what it is doing, and lets nobody start before the end', () => {
    const { el, button, went, set } = setup({ progress: { done: 0.42, step: 'world' } });
    expect(el.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe('42');
    expect(el.textContent).toContain('GRANDMA_GAME.LOADING_STEP_WORLD');
    expect(button()?.disabled).toBe(true);
    set({ pedalling: true });
    vi.advanceTimersByTime(10_000);
    expect(went).not.toHaveBeenCalled();
  });

  it('sets off when the rider pedals, once all is there', () => {
    const { went, set, button } = setup({ ready: true });
    expect(button()?.disabled).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(went).not.toHaveBeenCalled();
    set({ pedalling: true });
    expect(went).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(went).toHaveBeenCalledTimes(1);
  });

  it('waits again when the pedals stop before it has set off', () => {
    const { went, set } = setup({ ready: true, pedalling: true });
    vi.advanceTimersByTime(500);
    set({ pedalling: false });
    vi.advanceTimersByTime(10_000);
    expect(went).not.toHaveBeenCalled();
  });

  it('starts nothing for a ride that is on already', () => {
    const { went, button } = setup({ ready: true, pedalling: true, riding: true });
    vi.advanceTimersByTime(10_000);
    expect(went).not.toHaveBeenCalled();
    expect(button()).toBeNull();
  });
});
