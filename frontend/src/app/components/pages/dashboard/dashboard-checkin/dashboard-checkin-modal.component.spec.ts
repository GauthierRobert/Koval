import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WellnessService } from '../../../../services/wellness.service';
import { DEVICE_MEASURES, SLEEP_HOURS } from './checkin.utils';
import { DashboardCheckinModalComponent } from './dashboard-checkin-modal.component';

describe('DashboardCheckinModalComponent', () => {
  let fixture: ComponentFixture<DashboardCheckinModalComponent>;
  let modal: DashboardCheckinModalComponent;
  const saveEntry = vi.fn();
  const closed = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    saveEntry.mockReturnValue(of({}));
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: WellnessService, useValue: { saveEntry } }],
    });
    fixture = TestBed.createComponent(DashboardCheckinModalComponent);
    modal = fixture.componentInstance;
    modal.closed.subscribe(closed);
    fixture.componentRef.setInput('dateKey', '2026-12-23');
    fixture.detectChanges();
  });

  it('asks for an answer instead of saving an empty day', () => {
    modal.save();
    expect(modal.nothingToSave()).toBe(true);
    expect(saveEntry).not.toHaveBeenCalled();
    modal.toggle('mood', 4);
    expect(modal.nothingToSave()).toBe(false);
    modal.save();
    expect(saveEntry).toHaveBeenCalledExactlyOnceWith('2026-12-23', { mood: 4 });
    expect(closed).toHaveBeenCalledOnce();
  });

  it('unfolds the numbers from a watch when one of them stops the save', () => {
    modal.toggle('mood', 4);
    modal.setNumber(DEVICE_MEASURES[0], '300');
    expect(modal.deviceError()).toBe(false);
    modal.save();
    expect(modal.deviceError()).toBe(true);
    expect(saveEntry).not.toHaveBeenCalled();
  });

  it('keeps the answers and says why when saving fails', () => {
    saveEntry.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    modal.setNumber(SLEEP_HOURS, '7.5');
    modal.save();
    expect(modal.saveError()).toEqual({ status: 503 });
    expect(modal.saving()).toBe(false);
    expect(modal.values().sleepHours).toBe(7.5);
    expect(closed).not.toHaveBeenCalled();
  });

  it('knows whether something would be lost', () => {
    expect(modal.changed()).toBe(false);
    modal.toggle('stress', 2);
    expect(modal.changed()).toBe(true);
  });
});
