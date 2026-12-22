import { TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HistoryFocus } from './history-focus';

const frame = () => vi.advanceTimersToNextFrame();
const focused = () => document.activeElement?.id;

describe('HistoryFocus', () => {
  let phone = true;
  let from = '/history/s2';
  let page: HTMLElement;
  let focus: HistoryFocus;

  beforeEach(() => {
    // The frames of the shared DOM may be stopped by the fake timers of another spec file.
    vi.useFakeTimers();
    phone = true;
    from = '/history/s2';
    page = document.createElement('app-workout-history');
    page.innerHTML = `
      <div class="list">
        <button class="row__main" id="row1" data-session="s1"></button>
        <button class="row__main" id="row2" data-session="s2"></button>
      </div>
      <div class="history-main"></div>`;
    document.body.append(page);
    TestBed.configureTestingModule({
      providers: [
        { provide: BreakpointObserver, useValue: { isMatched: () => phone } },
        {
          provide: Router,
          useValue: {
            currentNavigation: () => null,
            lastSuccessfulNavigation: () => ({
              extractedUrl: '/history',
              previousNavigation: { finalUrl: from },
            }),
          },
        },
      ],
    });
    focus = TestBed.inject(HistoryFocus);
  });

  afterEach(() => {
    page.remove();
    vi.useRealTimers();
  });

  it('waits for the title of the activity that was opened', () => {
    focus.toActivity('s2');
    frame();
    expect(focused()).toBe('');
    page.querySelector('.history-main')!.innerHTML = '<h1 id="title">Easy run</h1>';
    frame();
    frame();
    expect(focused()).toBe('title');
  });

  it('goes back to the row it was opened from, on a phone', () => {
    focus.toActivity('s2');
    focus.arrived();
    frame();
    expect(focused()).toBe('row2');
  });

  it('leaves the focus alone when the list was reached from elsewhere, or beside it', () => {
    from = '/dashboard';
    focus.arrived();
    phone = false;
    from = '/history/s2';
    focus.arrived();
    frame();
    expect(focused()).toBe('');
  });

  it('waits for a row that is still hidden', () => {
    const row = page.querySelector<HTMLButtonElement>('#row1')!;
    row.disabled = true;
    focus.toList();
    frame();
    expect(focused()).toBe('');
    row.disabled = false;
    frame();
    frame();
    expect(focused()).toBe('row1');
  });

  it('goes to the open activity, else to the first row', () => {
    focus.toList();
    frame();
    expect(focused()).toBe('row1');
    page.querySelector('#row2')!.setAttribute('aria-current', 'true');
    focus.toList();
    frame();
    expect(focused()).toBe('row2');
    expect(focus.inList()).toBe(true);
  });
});
