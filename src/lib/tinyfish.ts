export class FriendlyApiError extends Error {
  statusCode?: number;
  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'FriendlyApiError';
    this.statusCode = statusCode;
  }
}

export function mapTinyFishError(status?: number): string {
  if (status === 401 || status === 403) return 'Your API key looks wrong';
  if (status === 429) return 'Too many requests, wait a minute';
  if (status === 402) return 'Daily free limit reached';
  return "Couldn't reach TinyFish";
}

// Simple concurrency limiter (max 4 parallel TinyFish calls)
class ConcurrencyLimiter {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(private readonly maxConcurrent: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

export const tinyFishLimiter = new ConcurrencyLimiter(4);

// 30-minute in-memory cache for fetched pages (key = URL)
const CACHE_TTL_MS = 30 * 60 * 1000;
interface CacheEntry {
  url: string;
  title: string;
  text: string;
  expiresAt: number;
}
const fetchCache = new Map<string, CacheEntry>();

export interface TinyFishSearchResult {
  position?: number;
  title: string;
  snippet: string;
  url: string;
  site_name?: string;
  date?: string;
}

export interface TinyFishSearchParams {
  query: string;
  location?: string;
  language?: string;
  after_date?: string;
  include_domains?: string[];
  exclude_domains?: string[];
}

let loggedFirstSearchResponse = false;

async function fetchWithRetry429(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const attempt = async (): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await attempt();
  if (res.status === 429) {
    console.warn('[TinyFish] 429 rate limited, retrying once after 3 seconds...');
    await new Promise((r) => setTimeout(r, 3000));
    res = await attempt();
  }
  return res;
}

export async function searchTinyFish(
  params: TinyFishSearchParams
): Promise<TinyFishSearchResult[]> {
  const apiKey = process.env.TINYFISH_API_KEY;
  if (!apiKey) {
    throw new FriendlyApiError('Your API key looks wrong', 401);
  }

  const searchParams = new URLSearchParams();
  searchParams.set('query', params.query);
  searchParams.set('location', params.location || 'IN');
  searchParams.set('language', params.language || 'en');
  if (params.after_date) searchParams.set('after_date', params.after_date);
  if (params.include_domains && params.include_domains.length > 0) {
    searchParams.set('include_domains', params.include_domains.join(','));
  }
  if (params.exclude_domains && params.exclude_domains.length > 0) {
    searchParams.set('exclude_domains', params.exclude_domains.join(','));
  }

  const endpoint = `https://api.search.tinyfish.ai?${searchParams.toString()}`;

  return tinyFishLimiter.run(async () => {
    try {
      const res = await fetchWithRetry429(
        endpoint,
        {
          method: 'GET',
          headers: {
            'X-API-Key': apiKey,
          },
        },
        15000
      );

      if (!res.ok) {
        throw new FriendlyApiError(mapTinyFishError(res.status), res.status);
      }

      const data = await res.json();
      if (!loggedFirstSearchResponse) {
        loggedFirstSearchResponse = true;
        console.log('[TinyFish Search] Raw first response:', JSON.stringify(data).slice(0, 1500));
      }

      return Array.isArray(data?.results) ? data.results : [];
    } catch (err) {
      if (err instanceof FriendlyApiError) throw err;
      console.error('[TinyFish Search] Network/timeout error:', err);
      throw new FriendlyApiError("Couldn't reach TinyFish");
    }
  });
}

export interface FetchedPage {
  url: string;
  title: string;
  text: string;
  status: 'ok' | 'thin' | 'failed';
}

export async function fetchTinyFishBatch(urls: string[]): Promise<FetchedPage[]> {
  const apiKey = process.env.TINYFISH_API_KEY;
  if (!apiKey) {
    throw new FriendlyApiError('Your API key looks wrong', 401);
  }

  const now = Date.now();
  const resultsMap = new Map<string, FetchedPage>();
  const urlsToFetch: string[] = [];

  for (const url of urls) {
    const cached = fetchCache.get(url);
    if (cached && cached.expiresAt > now) {
      const len = cached.text.trim().length;
      resultsMap.set(url, {
        url: cached.url,
        title: cached.title,
        text: cached.text,
        status: len >= 500 ? 'ok' : 'thin',
      });
    } else {
      urlsToFetch.push(url);
    }
  }

  // Batch in chunks of max 10 URLs
  for (let i = 0; i < urlsToFetch.length; i += 10) {
    const batch = urlsToFetch.slice(i, i + 10);
    await tinyFishLimiter.run(async () => {
      try {
        const res = await fetchWithRetry429(
          'https://api.fetch.tinyfish.ai',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-API-Key': apiKey,
            },
            body: JSON.stringify({ urls: batch }),
          },
          150000
        );

        if (!res.ok) {
          throw new FriendlyApiError(mapTinyFishError(res.status), res.status);
        }

        const data = await res.json();
        const pages: Array<{ url: string; title?: string; text?: string }> =
          Array.isArray(data?.results)
            ? data.results
            : Array.isArray(data?.pages)
            ? data.pages
            : Array.isArray(data)
            ? data
            : [];

        for (const page of pages) {
          if (!page?.url) continue;
          const text = page.text || '';
          const title = page.title || '';
          const len = text.trim().length;
          fetchCache.set(page.url, {
            url: page.url,
            title,
            text,
            expiresAt: Date.now() + CACHE_TTL_MS,
          });
          resultsMap.set(page.url, {
            url: page.url,
            title,
            text,
            status: len >= 500 ? 'ok' : 'thin',
          });
        }

        if (Array.isArray(data?.errors)) {
          for (const errItem of data.errors) {
            const errUrl = typeof errItem === 'string' ? errItem : errItem?.url;
            if (errUrl && !resultsMap.has(errUrl)) {
              resultsMap.set(errUrl, {
                url: errUrl,
                title: '',
                text: '',
                status: 'failed',
              });
            }
          }
        }
      } catch (err) {
        if (err instanceof FriendlyApiError) throw err;
        console.error('[TinyFish Fetch] Batch error:', err);
        for (const u of batch) {
          if (!resultsMap.has(u)) {
            resultsMap.set(u, { url: u, title: '', text: '', status: 'failed' });
          }
        }
      }
    });
  }

  return urls.map(
    (u) =>
      resultsMap.get(u) ?? {
        url: u,
        title: '',
        text: '',
        status: 'failed',
      }
  );
}
