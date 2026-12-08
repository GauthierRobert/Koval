import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { take } from 'rxjs/operators';
import { WahooSyncService } from '../../../services/wahoo-sync.service';
import { completeProviderLink } from './provider-link-callback';

/** Wahoo OAuth 2.0 redirect target (account linking only). */
@Component({
  selector: 'app-wahoo-callback',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './auth-callback.component.html',
  styleUrl: './auth-callback.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WahooCallbackComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private wahooSync = inject(WahooSyncService);

  ngOnInit(): void {
    this.route.queryParams
      .pipe(take(1))
      .subscribe((params) =>
        completeProviderLink(params, this.router, 'Wahoo', (code, state) =>
          this.wahooSync.completeOAuth(code, state),
        ),
      );
  }
}
