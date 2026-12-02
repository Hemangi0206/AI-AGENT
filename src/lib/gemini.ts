import { CATEGORIES, type OpportunityCategory } from '../../config/sources';
import type { Opportunity, UnderstandResult } from './types';
import type { TinyFishSearchResult } from './tinyfish';

function getOpenRouterConfig() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured');
  }
  const model = process.env.OPENROUTER_MODEL || 'openrouter/free';
  return { apiKey, model };
}

function parseJsonSafe<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback;
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

async function callOpenRouter(prompt: string): Promise<string> {
  const { apiKey, model } = getOpenRouterConfig();

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': 'http://localhost:3000',
      'X-Title': 'Opportunity Radar',
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content:
            'You are a precise JSON-only assistant. Return ONLY valid JSON with no markdown fences, no commentary, and no extra text.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.2,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenRouter error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

export async function understandUser(
  lookingFor: string,
  profile: string,
  selectedCategories: OpportunityCategory[],
  todayIso: string
): Promise<UnderstandResult> {
  const categoryHint =
    selectedCategories.length > 0
      ? `The user specifically selected these categories: ${selectedCategories.join(', ')}.`
      : `Choose the most relevant categories from: ${CATEGORIES.join(', ')}.`;

  const prompt = `You are helping an Indian college student find currently open opportunities.
Today's date: ${todayIso}

What the student is looking for:
${lookingFor}

Student profile:
${profile}

${categoryHint}

Return a JSON object with this exact schema:
{
  "categories": ["...from: Internships, Hackathons, Competitions, Scholarships, Fellowships, Open Source..."],
  "keywords": ["5-8 specific keywords, e.g. machine learning, NLP, Python, stipend"],
  "skills": ["extracted technical or domain skills"],
  "level": "1st year | 2nd year | 3rd year | final year | graduate",
  "location_preference": "remote | <city> | any",
  "search_queries": [
    "5 short, specific search queries combining keywords with opportunity words like 'internship apply', 'hackathon registration open', 'scholarship 2026-27 last date', 'fellowship 2027 apply'"
  ]
}`;

  const text = await callOpenRouter(prompt);
  const parsed = parseJsonSafe<Partial<UnderstandResult>>(text, {});

  return {
    categories:
      selectedCategories.length > 0
        ? selectedCategories
        : Array.isArray(parsed.categories) && parsed.categories.length > 0
        ? parsed.categories
        : ['Internships', 'Hackathons'],
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 8) : [],
    skills: Array.isArray(parsed.skills) ? parsed.skills : [],
    level: parsed.level || '3rd year',
    location_preference: parsed.location_preference || 'any',
    search_queries: Array.isArray(parsed.search_queries)
      ? parsed.search_queries.slice(0, 5)
      : [],
  };
}

export interface TriagedUrl {
  url: string;
  reason: string;
}

export async function triageSearchResults(
  results: TinyFishSearchResult[],
  keywords: string[]
): Promise<TriagedUrl[]> {
  if (results.length === 0) return [];

  const compactResults = results.map((r) => ({
    title: r.title,
    snippet: r.snippet,
    url: r.url,
    date: r.date || null,
  }));

  const prompt = `You are triaging search results for an Indian college student looking for: ${keywords.join(', ')}.

Pick the 8 most promising URLs that look like a SPECIFIC opportunity page or a live listing page.
Reject listicles ("top 10", "best", "how to", "tips"), news recaps, winners/results pages, and anything clearly past its date.

Search results:
${JSON.stringify(compactResults, null, 2)}

Return a JSON array of up to 8 items:
[{ "url": "...", "reason": "short reason why this looks like a live/specific opportunity" }]`;

  const text = await callOpenRouter(prompt);
  const parsed = parseJsonSafe<TriagedUrl[]>(text, []);
  return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
}

export async function extractOpportunitiesFromPage(params: {
  pageText: string;
  pageUrl: string;
  sourceName: string;
  todayIso: string;
  keywords: string[];
  profile: string;
}): Promise<Opportunity[]> {
  const truncatedText = params.pageText.slice(0, 20000);

  const prompt = `Extract ONLY real, specific opportunities that are currently open or upcoming as of today (${params.todayIso}).
Ignore ads, navigation, and expired items. If the page only shows past dates or the program is between cycles, return an empty array [].
NEVER invent or guess deadlines.

Source Name: ${params.sourceName}
Page URL: ${params.pageUrl}
Student Keywords: ${params.keywords.join(', ')}
Student Profile: ${params.profile}

Page Text:
${truncatedText}

Return a JSON array, max 10 items:
[{
  "title": "...",
  "organization": "...",
  "type": "Internship | Hackathon | Competition | Scholarship | Fellowship | Open Source",
  "mode": "Online | In-person | Hybrid | Remote | Unknown",
  "location": "...",
  "deadline_text": "...",
  "deadline_iso": "YYYY-MM-DD or null",
  "eligibility": "one line",
  "stipend_or_prize": "string or null",
  "link": "the specific opportunity URL if present in the page, otherwise ${params.pageUrl}",
  "evidence": "short quote from the page showing the deadline or open status",
  "keyword_matches": ["which user keywords it matches"],
  "fit_score": 1,
  "why_it_fits": "one sentence written directly to the student"
}]`;

  const text = await callOpenRouter(prompt);
  const parsed = parseJsonSafe<Opportunity[]>(text, []);
  if (!Array.isArray(parsed)) return [];

  return parsed.slice(0, 10).map((item) => ({
    ...item,
    source_name: params.sourceName,
    link: item.link || params.pageUrl,
    keyword_matches: Array.isArray(item.keyword_matches) ? item.keyword_matches : [],
    fit_score: typeof item.fit_score === 'number' ? Math.min(10, Math.max(1, item.fit_score)) : 5,
  }));
}
