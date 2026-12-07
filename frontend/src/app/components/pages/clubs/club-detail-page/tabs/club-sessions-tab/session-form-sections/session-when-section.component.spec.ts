import { SimpleChange } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { SessionWhenSectionComponent } from './session-when-section.component';
import { formatDuration, sessionSportIcon } from './session-form-format';
import { SessionFormPayload } from '../session-form-mapper';

function whenSection(form: SessionFormPayload, mode: 'once' | 'weekly' = 'once') {
  const c = new SessionWhenSectionComponent();
  c.form = form;
  c.mode = mode;
  c.ngOnChanges({ form: new SimpleChange(undefined, form, true) });
  c.ngOnInit();
  return c;
}

describe('SessionWhenSectionComponent', () => {
  it('writes scheduledAt only once both the day and the time are set', () => {
    const form: SessionFormPayload = { scheduledAt: '' };
    const c = whenSection(form);

    c.pickDay(c.days[2].value);
    expect(form['scheduledAt']).toBe('');

    c.setTime('18:30');
    expect(form['scheduledAt']).toBe(`${c.days[2].value}T18:30`);

    c.setTime('');
    expect(form['scheduledAt']).toBe('');
  });

  it('splits an existing scheduledAt into the date and time fields', () => {
    const c = whenSection({ scheduledAt: '2026-03-14T09:45' });
    expect(c.date).toBe('2026-03-14');
    expect(c.time).toBe('09:45');
    expect(c.selectedDay).toBe('2026-03-14');
  });

  it('offers the next 7 days starting today for a one-off session', () => {
    const c = whenSection({});
    expect(c.days).toHaveLength(7);
    expect(c.days[0].value).toBe(c.todayKey);
  });

  it('sets the weekday and time of a weekly session', () => {
    const form: SessionFormPayload = { dayOfWeek: '', timeOfDay: '' };
    const c = whenSection(form, 'weekly');

    expect(c.days.map((d) => d.value)).toEqual([
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
      'SATURDAY',
      'SUNDAY',
    ]);
    c.pickDay('TUESDAY');
    c.setTime('07:00');
    expect(form['dayOfWeek']).toBe('TUESDAY');
    expect(form['timeOfDay']).toBe('07:00');
    expect(form['scheduledAt']).toBeUndefined();
  });

  it('toggles a duration preset', () => {
    const form: SessionFormPayload = { durationMinutes: '' };
    const c = whenSection(form);

    c.pickDuration(90);
    expect(form['durationMinutes']).toBe(90);
    expect(c.isDuration(90)).toBe(true);

    c.pickDuration(90);
    expect(form['durationMinutes']).toBe('');
  });
});

describe('session form format', () => {
  it('formats durations compactly', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(60)).toBe('1 h');
    expect(formatDuration('90')).toBe('1 h 30');
    expect(formatDuration(125)).toBe('2 h 05');
    expect(formatDuration('')).toBe('');
    expect(formatDuration(null)).toBe('');
  });

  it('maps session sports to a glyph', () => {
    expect(sessionSportIcon('RUNNING')).toBe('RUNNING');
    expect(sessionSportIcon('TRIATHLON')).toBe('BRICK');
    expect(sessionSportIcon('OTHER')).toBe('GYM');
  });
});
