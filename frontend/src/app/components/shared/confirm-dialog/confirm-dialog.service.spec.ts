import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { firstValueFrom } from 'rxjs';
import { ConfirmDialogService } from './confirm-dialog.service';

describe('ConfirmDialogService', () => {
  it('resolves with the answer and shows queued requests one at a time', async () => {
    const service = TestBed.inject(ConfirmDialogService);
    const first = service.ask({ message: 'One?' });
    const second = service.ask({ message: 'Two?', danger: true });

    expect((await firstValueFrom(service.current$))?.message).toBe('One?');
    service.answer(true);
    await expect(first).resolves.toBe(true);

    expect((await firstValueFrom(service.current$))?.message).toBe('Two?');
    service.answer(false);
    await expect(second).resolves.toBe(false);
    expect(await firstValueFrom(service.current$)).toBeNull();
  });
});
