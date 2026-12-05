/** The deep-dive sections stacked under the timeline, in page order. */
export type AnalysisSectionId = 'overview' | 'intervals' | 'power' | 'endurance' | 'terrain';

export interface AnalysisSection {
  id: AnalysisSectionId;
  /** i18n key of the section heading. */
  labelKey: string;
  /** Optional count shown next to the heading (laps, climbs). */
  count?: number | null;
}

/** DOM id of a section, for scrolling to it and labelling it. */
export const sectionElementId = (id: AnalysisSectionId) => `analysis-section-${id}`;
