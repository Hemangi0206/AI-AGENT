import 'dotenv/config';
import { config } from 'dotenv';
import { TRUSTED_SOURCES } from '../config/sources';
import { fetchTinyFishBatch } from '../src/lib/tinyfish';

config({ path: '.env.local' });

async function main() {
  if (!process.env.TINYFISH_API_KEY) {
    console.error('Error: TINYFISH_API_KEY is missing in .env.local');
    process.exit(1);
  }

  console.log(`Testing ${TRUSTED_SOURCES.length} trusted sources with TinyFish Fetch...\n`);
  const urls = TRUSTED_SOURCES.map((s) => s.url);
  const results = await fetchTinyFishBatch(urls);

  const rows = TRUSTED_SOURCES.map((src, idx) => {
    const res = results[idx];
    const text = (res?.text || '').replace(/\s+/g, ' ').trim();
    return {
      Name: src.name,
      Status: res?.status || 'failed',
      Chars: text.length,
      Preview: text.slice(0, 120) || '(empty)',
    };
  });

  console.table(rows);
}

main().catch((err) => {
  console.error('test-sources failed:', err);
  process.exit(1);
});
