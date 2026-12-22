import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PlanService } from './plan.service';
import { AuthService } from './auth.service';
import { TrainingPlan } from '../models/plan.model';
import { User } from '../models/user.model';

const plan = (id: string, status = 'DRAFT') =>
  ({ id, title: id, status }) as unknown as TrainingPlan;

describe('PlanService', () => {
  let service: PlanService;
  let http: HttpTestingController;
  let user$: BehaviorSubject<User | null>;
  const base = 'http://localhost:8080/api/plans';

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    user$ = new BehaviorSubject<User | null>(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { user$ } },
      ],
    });
    service = TestBed.inject(PlanService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  function seed(plans: TrainingPlan[]) {
    service.loadPlans();
    http.expectOne(base).flush(plans);
  }

  it('loads plans and the active plan once a user signs in', async () => {
    http.expectNone(base);
    user$.next({ id: 'u1' } as User);

    http.expectOne(base).flush([plan('p1')]);
    http.expectOne(`${base}/active`).flush({ planId: 'p1' });

    expect(await firstValueFrom(service.plans$)).toEqual([plan('p1')]);
    expect(await firstValueFrom(service.activePlan$)).toEqual({ planId: 'p1' });
    expect(await firstValueFrom(service.plansStatus$)).toBe('ready');
  });

  it('tells "could not be loaded" from "no plans", and recovers', async () => {
    expect(await firstValueFrom(service.plansStatus$)).toBe('loading');
    service.loadPlans();
    http.expectOne(base).flush(null, { status: 503, statusText: 'x' });
    expect(await firstValueFrom(service.plansStatus$)).toBe('failed');

    service.loadPlans();
    expect(await firstValueFrom(service.plansStatus$)).toBe('loading');
    http.expectOne(base).flush([]);
    expect(await firstValueFrom(service.plansStatus$)).toBe('ready');
  });

  it('keeps the plans on screen when a refresh fails', async () => {
    seed([plan('p1')]);
    service.loadPlans();
    http.expectOne(base).flush(null, { status: 503, statusText: 'x' });
    expect(await firstValueFrom(service.plansStatus$)).toBe('ready');
    expect(await firstValueFrom(service.plans$)).toEqual([plan('p1')]);
  });

  it('says why a plan did not open: gone, or the server did not answer', async () => {
    service.loadPlan('p1');
    http.expectOne(`${base}/p1`).flush(null, { status: 404, statusText: 'x' });
    expect(await firstValueFrom(service.selectedPlanError$)).toBe('gone');

    service.loadPlan('p1');
    expect(await firstValueFrom(service.selectedPlanError$)).toBeNull();
    http.expectOne(`${base}/p1`).flush(null, { status: 503, statusText: 'x' });
    expect(await firstValueFrom(service.selectedPlanError$)).toBe('failed');
  });

  it('treats 204 and errors from /active as no active plan', async () => {
    service.loadActivePlan();
    http.expectOne(`${base}/active`).flush(null, { status: 204, statusText: 'No Content' });
    expect(await firstValueFrom(service.activePlan$)).toBeNull();

    service.loadActivePlan();
    http.expectOne(`${base}/active`).flush(null, { status: 500, statusText: 'x' });
    expect(await firstValueFrom(service.activePlan$)).toBeNull();
  });

  it('clears the previously selected plan while another one loads', async () => {
    service.loadPlan('p1');
    http.expectOne(`${base}/p1`).flush(plan('p1'));
    expect((await firstValueFrom(service.selectedPlan$))?.id).toBe('p1');

    service.loadPlan('p2');
    expect(await firstValueFrom(service.selectedPlan$)).toBeNull();
    expect(await firstValueFrom(service.selectedPlanLoading$)).toBe(true);
    http.expectOne(`${base}/p2`).flush(plan('p2'));
    expect((await firstValueFrom(service.selectedPlan$))?.id).toBe('p2');
    expect(await firstValueFrom(service.selectedPlanLoading$)).toBe(false);
  });

  it('keeps the same plan visible while it is reloaded, and clears loading on error', async () => {
    service.loadPlan('p1');
    http.expectOne(`${base}/p1`).flush(plan('p1'));

    service.loadPlan('p1');
    expect((await firstValueFrom(service.selectedPlan$))?.id).toBe('p1');
    http.expectOne(`${base}/p1`).flush(null, { status: 500, statusText: 'x' });
    expect(await firstValueFrom(service.selectedPlanLoading$)).toBe(false);
  });

  it('prepends a created plan', async () => {
    seed([plan('old')]);
    service.createPlan({ title: 'new' }).subscribe();
    const req = http.expectOne(base);
    expect(req.request.method).toBe('POST');
    req.flush(plan('new'));
    expect((await firstValueFrom(service.plans$)).map((p) => p.id)).toEqual(['new', 'old']);
  });

  it('activates with athleteIds only when some are given, updating list and selection', async () => {
    seed([plan('p1'), plan('p2')]);

    service.activatePlan('p1', '2026-12-07').subscribe();
    const solo = http.expectOne(`${base}/p1/activate`);
    expect(solo.request.body).toEqual({ startDate: '2026-12-07' });
    solo.flush(plan('p1', 'ACTIVE'));

    service.activatePlan('p2', '2026-12-07', []).subscribe();
    expect(http.expectOne(`${base}/p2/activate`).request.body).toEqual({
      startDate: '2026-12-07',
    });

    service.activatePlan('p2', '2026-12-07', ['a1']).subscribe();
    expect(http.expectOne(`${base}/p2/activate`).request.body).toEqual({
      startDate: '2026-12-07',
      athleteIds: ['a1'],
    });

    const plans = await firstValueFrom(service.plans$);
    expect(plans.find((p) => p.id === 'p1')?.status).toBe('ACTIVE');
    expect((await firstValueFrom(service.selectedPlan$))?.id).toBe('p1');
  });

  it('pause / complete / update replace the plan in place', async () => {
    seed([plan('p1')]);
    service.pausePlan('p1').subscribe();
    http.expectOne(`${base}/p1/pause`).flush(plan('p1', 'PAUSED'));
    expect((await firstValueFrom(service.plans$))[0].status).toBe('PAUSED');

    service.completePlan('p1').subscribe();
    http.expectOne(`${base}/p1/complete`).flush(plan('p1', 'COMPLETED'));
    expect((await firstValueFrom(service.plans$))[0].status).toBe('COMPLETED');

    service.updatePlan('p1', { title: 'x' }).subscribe();
    const put = http.expectOne(`${base}/p1`);
    expect(put.request.method).toBe('PUT');
    put.flush({ ...plan('p1'), title: 'x' });
    expect((await firstValueFrom(service.selectedPlan$))?.title).toBe('x');
  });

  it('deleting the selected plan removes it and clears the selection', async () => {
    seed([plan('p1'), plan('p2')]);
    service.loadPlan('p1');
    http.expectOne(`${base}/p1`).flush(plan('p1'));

    service.deletePlan('p1').subscribe();
    http.expectOne(`${base}/p1`).flush(null);

    expect((await firstValueFrom(service.plans$)).map((p) => p.id)).toEqual(['p2']);
    expect(await firstValueFrom(service.selectedPlan$)).toBeNull();
  });

  it('loads progress and analytics into their streams', async () => {
    service.loadFigures('p1');
    http.expectOne(`${base}/p1/progress`).flush({ completionPercent: 40 });
    http.expectOne(`${base}/p1/analytics`).flush({ totalTss: 900 });

    expect(await firstValueFrom(service.progress$)).toEqual({ completionPercent: 40 });
    expect(await firstValueFrom(service.analytics$)).toEqual({ totalTss: 900 });
    expect(await firstValueFrom(service.figuresFailed$)).toBe(false);
  });

  it('flags figures that could not be loaded and keeps the ones already shown', async () => {
    service.loadFigures('p1');
    http.expectOne(`${base}/p1/progress`).flush({ completionPercent: 40 });
    http.expectOne(`${base}/p1/analytics`).flush(null, { status: 503, statusText: 'x' });
    expect(await firstValueFrom(service.figuresFailed$)).toBe(true);
    expect(await firstValueFrom(service.progress$)).toEqual({ completionPercent: 40 });
  });
});
