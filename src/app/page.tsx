'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  ExternalLink,
  Loader2,
  MapPin,
  Moon,
  Radar,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Sun,
  Tag,
  Trophy,
  X,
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
  { id: 'understanding', label: 'Understanding' },
  { id: 'searching', label: 'Searching' },
  { id: 'reading', label: 'Reading' },
  { id: 'matching', label: 'Matching' },
  { id: 'done', label: 'Complete' },
];

const EXAMPLES = [
  {
    label: 'AI/ML internship',
    lookingFor: 'Paid AI/ML or Data Science internship, remote or Bangalore, with stipend',
    profile:
      '3rd year B.Tech CSE student in Pune. Skills: Python, PyTorch, scikit-learn, SQL, FastAPI. Interested in NLP and applied ML.',
    categories: ['Internships'] as OpportunityCategory[],
  },
  {
    label: 'Beginner hackathon',
    lookingFor: 'Beginner-friendly online or hybrid hackathons in web development',
    profile:
      '2nd year B.Tech IT student in Delhi. Skills: React, Next.js, TypeScript, Tailwind CSS, Node.js.',
    categories: ['Hackathons'] as OpportunityCategory[],
  },
  {
    label: 'Engineering scholarship',
    lookingFor: 'Merit or need-based scholarships and fellowships for engineering students',
    profile:
      '2nd year B.E. Computer Engineering student in Mumbai, 8.9 CGPA, active in open-source.',
    categories: ['Scholarships', 'Fellowships'] as OpportunityCategory[],
  },
];

const TYPE_STYLES: Record<OpportunityType, string> = {
  Internship: 'bg-blue-50 text-blue-700 ring-blue-100 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/20',
  Hackathon: 'bg-violet-50 text-violet-700 ring-violet-100 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/20',
  Competition: 'bg-amber-50 text-amber-700 ring-amber-100 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/20',
  Scholarship: 'bg-emerald-50 text-emerald-700 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',
  Fellowship: 'bg-teal-50 text-teal-700 ring-teal-100 dark:bg-teal-500/10 dark:text-teal-300 dark:ring-teal-500/20',
  'Open Source': 'bg-pink-50 text-pink-700 ring-pink-100 dark:bg-pink-500/10 dark:text-pink-300 dark:ring-pink-500/20',
};

type SearchHistoryItem = {
  lookingFor: string;
  profile: string;
  categories: OpportunityCategory[];
};

function isWithin7Days(deadlineIso: string | null): boolean {
  if (!deadlineIso) return false;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(`${deadlineIso}T00:00:00`);
  const diffDays = Math.ceil((target.getTime() - now.getTime()) / 86400000);
  return diffDays >= 0 && diffDays <= 7;
}

