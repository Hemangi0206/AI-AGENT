import { NextRequest } from 'next/server';
import {
  TRUSTED_SOURCES,
  type OpportunityCategory,
} from '../../../../config/sources';
import {
  FriendlyApiError,
  fetchTinyFishBatch,
  searchTinyFish,
  type TinyFishSearchResult,
} from '@/lib/tinyfish';
import {
  extractOpportunitiesFromPage,
  triageSearchResults,
  understandUser,
} from '@/lib/gemini';
import type {
  Opportunity,
  RadarSSEEvent,
  SourceStatus,
} from '@/lib/types';

export const maxDuration = 300;

const EXCLUDE_DOMAINS = [
  'instagram.com',
  'facebook.com',
  'x.com',
  'twitter.com',
  'linkedin.com',
  'youtube.com',
  'reddit.com',
  'pinterest.com',
  'quora.com',
  'medium.com',
];

function formatDateIso(date: Date): string {
  return date.toISOString().split('T')[0];
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function slugifyKeyword(kw: string): string {
  return kw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function infoScore(opp: Opportunity): number {
  let score = 0;
  if (opp.deadline_iso) score += 3;
  if (opp.stipend_or_prize) score += 2;
  if (opp.eligibility) score += 1;
  if (opp.evidence) score += 1;
  if (opp.location) score += 1;
  return score;
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const current = index++;
      results[current] = await fn(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () =>
    worker()
  );
  await Promise.all(workers);
  return results;
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: RadarSSEEvent) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
        );
      };

      try {
        const body = await req.json();
        const lookingFor: string = (body?.lookingFor || '').trim();
        const profile: string = (body?.profile || '').trim();
        const selectedCategories: OpportunityCategory[] = Array.isArray(
          body?.categories
        )
          ? body.categories
          : [];

        if (!lookingFor && !profile) {
          send({
            type: 'error',
            message: 'Please tell us what you are looking for or about yourself.',
          });
          controller.close();
          return;
        }

        const today = new Date();
        const todayIso = formatDateIso(today);
        const sixtyDaysAgo = new Date(today.getTime() - 60 * 24 * 60 * 60 * 1000);
        const afterDateIso = formatDateIso(sixtyDaysAgo);

        // STEP 1: UNDERSTAND
        send({
          type: 'step',
          step: 'understanding',
          message: 'Understanding your profile and goals...',
        });

        const understood = await understandUser(
          lookingFor,
          profile,
          selectedCategories,
          todayIso
        );

        console.log('[Step 1 - Understand]', {
          categories: understood.categories,
          keywords: understood.keywords,
          queries: understood.search_queries,
        });

        send({
          type: 'keywords',
          keywords: understood.keywords,
          categories: understood.categories,
        });

        // STEP 2: GATHER
        send({
          type: 'step',
          step: 'searching',
          message: 'Searching trusted sites and live listings...',
        });

        const activeSources = TRUSTED_SOURCES.filter((s) =>
          understood.categories.includes(s.category)
        );
        const includeDomains = Array.from(
          new Set(activeSources.map((s) => s.domain))
        );

        // A) Keyword search on trusted sites + 1 open-web search
        const searchPromises: Promise<TinyFishSearchResult[]>[] =
          understood.search_queries.map((q) =>
            searchTinyFish({
              query: q,
              location: 'IN',
              language: 'en',
              after_date: afterDateIso,
              include_domains: includeDomains,
            }).catch((err) => {
              if (err instanceof FriendlyApiError && err.statusCode === 401) {
                throw err;
              }
              console.warn(`[Search] Query failed "${q}":`, err);
              return [];
            })
          );

        if (understood.search_queries.length > 0) {
          searchPromises.push(
            searchTinyFish({
              query: understood.search_queries[0],
              location: 'IN',
              language: 'en',
              after_date: afterDateIso,
              exclude_domains: EXCLUDE_DOMAINS,
            }).catch((err) => {
              if (err instanceof FriendlyApiError && err.statusCode === 401) {
                throw err;
              }
              console.warn('[Search] Open-web query failed:', err);
              return [];
            })
          );
        }

        // B) Source listing pages + Internshala keyword URLs
        const listingUrls: Array<{ url: string; sourceName: string; isInternshalaKeyword?: boolean }> =
          activeSources.map((s) => ({
            url: s.url,
            sourceName: s.name,
          }));

        const internshalaActive = activeSources.some(
          (s) => s.name === 'Internshala'
        );
        if (internshalaActive) {
          for (const kw of understood.keywords.slice(0, 2)) {
            const slug = slugifyKeyword(kw);
            if (slug) {
              listingUrls.push({
                url: `https://internshala.com/internships/${slug}-internship/`,
                sourceName: 'Internshala',
                isInternshalaKeyword: true,
              });
            }
          }
        }

        const searchBatches = await Promise.all(searchPromises);
        const rawSearchResults = searchBatches.flat();

        // Merge, dedupe by URL, max 3 URLs per domain
        const seenUrls = new Set<string>();
        const domainCounts = new Map<string, number>();
        const dedupedSearchResults: TinyFishSearchResult[] = [];

        for (const item of rawSearchResults) {
          if (!item?.url || seenUrls.has(item.url)) continue;
          const host = getHostname(item.url);
          const count = domainCounts.get(host) || 0;
          if (count >= 3) continue;
          seenUrls.add(item.url);
          domainCounts.set(host, count + 1);
          dedupedSearchResults.push(item);
        }

        console.log(
          `[Step 2 - Gather] Search results: ${rawSearchResults.length} raw -> ${dedupedSearchResults.length} deduped`
        );

        // STEP 3: TRIAGE SEARCH RESULTS
        const triaged = await triageSearchResults(
          dedupedSearchResults,
          understood.keywords
        );
        console.log('[Step 3 - Triage] Selected URLs:', triaged);

        // STEP 4: FETCH
        send({
          type: 'step',
          step: 'reading',
          message: 'Reading opportunity pages...',
        });

        const urlToSourceName = new Map<string, string>();
        for (const item of listingUrls) {
          urlToSourceName.set(item.url, item.sourceName);
        }
        for (const t of triaged) {
          if (!urlToSourceName.has(t.url)) {
            const host = getHostname(t.url);
            const matchedSource = TRUSTED_SOURCES.find((s) =>
              host.includes(s.domain)
            );
            urlToSourceName.set(
              t.url,
              matchedSource ? matchedSource.name : host || 'Web Search'
            );
          }
        }

        const allUrlsToFetch = Array.from(urlToSourceName.keys());
        for (const u of allUrlsToFetch) {
          send({
            type: 'reading_page',
            url: u,
            label: urlToSourceName.get(u) || getHostname(u),
          });
        }

        const fetchedPages = await fetchTinyFishBatch(allUrlsToFetch);

        const sourceStatusMap = new Map<string, SourceStatus>();
        for (const src of TRUSTED_SOURCES) {
          const isActive = activeSources.some((a) => a.name === src.name);
          sourceStatusMap.set(src.name, {
            ...src,
            status: isActive ? 'failed' : 'unused',
            opportunitiesCount: 0,
          });
        }

        const pagesToExtract: Array<{
          url: string;
          text: string;
          sourceName: string;
        }> = [];

        for (const page of fetchedPages) {
          const sourceName = urlToSourceName.get(page.url) || 'Web Search';
          const chars = page.text.trim().length;
          console.log(
            `[Step 4 - Fetch] ${sourceName} (${page.url}) -> ${page.status} (${chars} chars)`
          );

          const isInternshalaKw = listingUrls.some(
            (l) => l.url === page.url && l.isInternshalaKeyword
          );

          if (!isInternshalaKw && sourceStatusMap.has(sourceName)) {
            const existing = sourceStatusMap.get(sourceName)!;
            if (existing.status === 'failed' || page.status === 'ok') {
              existing.status = page.status;
              existing.chars = chars;
            }
          }

          if (page.status !== 'failed' && chars > 0) {
            if (isInternshalaKw && page.status === 'thin') {
              continue; // ignore Internshala keyword URL if thin
            }
            pagesToExtract.push({
              url: page.url,
              text: page.text,
              sourceName,
            });
          }
        }

        // STEP 5: EXTRACT AND MATCH (max 4 parallel Gemini calls)
        send({
          type: 'step',
          step: 'matching',
          message: 'Extracting and matching opportunities to your profile...',
        });

        const extractedLists = await runWithConcurrency(
          pagesToExtract,
          4,
          async (page) => {
            try {
              const items = await extractOpportunitiesFromPage({
                pageText: page.text,
                pageUrl: page.url,
                sourceName: page.sourceName,
                todayIso,
                keywords: understood.keywords,
                profile,
              });
              console.log(
                `[Step 5 - Extract] ${page.sourceName} (${page.url}) -> ${items.length} items`
              );
              return items;
            } catch (err) {
              console.warn(
                `[Step 5 - Extract] Failed for ${page.url}:`,
                err
              );
              return [];
            }
          }
        );

        const allExtracted = extractedLists.flat();

        // STEP 6: VALIDATE AND RANK
        let droppedExpired = 0;
        const validItems: Opportunity[] = [];

        for (const item of allExtracted) {
          if (item.deadline_iso && item.deadline_iso < todayIso) {
            droppedExpired++;
            continue;
          }
          validItems.push(item);
        }

        console.log(
          `[Step 6 - Validate] Extracted: ${allExtracted.length}, Dropped expired: ${droppedExpired}, Valid: ${validItems.length}`
        );

        // Dedupe by normalized title + organization
        const dedupedMap = new Map<string, Opportunity>();
        for (const item of validItems) {
          const key = `${(item.title || '').toLowerCase().trim()}::${(
            item.organization || ''
          )
            .toLowerCase()
            .trim()}`;
          const existing = dedupedMap.get(key);
          if (!existing || infoScore(item) > infoScore(existing)) {
            dedupedMap.set(key, item);
          }
        }

        const ranked = Array.from(dedupedMap.values())
          .sort((a, b) => {
            if (b.fit_score !== a.fit_score) {
              return b.fit_score - a.fit_score;
            }
            if (a.deadline_iso && b.deadline_iso) {
              return a.deadline_iso.localeCompare(b.deadline_iso);
            }
            if (a.deadline_iso) return -1;
            if (b.deadline_iso) return 1;
            return 0;
          })
          .slice(0, 30);

        for (const item of ranked) {
          const srcStatus = sourceStatusMap.get(item.source_name);
          if (srcStatus) {
            srcStatus.opportunitiesCount += 1;
          }
        }

        send({
          type: 'step',
          step: 'done',
          message: `Found ${ranked.length} live opportunities!`,
        });

        send({
          type: 'result',
          opportunities: ranked,
          sources: Array.from(sourceStatusMap.values()),
          meta: {
            totalFoundBeforeFilter: allExtracted.length,
            droppedExpired,
          },
        });
      } catch (err) {
        console.error('[Radar Pipeline Error]', err);
        let message = 'Something went wrong while searching. Please try again.';
        if (err instanceof FriendlyApiError) {
          message = err.message;
        } else if (err instanceof Error) {
          const msg = err.message || '';
          if (msg.includes('401') || msg.includes('403') || msg.includes('API_KEY')) {
            message = 'Your API key looks wrong';
          } else if (msg.includes('429')) {
            message = 'Too many requests, wait a minute';
          } else if (msg.includes('404')) {
            message = 'Gemini model not found — check GEMINI_MODEL in .env.local';
          }
        }
        send({ type: 'error', message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
