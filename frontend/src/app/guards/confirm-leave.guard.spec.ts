import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { ConfirmLeave, confirmLeaveGuard } from './confirm-leave.guard';

function run(component: ConfirmLeave | null) {
  return TestBed.runInInjectionContext(() =>
    confirmLeaveGuard(
      component as ConfirmLeave,
      {} as ActivatedRouteSnapshot,
      {} as RouterStateSnapshot,
      {} as RouterStateSnapshot,
    ),
  );
}

describe('confirmLeaveGuard', () => {
  it('lets the router leave a page that does not implement confirmLeave', () => {
    expect(run(null)).toBe(true);
  });

  it('returns the page answer, including an async (in-app dialog) one', async () => {
    expect(run({ confirmLeave: () => false })).toBe(false);
    await expect(run({ confirmLeave: () => Promise.resolve(true) })).resolves.toBe(true);
  });
});