function opportunityKey(opp: Opportunity) {
  return `${opp.title}-${opp.organization}-${opp.link}`;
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
  const [filterType, setFilterType] = useState<OpportunityType | 'All'>('All');
  const [closingSoonOnly, setClosingSoonOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'fit' | 'deadline'>('fit');
  const [query, setQuery] = useState('');
  const [savedKeys, setSavedKeys] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return JSON.parse(localStorage.getItem('radar-saved') || '[]');
    } catch {
      return [];
    }
  });
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    const storedTheme = localStorage.getItem('radar-theme');
    return storedTheme === 'dark' ||
      (!storedTheme && window.matchMedia('(prefers-color-scheme: dark)').matches);
  });
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      return JSON.parse(localStorage.getItem('radar-history') || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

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

  const clearSearch = () => {
    setLookingFor('');
    setProfile('');
    setSelectedCategories([]);
    setErrorMessage(null);
  };

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      localStorage.setItem('radar-theme', next ? 'dark' : 'light');
      return next;
    });
  };

  const toggleSaved = (opp: Opportunity) => {
    const key = opportunityKey(opp);
    setSavedKeys((prev) => {
      const next = prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key];
      localStorage.setItem('radar-saved', JSON.stringify(next));
      return next;
    });
  };

  const shareOpportunity = async (opp: Opportunity) => {
    const shareData = {
      title: opp.title,
      text: `${opp.title} at ${opp.organization}${opp.deadline_text ? ` - Deadline: ${opp.deadline_text}` : ''}`,
      url: opp.link,
    };
    try {
      if (navigator.share) await navigator.share(shareData);
      else await navigator.clipboard.writeText(`${shareData.text}\n${shareData.url}`);
    } catch {
      // A cancelled native share is not an application error.
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookingFor.trim() && !profile.trim()) {
      setErrorMessage('Please describe what you are looking for or add your profile.');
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
    setShowSavedOnly(false);
    setQuery('');

    const historyItem = { lookingFor, profile, categories: selectedCategories };
    setSearchHistory((prev) => {
      const next = [historyItem, ...prev.filter((item) =>
        item.lookingFor !== lookingFor || item.profile !== profile
      )].slice(0, 4);
      localStorage.setItem('radar-history', JSON.stringify(next));
      return next;
    });

    try {
      const res = await fetch('/api/radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lookingFor, profile, categories: selectedCategories }),
      });
      if (!res.ok || !res.body) throw new Error("Couldn't reach the server. Please try again.");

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
          try {
            const event = JSON.parse(line.slice(6)) as RadarSSEEvent;
            if (event.type === 'step') {
              setCurrentStep((prev) => {
                if (prev && prev !== event.step) setCompletedSteps((s) => new Set(s).add(prev));
                return event.step;
              });
              if (event.step === 'done') {
                setCompletedSteps(new Set(['understanding', 'searching', 'reading', 'matching', 'done']));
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
            // Ignore malformed SSE chunks.
          }
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsSearching(false);
    }
  };

  const filteredOpportunities = useMemo(() => {
    let list = [...opportunities];
    if (filterType !== 'All') list = list.filter((o) => o.type === filterType);
    if (closingSoonOnly) list = list.filter((o) => isWithin7Days(o.deadline_iso));
    if (showSavedOnly) list = list.filter((o) => savedKeys.includes(opportunityKey(o)));
    if (query.trim()) {
      const needle = query.toLowerCase();
      list = list.filter((o) =>
        [o.title, o.organization, o.location, o.eligibility, o.stipend_or_prize, o.source_name]
          .join(' ')
          .toLowerCase()
          .includes(needle)
      );
    }
    if (sortBy === 'deadline') {
      list.sort((a, b) => {
        if (a.deadline_iso && b.deadline_iso) return a.deadline_iso.localeCompare(b.deadline_iso);
        if (a.deadline_iso) return -1;
        if (b.deadline_iso) return 1;
        return b.fit_score - a.fit_score;
      });
    } else {
      list.sort((a, b) => b.fit_score - a.fit_score);
    }
    return list;
  }, [opportunities, filterType, closingSoonOnly, sortBy, query, showSavedOnly, savedKeys]);

  const stats = useMemo(() => ({
    highFit: opportunities.filter((o) => o.fit_score >= 8).length,
    closing: opportunities.filter((o) => isWithin7Days(o.deadline_iso)).length,
    paid: opportunities.filter((o) => Boolean(o.stipend_or_prize)).length,
  }), [opportunities]);

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-100">
      <div className="page-glow" />
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-slate-800/70 dark:bg-slate-950/80">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/20">
              <Radar className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight">Opportunity Radar</p>
              <p className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">Find what fits you</p>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={darkMode ? 'Use light theme' : 'Use dark theme'}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:border-indigo-200 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <section className="mb-8 text-center">
          <div className="mx-auto mb-4 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50/80 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-500/20 dark:bg-indigo-500/10 dark:text-indigo-300">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Live opportunity discovery
          </div>
          <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
            Discover opportunities
            <span className="gradient-text"> built for you.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base dark:text-slate-400">
            Search trusted sources, understand your profile, and find the strongest matches in real time.
          </p>
        </section>

        <form onSubmit={handleSearch} className="search-panel rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xl shadow-slate-200/40 sm:p-7 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/20">
          <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-sm font-semibold">What are you looking for?</label>
                <span className="text-[11px] text-slate-400">{lookingFor.length}/500</span>
              </div>
              <textarea
                rows={4}
                maxLength={500}
                value={lookingFor}
                onChange={(e) => setLookingFor(e.target.value)}
                placeholder="e.g. Paid ML internship in Bangalore..."
                className="field-input"
              />
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-sm font-semibold">Tell us about yourself</label>
                <span className="text-[11px] text-slate-400">{profile.length}/800</span>
              </div>
              <textarea
                rows={4}
                maxLength={800}
                value={profile}
                onChange={(e) => setProfile(e.target.value)}
                placeholder="Course, year, skills, location..."
                className="field-input"
              />
            </div>
          </div>

          <div className="mt-5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Opportunity type</span>
              {selectedCategories.length > 0 && (
                <button type="button" onClick={() => setSelectedCategories([])} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => {
                const active = selectedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    className={`category-chip ${active ? 'category-chip-active' : ''}`}
                  >
                    {active && <CheckCircle2 className="h-3.5 w-3.5" />}
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {searchHistory.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">Recent searches</p>
              <div className="flex flex-wrap gap-2">
                {searchHistory.slice(0, 3).map((item, index) => (
                  <button
                    key={`${item.lookingFor}-${index}`}
                    type="button"
                    onClick={() => {
                      setLookingFor(item.lookingFor);
                      setProfile(item.profile);
                      setSelectedCategories(item.categories);
                    }}
                    className="max-w-full truncate rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    {item.lookingFor || item.profile}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              <span className="shrink-0 text-xs text-slate-400">Try</span>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => applyExample(ex)}
                  className="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  {ex.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {(lookingFor || profile || selectedCategories.length > 0) && (
                <button type="button" onClick={clearSearch} className="icon-button" aria-label="Clear search">
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
              <button type="submit" disabled={isSearching} className="search-button">
                {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                {isSearching ? 'Scanning sources' : 'Find opportunities'}
              </button>
            </div>
          </div>
        </form>

        {errorMessage && (
          <div className="mt-5 flex items-start justify-between rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            <span>{errorMessage}</span>
            <button type="button" onClick={() => setErrorMessage(null)} aria-label="Dismiss error">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {(isSearching || currentStep) && (
          <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-5 gap-2">
              {STEPS.map((step, idx) => {
                const isDone = completedSteps.has(step.id);
                const isActive = currentStep === step.id && isSearching;
                return (
                  <div key={step.id} className="relative flex flex-col items-center text-center">
                    {idx < STEPS.length - 1 && (
                      <span className={`absolute left-[calc(50%+16px)] top-4 h-0.5 w-[calc(100%-32px)] ${isDone ? 'bg-emerald-400' : 'bg-slate-200 dark:bg-slate-700'}`} />
                    )}
                    <div className={`z-10 flex h-8 w-8 items-center justify-center rounded-full border-2 ${
                      isDone
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : isActive
                          ? 'border-indigo-500 bg-white text-indigo-600 dark:bg-slate-900'
                          : 'border-slate-200 bg-slate-50 text-slate-300 dark:border-slate-700 dark:bg-slate-800'
                    }`}>
                      {isDone ? <CheckCircle2 className="h-4 w-4" /> : isActive ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="text-xs">{idx + 1}</span>}
                    </div>
                    <span className={`mt-2 text-[10px] font-semibold sm:text-xs ${isDone || isActive ? 'text-slate-800 dark:text-slate-200' : 'text-slate-400'}`}>{step.label}</span>
                  </div>
                );
              })}
            </div>
            {keywords.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <Sparkles className="h-4 w-4 text-indigo-500" />
                {keywords.map((keyword) => (
                  <span key={keyword} className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">{keyword}</span>
                ))}
              </div>
            )}
            {readingPages.length > 0 && (
              <div className="mt-3 text-xs text-slate-400">Reading {readingPages.length} live page{readingPages.length === 1 ? '' : 's'}...</div>
            )}
          </section>
        )}

        {hasSearched && !isSearching && (
          <section className="mt-8">
            {opportunities.length > 0 && (
              <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="result-stat"><span className="result-stat-icon bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300"><Trophy className="h-4 w-4" /></span><div><strong>{opportunities.length}</strong><span>Matches found</span></div></div>
                <div className="result-stat"><span className="result-stat-icon bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300"><Sparkles className="h-4 w-4" /></span><div><strong>{stats.highFit}</strong><span>Excellent fits</span></div></div>
                <div className="result-stat"><span className="result-stat-icon bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300"><Clock3 className="h-4 w-4" /></span><div><strong>{stats.closing}</strong><span>Closing in 7 days</span></div></div>
                <div className="result-stat"><span className="result-stat-icon bg-pink-50 text-pink-600 dark:bg-pink-500/10 dark:text-pink-300"><Tag className="h-4 w-4" /></span><div><strong>{stats.paid}</strong><span>With rewards</span></div></div>
              </div>
            )}

            <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="scrollbar-none flex items-center gap-2 overflow-x-auto pb-1">
                {(['All', 'Internship', 'Hackathon', 'Competition', 'Scholarship', 'Fellowship', 'Open Source'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setFilterType(type)}
                    className={`filter-chip ${filterType === type ? 'filter-chip-active' : ''}`}
                  >
                    {type}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[180px] flex-1 sm:flex-none">
                  <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search results" className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-900" />
                </div>
                <button type="button" onClick={() => setClosingSoonOnly((value) => !value)} className={`filter-chip ${closingSoonOnly ? 'filter-chip-active' : ''}`}>
                  <Clock3 className="h-3.5 w-3.5" /> Closing soon
                </button>
                <button type="button" onClick={() => setShowSavedOnly((value) => !value)} className={`filter-chip ${showSavedOnly ? 'filter-chip-active' : ''}`}>
                  <Bookmark className="h-3.5 w-3.5" /> Saved
                </button>
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'fit' | 'deadline')} className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium outline-none dark:border-slate-700 dark:bg-slate-900">
                  <option value="fit">Best match</option>
                  <option value="deadline">Nearest deadline</option>
                </select>
              </div>
            </div>

            {filteredOpportunities.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800">
                  {opportunities.length === 0 ? <Search className="h-5 w-5" /> : <Bookmark className="h-5 w-5" />}
                </div>
                <h3 className="mt-4 font-semibold">{opportunities.length === 0 ? 'No open matches found' : 'No results match these filters'}</h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
                  {opportunities.length === 0 ? 'Try broadening your profile or selecting more opportunity types.' : 'Clear a filter or try another search term.'}
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filteredOpportunities.map((opp, index) => {
                  const urgent = isWithin7Days(opp.deadline_iso);
                  const saved = savedKeys.includes(opportunityKey(opp));
                  return (
                    <article key={`${opp.title}-${opp.link}-${index}`} className="opportunity-card group flex flex-col rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <div className="mb-4 flex items-start justify-between gap-3">
                        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${TYPE_STYLES[opp.type] || 'bg-slate-100 text-slate-700'}`}>{opp.type}</span>
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => shareOpportunity(opp)} className="card-action" aria-label={`Share ${opp.title}`}><Share2 className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => toggleSaved(opp)} className={`card-action ${saved ? 'card-action-active' : ''}`} aria-label={saved ? 'Remove bookmark' : 'Save opportunity'}>
                            <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      </div>

                      <h3 className="text-lg font-bold leading-snug tracking-tight">{opp.title}</h3>
                      <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400"><span className="truncate">{opp.organization}</span></p>

                      <div className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                        <p className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 text-slate-400" /><span>{opp.mode}{opp.location ? ` - ${opp.location}` : ''}</span></p>
                        <p className={`flex items-center gap-2 ${urgent ? 'font-semibold text-red-600 dark:text-red-400' : ''}`}>
                          <CalendarDays className={`h-3.5 w-3.5 ${urgent ? 'text-red-500' : 'text-slate-400'}`} />
                          {opp.deadline_iso ? opp.deadline_text || opp.deadline_iso : 'Deadline not listed'}
                          {urgent && <span className="rounded-full bg-red-50 px-1.5 py-0.5 text-[10px] dark:bg-red-500/10">Soon</span>}
                        </p>
                        {opp.stipend_or_prize && <p className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400"><Tag className="h-3.5 w-3.5" /><span>{opp.stipend_or_prize}</span></p>}
                      </div>

                      {opp.why_it_fits && <p className="mt-4 rounded-xl bg-indigo-50/70 px-3 py-2.5 text-xs leading-5 text-indigo-800 dark:bg-indigo-500/10 dark:text-indigo-300">{opp.why_it_fits}</p>}

                      {opp.keyword_matches.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {opp.keyword_matches.slice(0, 4).map((keyword) => (
                            <span key={keyword} className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">{keyword}</span>
                          ))}
                        </div>
                      )}

                      <div className="mt-auto flex items-end justify-between gap-3 pt-5">
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">Match</p>
                          <p className="mt-0.5 text-sm font-bold text-slate-800 dark:text-slate-200">{opp.fit_score}/10</p>
                        </div>
                        <a href={opp.link} target="_blank" rel="noopener noreferrer" className="apply-button">
                          View opportunity <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        <section className="mt-10 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <button type="button" onClick={() => setSourcesOpen((open) => !open)} className="flex w-full items-center justify-between px-5 py-4 text-left">
            <div>
              <p className="text-sm font-bold">Trusted sources</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{sources.length} live directories monitored</p>
            </div>
            {sourcesOpen ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
          </button>
          {sourcesOpen && (
            <div className="grid gap-2 border-t border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
              {sources.map((src) => (
                <a key={src.name} href={src.url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2.5 text-xs transition hover:border-indigo-200 hover:bg-indigo-50/40 dark:border-slate-800 dark:hover:border-indigo-500/30">
                  <span className="flex items-center gap-2 truncate"><span className={`h-2 w-2 shrink-0 rounded-full ${src.status === 'ok' ? 'bg-emerald-500' : src.status === 'thin' ? 'bg-amber-500' : src.status === 'failed' ? 'bg-red-500' : 'bg-slate-300 dark:bg-slate-600'}`} /><span className="truncate font-medium">{src.name}</span></span>
                  <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-slate-500 dark:bg-slate-800 dark:text-slate-400">{src.opportunitiesCount}</span>
                </a>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
