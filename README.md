# Opportunity Radar

**Opportunity Radar** helps Indian college students discover **currently open** internships, hackathons, competitions, scholarships, fellowships, and open-source programs tailored to their profile using live web data.

It combines **TinyFish Search & Fetch** for live web retrieval across 20 trusted sources with **Google Gemini** (`@google/genai`) for intent understanding, search triage, and structured opportunity extraction.

---

## Setup (4 Steps)

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Add your API keys to `.env.local`**
   Copy `.env.example` to `.env.local` (already created) and fill in:
   ```env
   TINYFISH_API_KEY=your_tinyfish_api_key_here
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```

3. **Test the 20 trusted sources**
   ```bash
   npm run test:sources
   ```
   This fetches all 20 source URLs with TinyFish Fetch and prints a table showing each source's status (`ok`, `thin`, `failed`), character count, and a 120-character preview.

4. **Start the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Adding or Removing Sources

All 20 trusted sources are configured in [`config/sources.ts`](config/sources.ts).
Each entry has:
```ts
{
  name: string;
  url: string;
  domain: string;
  category: 'Internships' | 'Hackathons' | 'Competitions' | 'Scholarships' | 'Fellowships' | 'Open Source';
  jsHeavy: boolean;
}
```
Add, edit, or remove entries in `TRUSTED_SOURCES` and they will automatically be used in search, fetch, and the UI's Sources panel.

> **Note on `jsHeavy` sources:** Sources marked `jsHeavy: true` (e.g. Hack2skill, DoraHacks, Unstop, Kaggle, Buddy4Study) render much of their content client-side with JavaScript. They may return `thin` text (< 500 characters) with TinyFish Fetch and are candidates for the **TinyFish Agent API** in a future version.
