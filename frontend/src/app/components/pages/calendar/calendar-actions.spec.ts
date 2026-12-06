import { describe, expect, it } from 'vitest';
import { ScheduledWorkout } from '../../../services/coach.service';
import { CalendarDragState } from './calendar-actions';

const workout = { id: 'sw-1', trainingId: 't-1', scheduledDate: '2026-12-02' } as ScheduledWorkout;

function dragEvent(mods: { altKey?: boolean; ctrlKey?: boolean } = {}): DragEvent {
  return {
    altKey: false,
    ctrlKey: false,
    ...mods,
    preventDefault: () => undefined,
    dataTransfer: { dropEffect: 'none' },
  } as unknown as DragEvent;
}

describe('CalendarDragState', () => {
  it('moves the workout on a plain drop', () => {
    const drag = new CalendarDragState();
    drag.start(workout);
    expect(drag.drop('2026-12-04', dragEvent())).toEqual({
      type: 'move',
      workout,
      dateKey: '2026-12-04',
    });
    expect(drag.dragged()).toBeNull();
  });

  it('does nothing when dropped back on its own day', () => {
    const drag = new CalendarDragState();
    drag.start(workout);
    expect(drag.drop('2026-12-02', dragEvent())).toBeNull();
  });

  it('copies with Alt or Ctrl held, even onto the same day', () => {
    const drag = new CalendarDragState();
    drag.start(workout);
    expect(drag.drop('2026-12-02', dragEvent({ altKey: true }))).toEqual({
      type: 'duplicate',
      workout,
      dateKey: '2026-12-02',
    });
    drag.start(workout);
    expect(drag.drop('2026-12-05', dragEvent({ ctrlKey: true }))?.type).toBe('duplicate');
  });

  it('shows the copy cursor while a modifier is held', () => {
    const drag = new CalendarDragState();
    drag.start(workout);
    const copy = dragEvent({ altKey: true });
    drag.over('2026-12-03', copy);
    expect(copy.dataTransfer!.dropEffect).toBe('copy');
    const move = dragEvent();
    drag.over('2026-12-03', move);
    expect(move.dataTransfer!.dropEffect).toBe('move');
    expect(drag.overKey()).toBe('2026-12-03');
  });
});
