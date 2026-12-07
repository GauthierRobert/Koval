import { describe, expect, it, beforeEach } from 'vitest';
import { firstValueFrom } from 'rxjs';
import {
  ACCOUNT_ITEMS,
  MOBILE_TAB_IDS,
  mobileTabIds,
  NAV_GROUPS,
  NAV_ITEMS,
  navItemsFor,
  PALETTE_ITEMS,
} from './nav-config';
import { ShellUiService } from '../../../services/shell-ui.service';

describe('nav-config', () => {
  it('hides coach-only destinations from athletes', () => {
    const athlete = navItemsFor(false);
    expect(athlete.some((i) => i.coachOnly)).toBe(false);
    expect(navItemsFor(true).length).toBeGreaterThan(athlete.length);
  });

  it('uses unique ids and routes across sidebar and account items', () => {
    const all = [...NAV_ITEMS, ...ACCOUNT_ITEMS, ...PALETTE_ITEMS];
    expect(new Set(all.map((i) => i.id)).size).toBe(all.length);
    expect(new Set(all.map((i) => i.route)).size).toBe(all.length);
  });

  it('assigns every item to a declared group', () => {
    const groups = new Set(NAV_GROUPS.map((g) => g.id));
    expect(NAV_ITEMS.every((i) => groups.has(i.group))).toBe(true);
  });

  it('pins only athlete-visible destinations to the mobile tab bar', () => {
    const athleteIds = new Set(navItemsFor(false).map((i) => i.id));
    expect(MOBILE_TAB_IDS.every((id) => athleteIds.has(id))).toBe(true);
    expect(mobileTabIds(false).every((id) => athleteIds.has(id))).toBe(true);
  });

  it('swaps the ride tab for the workout library without Web Bluetooth', () => {
    expect(mobileTabIds(true)).toContain('ride');
    expect(mobileTabIds(false)).not.toContain('ride');
    expect(mobileTabIds(false)).toContain('trainings');
  });
});

describe('ShellUiService', () => {
  beforeEach(() => localStorage.clear());

  it('persists the sidebar collapsed state', async () => {
    const svc = new ShellUiService();
    expect(await firstValueFrom(svc.sidebarCollapsed$)).toBe(false);
    svc.toggleSidebar();
    expect(await firstValueFrom(svc.sidebarCollapsed$)).toBe(true);
    expect(await firstValueFrom(new ShellUiService().sidebarCollapsed$)).toBe(true);
  });

  it('toggles and persists folded sidebar groups', async () => {
    const svc = new ShellUiService();
    svc.toggleGroup('analytics');
    expect(await firstValueFrom(svc.closedGroups$)).toEqual(['analytics']);
    expect(await firstValueFrom(new ShellUiService().closedGroups$)).toEqual(['analytics']);
    svc.toggleGroup('analytics');
    expect(await firstValueFrom(svc.closedGroups$)).toEqual([]);
  });

  it('closes the mobile drawer when the palette opens', async () => {
    const svc = new ShellUiService();
    svc.openDrawer();
    svc.openPalette();
    expect(await firstValueFrom(svc.mobileDrawerOpen$)).toBe(false);
    expect(await firstValueFrom(svc.paletteOpen$)).toBe(true);
  });
});
