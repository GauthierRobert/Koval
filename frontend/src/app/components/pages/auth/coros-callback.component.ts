import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { take } from 'rxjs/operators';
import { CorosSyncService } from '../../../services/coros-sync.service';
import { completeProviderLink } from './provider-link-callback';

/** COROS OAuth 2.0 redirect target (account linking only). */
@Component({
  selector: 'app-coros-callback',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './auth-callback.component.html',
  styleUrl: './auth-callback.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CorosCallbackComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private corosSync = inject(CorosSyncService);

  ngOnInit(): void {
    this.route.queryParams
      .pipe(take(1))
      .subscribe((params) =>
        completeProviderLink(params, this.router, 'COROS', (code, state) =>
          this.corosSync.completeOAuth(code, state),
        ),
      );
  }
}
