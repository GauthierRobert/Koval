/** The deep-dive sections stacked under the timeline, in page order. */
export type AnalysisSectionId = 'overview' | 'intervals' | 'power' | 'endurance' | 'terrain';

export interface AnalysisSection {
  id: AnalysisSectionId;
  /** i18n key of the section heading. */
  labelKey: string;
  /** i18n key of the question the section answers. */
  askKey: string;
  /** Optional count shown next to the heading (laps, climbs). */
  count: number | null;
}

/** What the session recorded, as far as the sections are concerned. */
export interface SectionData {
  records: number;
  laps: number;
  autoSegments: number;
  /** A ride with power. */
  power: boolean;
  /** Decoupling or cadence could be computed. */
  endurance: boolean;
  climbs: number;
}

/**
 * Sections open at first; the others show their title and what they answer, and open from it, from
 * the links above the timeline or from a finding.
 */
export const OPEN_AT_FIRST: readonly AnalysisSectionId[] = ['overview', 'intervals'];

const ALL_SECTIONS: readonly AnalysisSectionId[] = [
  'overview',
  'intervals',
  'power',
  'endurance',
  'terrain',
];

const OPEN_SECTIONS_KEY = 'koval.analysis.openSections';

/** The sections left open last time on this device; null when nothing was folded or opened yet. */
export function readOpenSections(): ReadonlySet<AnalysisSectionId> | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(OPEN_SECTIONS_KEY) ?? 'null');
    return Array.isArray(stored) ? new Set(ALL_SECTIONS.filter((id) => stored.includes(id))) : null;
  } catch {
    return null;
  }
}

export function saveOpenSections(open: ReadonlySet<AnalysisSectionId>): void {
  try {
    localStorage.setItem(OPEN_SECTIONS_KEY, JSON.stringify([...open]));
  } catch {
    /* storage unavailable: kept for this visit only */
  }
}

/** DOM id of a section, for scrolling to it and labelling it. */
export const sectionElementId = (id: AnalysisSectionId) => `analysis-section-${id}`;

const section = (id: AnalysisSectionId, count: number | null = null): AnalysisSection => ({
  id,
  labelKey: `ANALYSIS.SECTION_${id.toUpperCase()}`,
  askKey: `ANALYSIS.SECTION_${id.toUpperCase()}_ASK`,
  count,
});

/** Only the sections that have something to show for this session, in page order. */
export function analysisSections(d: SectionData): AnalysisSection[] {
  const out: AnalysisSection[] = [];
  if (d.records) out.push(section('overview'));
  if (d.laps || d.autoSegments) out.push(section('intervals', d.laps || null));
  if (d.power) out.push(section('power'));
  if (d.endurance) out.push(section('endurance'));
  if (d.climbs) out.push(section('terrain', d.climbs));
  return out;
}
