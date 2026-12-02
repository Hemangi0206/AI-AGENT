'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Radar,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  CATEGORIES,
  TRUSTED_SOURCES,
  type OpportunityCategory,
} from '../../config/sources';
import type {
  Opportunity,
  OpportunityType,
  RadarSSEEvent,
  RadarStep,
  SourceStatus,
} from '@/lib/types';

const STEPS: Array<{ id: RadarStep; label: string }> = [
  { id: 'understanding', label: 'Understanding you' },
  { id: 'searching', label: 'Searching trusted sites' },
  { id: 'reading', label: 'Reading pages' },
  { id: 'matching', label: 'Matching' },
  { id: 'done', label: 'Done' },
];

const EXAMPLES = [
  {
    label: 'Paid AI/ML internship, 3rd year B.Tech',
    lookingFor: 'Paid AI/ML or Data Science internship, remote or Bangalore, with stipend',
    profile:
      '3rd year B.Tech CSE student in Pune. Skills: Python, PyTorch, scikit-learn, SQL, FastAPI. Interested in NLP and applied ML.',
    categories: ['Internships'] as OpportunityCategory[],
  },
  {
    label: 'Hackathons for beginners in web dev',
    lookingFor: 'Beginner-friendly online or hybrid hackathons in web development',
    profile:
      '2nd year B.Tech IT student in Delhi. Skills: React, Next.js, TypeScript, Tailwind CSS, Node.js. Looking to build projects and win prizes.',
    categories: ['Hackathons'] as OpportunityCategory[],
  },
  {
    label: 'Scholarships for engineering students',
    lookingFor: 'Merit or need-based scholarships and fellowships for engineering students',
    profile:
      '2nd year B.E. Computer Engineering student in Mumbai, 8.9 CGPA, active in open-source and coding clubs.',
    categories: ['Scholarships', 'Fellowships'] as OpportunityCategory[],
  },
];

const TYPE_BADGE_COLORS: Record<OpportunityType, string> = {
  Internship: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  Hackathon: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300',
  Competition: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
  Scholarship: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  Fellowship: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300',
  'Open Source': 'bg-pink-100 text-pink-800 dark:bg-pink-900/40 dark:text-pink-300',
};

