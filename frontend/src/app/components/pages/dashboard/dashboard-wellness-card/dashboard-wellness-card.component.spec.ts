import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { DashboardWellnessCardComponent } from './dashboard-wellness-card.component';
import { DashboardReadinessCardComponent } from '../dashboard-readiness-card/dashboard-readiness-card.component';
import { WellnessService, WellnessTrend } from '../../../../services/wellness.service';

const AVG = {
  entries: 2,
  hrvRmssd: 58,
  restingHr: 49,
  sleepHours: 7.5,
  sleepQuality: 4,
  fatigue: 2.5,
  soreness: null,
  stress: 3,
  mood: 4,
};

const TREND: WellnessTrend = {
  asOf: '2026-12-06',
  latest: { id: 'b', date: '2026-12-06', hrvRmssd: 56, restingHr: 50 },
  last7: AVG,
  last28: { ...AVG, hrvRmssd: 61 },
  hrvBaseline: 60,
  hrvDeviationPct: -6.7,
  restingHrBaseline: 49,
  restingHrDeviation: 1,
  signal: 'GOOD',
  entries: [
    { id: 'a', date: '2026-12-05', hrvRmssd: 60, restingHr: 48 },
    { id: 'b', date: '2026-12-06', hrvRmssd: 56, restingHr: 50 },
  ],
};

describe('DashboardWellnessCardComponent', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DashboardWellnessCardComponent, DashboardReadinessCardComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: WellnessService, useValue: {} },
      ],
    });
  });

  it('shows the 7-day averages and switches to 28 days', () => {
    const fixture = TestBed.createComponent(DashboardWellnessCardComponent);
    fixture.componentRef.setInput('trend', TREND);
    fixture.componentRef.setInput('todayKey', '2026-12-06');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.wc-value')?.textContent).toContain('58');
    expect(el.querySelectorAll('.wc-spark polyline').length).toBeGreaterThan(0);
    expect(el.querySelector('.wc-foot-hint')?.textContent).toContain('WELLNESS.LOGGED_TODAY');

    const buttons = el.querySelectorAll<HTMLButtonElement>('.ui-seg__btn');
    buttons[1].click();
    fixture.detectChanges();
    expect(el.querySelector('.wc-value')?.textContent).toContain('61');
  });

  it('shows the empty state with a log action when nothing is logged', () => {
    const fixture = TestBed.createComponent(DashboardWellnessCardComponent);
    fixture.componentRef.setInput('trend', { ...TREND, latest: null, entries: [] });
    fixture.componentRef.setInput('todayKey', '2026-12-06');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.empty-state')?.textContent).toContain('WELLNESS.EMPTY');
    expect(el.querySelector('.btn-primary')?.textContent).toContain('WELLNESS.LOG_TODAY');
  });

  it('readiness card renders the wellness signal next to the form', () => {
    const fixture = TestBed.createComponent(DashboardReadinessCardComponent);
    fixture.componentRef.setInput('form', {
      ctl: 50,
      atl: 60,
      tsb: -10,
      ctlDelta: 1,
      atlDelta: 2,
      rampPct: 3,
      state: 'productive',
    });
    fixture.componentRef.setInput('wellness', {
      signal: 'CAUTION',
      labelKey: 'WELLNESS.SIGNAL_CAUTION',
      noteKey: 'WELLNESS.NOTE_CAUTION',
      hrvDeviationPct: -9,
      restingHrDeviation: 4,
    });
    fixture.detectChanges();
    const block: HTMLElement | null = fixture.nativeElement.querySelector('.rc-wellness');
    expect(block?.getAttribute('data-signal')).toBe('CAUTION');
    expect(block?.textContent).toContain('-9%');
    expect(block?.textContent).toContain('+4 bpm');
  });
});
