import type { OpportunityCategory } from '../../config/sources';

export type OpportunityType =
  | 'Internship'
  | 'Hackathon'
  | 'Competition'
  | 'Scholarship'
  | 'Fellowship'
  | 'Open Source';

export type OpportunityMode = 'Online' | 'In-person' | 'Hybrid' | 'Remote' | 'Unknown';

export interface Opportunity {
  title: string;
  organization: string;
  type: OpportunityType;
  mode: OpportunityMode;
  location: string;
  deadline_text: string;
  deadline_iso: string | null;
  eligibility: string;
  stipend_or_prize: string | null;
  link: string;
  evidence: string;
  keyword_matches: string[];
  fit_score: number;
  why_it_fits: string;
  source_name: string;
}

export interface UnderstandResult {
  categories: OpportunityCategory[];
  keywords: string[];
  skills: string[];
  level: '1st year' | '2nd year' | '3rd year' | 'final year' | 'graduate';
  location_preference: string;
  search_queries: string[];
}

export type SourceStatusState = 'ok' | 'thin' | 'failed' | 'unused';

export interface SourceStatus {
  name: string;
  url: string;
  domain: string;
  category: OpportunityCategory;
  jsHeavy: boolean;
  status: SourceStatusState;
  chars?: number;
  opportunitiesCount: number;
}

export type RadarStep =
  | 'understanding'
  | 'searching'
  | 'reading'
  | 'matching'
  | 'done';

export type RadarSSEEvent =
  | { type: 'step'; step: RadarStep; message: string }
  | { type: 'keywords'; keywords: string[]; categories: OpportunityCategory[] }
  | { type: 'reading_page'; url: string; label: string }
  | {
      type: 'result';
      opportunities: Opportunity[];
      sources: SourceStatus[];
      meta: {
        totalFoundBeforeFilter: number;
        droppedExpired: number;
      };
    }
  | { type: 'error'; message: string };