function isWithin7Days(deadlineIso: string | null): boolean {
  if (!deadlineIso) return false;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(deadlineIso);
  const diffDays = (target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= 7;
}

export default function HomePage() {
  const [lookingFor, setLookingFor] = useState('');
  const [profile, setProfile] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<OpportunityCategory[]>([]);

  const [isSearching, setIsSearching] = useState(false);
  const [currentStep, setCurrentStep] = useState<RadarStep | null>(null);
  const [completedSteps, setCompletedSteps] = useState<Set<RadarStep>>(new Set());
  const [keywords, setKeywords] = useState<string[]>([]);
  const [readingPages, setReadingPages] = useState<Array<{ url: string; label: string }>>([]);

  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [sources, setSources] = useState<SourceStatus[]>(() =>
    TRUSTED_SOURCES.map((s) => ({ ...s, status: 'unused', opportunitiesCount: 0 }))
  );
  const [sourcesOpen, setSourcesOpen] = useState(false);

  // Filters
  const [filterType, setFilterType] = useState<OpportunityType | 'All'>('All');
  const [closingSoonOnly, setClosingSoonOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'fit' | 'deadline'>('fit');

  const toggleCategory = (cat: OpportunityCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const applyExample = (ex: (typeof EXAMPLES)[number]) => {
    setLookingFor(ex.lookingFor);
    setProfile(ex.profile);
    setSelectedCategories(ex.categories);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookingFor.trim() && !profile.trim()) {
      setErrorMessage('Please describe what you are looking for or your profile.');
      return;
    }

    setIsSearching(true);
    setHasSearched(true);
    setErrorMessage(null);
    setOpportunities([]);
    setKeywords([]);
    setReadingPages([]);
    setCurrentStep('understanding');
    setCompletedSteps(new Set());
    setFilterType('All');
    setClosingSoonOnly(false);

    try {
      const res = await fetch('/api/radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lookingFor,
          profile,
          categories: selectedCategories,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error("Couldn't reach the server. Please try again.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data: ')) continue;
          const jsonStr = line.slice(6);
          try {
            const event = JSON.parse(jsonStr) as RadarSSEEvent;
            if (event.type === 'step') {
              setCurrentStep((prev) => {
                if (prev && prev !== event.step) {
                  setCompletedSteps((s) => new Set(s).add(prev));
                }
                return event.step;
              });
              if (event.step === 'done') {
                setCompletedSteps(
                  new Set(['understanding', 'searching', 'reading', 'matching', 'done'])
                );
              }
            } else if (event.type === 'keywords') {
              setKeywords(event.keywords);
            } else if (event.type === 'reading_page') {
              setReadingPages((prev) =>
                prev.some((p) => p.url === event.url)
                  ? prev
                  : [...prev, { url: event.url, label: event.label }]
              );
            } else if (event.type === 'result') {
              setOpportunities(event.opportunities);
              setSources(event.sources);
            } else if (event.type === 'error') {
              setErrorMessage(event.message);
            }
          } catch {
            // ignore malformed SSE chunk
          }
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Something went wrong. Please try again.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const filteredOpportunities = useMemo(() => {
    let list = [...opportunities];
    if (filterType !== 'All') {
      list = list.filter((o) => o.type === filterType);
    }
    if (closingSoonOnly) {
      list = list.filter((o) => isWithin7Days(o.deadline_iso));
    }
    if (sortBy === 'deadline') {
      list.sort((a, b) => {
        if (a.deadline_iso && b.deadline_iso) {
          return a.deadline_iso.localeCompare(b.deadline_iso);
        }
        if (a.deadline_iso) return -1;
        if (b.deadline_iso) return 1;
        return b.fit_score - a.fit_score;
      });
    } else {
      list.sort((a, b) => b.fit_score - a.fit_score);
    }
    return list;
  }, [opportunities, filterType, closingSoonOnly, sortBy]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Hero */}
        <header className="mb-8 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3.5 py-1.5 text-sm font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            <Radar className="h-4 w-4" />
            <span>Live Web Opportunity Discovery</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Opportunity Radar
          </h1>
          <p className="mt-2 text-base text-slate-600 dark:text-slate-400">
            Live opportunities from 20 trusted sources, matched to you
          </p>
        </header>

        {/* Search Form */}
        <form
          onSubmit={handleSearch}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                What are you looking for?
              </label>
              <textarea
                rows={3}
                value={lookingFor}
                onChange={(e) => setLookingFor(e.target.value)}
                placeholder="e.g. paid ML internship, remote, or AI hackathons"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:focus:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                About you
              </label>
              <textarea
                rows={3}
                value={profile}
                onChange={(e) => setProfile(e.target.value)}
                placeholder="Course, year, college/city, skills, interests..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:focus:bg-slate-800"
              />
            </div>
          </div>

          {/* Category Chips */}
          <div className="mt-4">
            <span className="mb-2 block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Categories (optional — leave empty for All)
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedCategories([])}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  selectedCategories.length === 0
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                All
              </button>
              {CATEGORIES.map((cat) => {
                const active = selectedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Example Buttons & Submit */}
          <div className="mt-5 flex flex-col justify-between gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Try:
              </span>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => applyExample(ex)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-indigo-500"
                >
                  {ex.label}
                </button>
              ))}
            </div>

            <button
              type="submit"
              disabled={isSearching}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSearching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Scanning live sources...
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  Find opportunities
                </>
              )}
            </button>
          </div>
        </form>

        {/* Error Banner */}
        {errorMessage && (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {errorMessage}
          </div>
        )}

        {/* Live Progress Tracker */}
        {(isSearching || currentStep) && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {STEPS.map((s, idx) => {
                const isDone = completedSteps.has(s.id);
                const isActive = currentStep === s.id && isSearching;
                return (
                  <div key={s.id} className="flex items-center gap-2">
                    {isDone ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                    ) : isActive ? (
                      <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                    ) : (
                      <div className="h-5 w-5 rounded-full border-2 border-slate-300 dark:border-slate-700" />
                    )}
                    <span
                      className={`text-sm font-medium ${
                        isDone || isActive
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {s.label}
                    </span>
                    {idx < STEPS.length - 1 && (
                      <span className="hidden text-slate-300 sm:inline dark:text-slate-700">
                        →
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Extracted Keywords */}
            {keywords.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                  AI understood:
                </span>
                {keywords.map((kw) => (
                  <span
                    key={kw}
                    className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            )}

            {/* Reading Pages Pills */}
            {readingPages.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {readingPages.map((p) => (
                  <span
                    key={p.url}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                  >
                    {p.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Filters & Results */}
        {hasSearched && !isSearching && (
          <div className="mt-8">
            <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    'All',
                    'Internship',
                    'Hackathon',
                    'Competition',
                    'Scholarship',
                    'Fellowship',
                    'Open Source',
                  ] as const
                ).map((t) => (
                  <button
                    key={t}
                    onClick={() => setFilterType(t)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      filterType === t
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-600 shadow-sm hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={closingSoonOnly}
                    onChange={(e) => setClosingSoonOnly(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Closing soon (≤7d)
                </label>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'fit' | 'deadline')}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  <option value="fit">Sort: Best match</option>
                  <option value="deadline">Sort: Nearest deadline</option>
                </select>
              </div>
            </div>

            {filteredOpportunities.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
                <p className="text-base font-medium text-slate-700 dark:text-slate-300">
                  No currently open opportunities matched your filters.
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Try broadening your keywords, selecting All categories, or turning off
                  &ldquo;Closing soon&rdquo;.
                </p>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {filteredOpportunities.map((opp, idx) => {
                  const urgent = isWithin7Days(opp.deadline_iso);
                  const scoreColor =
                    opp.fit_score >= 8
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                      : opp.fit_score >= 5
                      ? 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                      : 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

                  return (
                    <div
                      key={`${opp.title}-${idx}`}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div>
                        <div className="mb-3 flex items-start justify-between gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              TYPE_BADGE_COLORS[opp.type] ||
                              'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {opp.type}
                          </span>
                          <div
                            title="Fit score"
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${scoreColor}`}
                          >
                            {opp.fit_score}
                          </div>
                        </div>

                        <h3 className="text-base font-semibold leading-snug text-slate-900 dark:text-slate-100">
                          {opp.title}
                        </h3>
                        <p className="mt-0.5 text-sm font-medium text-slate-600 dark:text-slate-400">
                          {opp.organization}
                        </p>

                        <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                          <div className="flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span>
                              {opp.mode}
                              {opp.location ? ` • ${opp.location}` : ''}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Clock
                              className={`h-3.5 w-3.5 shrink-0 ${
                                urgent ? 'text-red-500' : 'text-slate-400'
                              }`}
                            />
                            {opp.deadline_iso ? (
                              <span
                                className={
                                  urgent
                                    ? 'font-semibold text-red-600 dark:text-red-400'
                                    : ''
                                }
                              >
                                {opp.deadline_text || opp.deadline_iso}
                              </span>
                            ) : (
                              <span className="text-slate-400 dark:text-slate-500">
                                Deadline not listed - check link
                              </span>
                            )}
                          </div>
                          {opp.stipend_or_prize && (
                            <div className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                              <Tag className="h-3.5 w-3.5 shrink-0" />
                              <span>{opp.stipend_or_prize}</span>
                            </div>
                          )}
                        </div>

                        {opp.eligibility && (
                          <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium">Eligibility:</span>{' '}
                            {opp.eligibility}
                          </p>
                        )}

                        <p className="mt-2.5 text-xs italic text-indigo-700 dark:text-indigo-300">
                          &ldquo;{opp.why_it_fits}&rdquo;
                        </p>

                        {opp.keyword_matches.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1">
                            {opp.keyword_matches.slice(0, 4).map((kw) => (
                              <span
                                key={kw}
                                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                              >
                                {kw}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                        <span className="text-[11px] text-slate-400">
                          via {opp.source_name}
                        </span>
                        <a
                          href={opp.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                        >
                          Apply / View
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Collapsible Sources Panel */}
        <div className="mt-10 rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setSourcesOpen((o) => !o)}
            className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-semibold"
          >
            <span>Trusted Sources ({sources.length})</span>
            {sourcesOpen ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {sourcesOpen && (
            <div className="grid gap-2 border-t border-slate-100 p-5 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
              {sources.map((src) => {
                const dotColor =
                  src.status === 'ok'
                    ? 'bg-emerald-500'
                    : src.status === 'thin'
                    ? 'bg-amber-500'
                    : src.status === 'failed'
                    ? 'bg-red-500'
                    : 'bg-slate-300 dark:bg-slate-600';

                return (
                  <div
                    key={src.name}
                    className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                      <span className="truncate font-medium">{src.name}</span>
                    </div>
                    <span className="ml-2 shrink-0 text-slate-400">
                      {src.opportunitiesCount}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
