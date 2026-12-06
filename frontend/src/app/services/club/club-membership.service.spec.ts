import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ClubMembershipService,
  MEMBERS_PAGE_SIZE,
  mergeMemberPage,
} from './club-membership.service';
import { ClubCrudService } from './club-crud.service';
import { ClubMember } from '../../models/club.model';

const member = (userId: string): ClubMember => ({
  userId,
  displayName: userId,
  role: 'MEMBER',
  joinedAt: '2026-01-01T00:00:00',
});

const page = (from: number, count: number): ClubMember[] =>
  Array.from({ length: count }, (_, i) => member(`u${from + i}`));

describe('mergeMemberPage', () => {
  it('appends new members and skips ones already loaded', () => {
    const merged = mergeMemberPage([member('a'), member('b')], [member('b'), member('c')]);
    expect(merged.map((m) => m.userId)).toEqual(['a', 'b', 'c']);
  });
});

describe('ClubMembershipService paging', () => {
  let service: ClubMembershipService;
  let http: HttpTestingController;

  const membersRequest = (pageNumber: number) =>
    http.expectOne(
      (r) =>
        r.url.endsWith('/api/clubs/c1/members') &&
        r.params.get('page') === String(pageNumber) &&
        r.params.get('size') === String(MEMBERS_PAGE_SIZE),
    );

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ClubCrudService, useValue: {} },
      ],
    });
    service = TestBed.inject(ClubMembershipService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads the first page and flags more when it is full', async () => {
    service.loadMembers('c1');
    membersRequest(0).flush(page(0, MEMBERS_PAGE_SIZE));

    expect((await firstValueFrom(service.members$)).length).toBe(MEMBERS_PAGE_SIZE);
    expect(await firstValueFrom(service.hasMoreMembers$)).toBe(true);
  });

  it('appends the next page and stops once a short page arrives', async () => {
    service.loadMembers('c1');
    membersRequest(0).flush(page(0, MEMBERS_PAGE_SIZE));

    service.loadMoreMembers('c1');
    membersRequest(1).flush(page(MEMBERS_PAGE_SIZE, 3));

    expect((await firstValueFrom(service.members$)).length).toBe(MEMBERS_PAGE_SIZE + 3);
    expect(await firstValueFrom(service.hasMoreMembers$)).toBe(false);
    expect(await firstValueFrom(service.loadingMoreMembers$)).toBe(false);

    // Nothing left: no further request.
    service.loadMoreMembers('c1');
  });

  it('does not fetch more for a club other than the loaded one', () => {
    service.loadMembers('c1');
    membersRequest(0).flush(page(0, MEMBERS_PAGE_SIZE));

    service.loadMoreMembers('other');
    http.expectNone((r) => r.url.includes('/api/clubs/other/members'));
  });

  it('loads every member page by page into allMembers$ without touching members$', async () => {
    service.loadAllMembers('c1');
    membersRequest(0).flush(page(0, MEMBERS_PAGE_SIZE));
    membersRequest(1).flush(page(MEMBERS_PAGE_SIZE, MEMBERS_PAGE_SIZE));
    membersRequest(2).flush(page(2 * MEMBERS_PAGE_SIZE, 5));

    expect((await firstValueFrom(service.allMembers$)).length).toBe(2 * MEMBERS_PAGE_SIZE + 5);
    expect((await firstValueFrom(service.members$)).length).toBe(0);
  });

  it('refreshes the full list too after a membership change', () => {
    service.loadAllMembers('c1');
    membersRequest(0).flush(page(0, 2));

    service.refreshMembers('c1');
    const requests = http.match((r) => r.url.endsWith('/api/clubs/c1/members'));
    expect(requests.length).toBe(2);
    requests.forEach((r) => r.flush(page(0, 2)));
  });
});
