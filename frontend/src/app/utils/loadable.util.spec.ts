import { HttpContext } from '@angular/common/http';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { SILENT_ERRORS } from '../interceptors/error.interceptor';
import { Loadable, LoadPhase } from './loadable.util';

describe('Loadable', () => {
  let list: Loadable<string[]>;
  let phases: LoadPhase[];

  beforeEach(() => {
    list = new Loadable<string[]>([]);
    phases = [];
    list.phase$.subscribe((phase) => phases.push(phase));
  });

  function load(key?: string): { answer: Subject<string[]>; context: HttpContext } {
    const answer = new Subject<string[]>();
    let context = new HttpContext();
    list.load((c) => {
      context = c;
      return answer;
    }, key);
    return { answer, context };
  }

  it('tells a failed load from an empty answer, and recovers on the next one', () => {
    load().answer.error(new Error('down'));
    expect(phases).toEqual(['loading', 'failed']);

    load().answer.next(['a']);
    expect(phases).toEqual(['loading', 'failed', 'loading', 'ready']);
    expect(list.value).toEqual(['a']);
  });

  it('keeps what is shown when a refresh fails, and lets the toast say so', () => {
    const first = load();
    expect(first.context.get(SILENT_ERRORS)).toBe(true);
    first.answer.next(['a']);

    const refresh = load();
    expect(refresh.context.get(SILENT_ERRORS)).toBe(false);
    refresh.answer.error(new Error('down'));
    expect(list.value).toEqual(['a']);
    expect(phases).toEqual(['loading', 'ready']);
  });

  it('drops the value of another key at once and ignores its late answer', () => {
    load('c-1').answer.next(['a']);
    const late = load('c-1');
    const other = load('c-2');
    expect(list.value).toEqual([]);
    late.answer.next(['late']);
    expect(list.value).toEqual([]);
    other.answer.next(['b']);
    expect(list.value).toEqual(['b']);
  });

  it('ignores an answer that arrives after a reset', () => {
    const { answer } = load();
    list.reset();
    answer.next(['a']);
    expect(list.value).toEqual([]);
    expect(phases).toEqual(['loading']);
  });
});
