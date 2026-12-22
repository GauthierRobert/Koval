import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { ErrorToastService } from '../../../services/error-toast.service';
import { failureMessage } from '../../../utils/failure-message.util';
import { LoadErrorComponent } from './load-error.component';

describe('LoadErrorComponent', () => {
  it('takes away the toast of the same failure, and only that one', async () => {
    TestBed.configureTestingModule({
      imports: [LoadErrorComponent],
      providers: [provideTranslateService()],
    });
    const toasts = TestBed.inject(ErrorToastService);
    toasts.show(failureMessage({ status: 503 }, TestBed.inject(TranslateService)));
    toasts.show('Group name already taken');
    TestBed.createComponent(LoadErrorComponent).detectChanges();
    const left = await firstValueFrom(toasts.toasts$);
    expect(left.map((t) => t.message)).toEqual(['Group name already taken']);
  });
});
