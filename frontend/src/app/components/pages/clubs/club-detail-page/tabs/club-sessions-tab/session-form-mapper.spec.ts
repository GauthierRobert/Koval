import { describe, expect, it } from 'vitest';
import {
  ClubTrainingSession,
  RecurringSessionTemplate,
} from '../../../../../../services/club.service';
import { initialSessionForm, toRecurringSessionDto, toSessionDto } from './session-form-mapper';

const session = {
  id: 's1',
  title: 'Tuesday run',
  sport: 'RUNNING',
  scheduledAt: '2030-05-07T18:30:00',
  linkedTrainingId: 't1',
  recurringTemplateId: 'tpl',
} as ClubTrainingSession;
const template = {
  id: 'tpl',
  title: 'Weekly run',
  sport: 'RUNNING',
  dayOfWeek: 'TUESDAY',
  timeOfDay: '18:30:00',
  endDate: '2030-12-31',
  durationMinutes: 60,
  linkedTrainingId: 't1',
} as RecurringSessionTemplate;

describe('session form mapping', () => {
  it('saving a series untouched keeps its end date, duration and workout', () => {
    const dto = toRecurringSessionDto(initialSessionForm('weekly', session, template));
    expect(dto).toMatchObject({
      title: 'Weekly run',
      dayOfWeek: 'TUESDAY',
      timeOfDay: '18:30',
      endDate: '2030-12-31',
      durationMinutes: 60,
      linkedTrainingId: 't1',
    });
  });

  it('saving a session untouched keeps its date, workout and category', () => {
    const dto = toSessionDto(initialSessionForm('once', session, null), 'OPEN');
    expect(dto).toMatchObject({
      category: 'OPEN',
      scheduledAt: '2030-05-07T18:30',
      linkedTrainingId: 't1',
    });
  });

  it('starts empty for a new session', () => {
    const form = initialSessionForm('once', null, null);
    expect(form).toMatchObject({ title: '', sport: 'CYCLING', scheduledAt: '' });
  });
});
