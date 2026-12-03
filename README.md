# RepoNecromancer

Turn the open issues of a public GitHub repository into dark RPG monsters with audio narration. A **Kiroween 2026** entry in the **Frankenstein** category.

## What it does

1. Paste a repository URL (or click one of the 3 examples) and press **Summon Monsters**.
2. `POST /api/summon` fetches the 5 most recent open issues (pull requests excluded) from the public GitHub API.
3. Google Gemini returns one monster per issue as structured JSON: `monsterName`, `monsterClass`, `hp` (100 to 1000), `threatLevel` (`Low`, `Cursed`, `Apocalyptic`), `lore` (2 sentences), `banishmentSpell` and `issueUrl`.
4. The Bestiary shows gothic cards, a stats bar with the combined **Total HP**, and a **Banish All** button that clears the screen.
5. **Hear Lore** narrates the lore with `window.speechSynthesis` (pitch 0.8, rate 0.95) at no API cost.

## Stack

Next.js (App Router), TypeScript, Tailwind CSS, Lucide Icons, GitHub REST API and `@google/genai`.

## Getting started

```bash
npm install
cp .env.example .env.local   # on Windows: copy .env.example .env.local
# edit .env.local and set GEMINI_API_KEY
npm run dev
```

Open http://localhost:3000. The key stays on the server only.

Other commands: `npm run build`, `npm run lint` and `npm test` (Vitest with fast-check; no test files exist yet).

## Frankenstein architecture

Each service is a stitched-on body part: GitHub (corpse), Gemini (lightning), Web Speech (voice) and the Next.js Route Handler (surgeon). Details are in [`.kiro/steering/theme-guidelines.md`](.kiro/steering/theme-guidelines.md).

```
src/
  app/api/summon/route.ts   orchestrates parse -> GitHub -> Gemini -> validation
  lib/                      url-parser, github-client, gemini-client, monster-validation, errors, types, hp
  hooks/use-narrator.ts     narration with speechSynthesis
  components/               summon-screen, summon-form, bestiary, monster-card, themed-error
```

## How Kiro IDE was used

### Specs

Development followed Kiro's **requirements-first** workflow, with three documents in [`.kiro/specs/reponecromancer/`](.kiro/specs/reponecromancer/):

- **`requirements.md`**: 7 requirements with user stories and EARS acceptance criteria (`WHEN ... THE system SHALL ...`). Each requirement went through a refinement pass that replaced vague wording with measurable limits such as timeouts, maximum sizes and exact error codes.
- **`design.md`**: architecture, module interfaces, data models, an error table and 19 correctness properties (URL round-trip, pull request filtering, monster validation and others), each linked to the requirements it validates.
- **`tasks.md`**: an implementation plan in dependency order. Kiro queued the tasks and a sub-agent executed each one. Tasks with no dependency on each other ran in parallel, such as the URL parser, the GitHub client and the validation. Property-based and unit tests are optional tasks.

In practice, decisions such as "a single Gemini call", "the server overwrites `issueUrl`" and "a repository with no issues returns 200 without calling Gemini" were recorded before any code existed. The plan's checkpoints run `tsc`, `eslint` and `build`.

### Steering

[`.kiro/steering/theme-guidelines.md`](.kiro/steering/theme-guidelines.md) uses `inclusion: always`, so Kiro reads it in every interaction. It fixes the Frankenstein architecture, the palette (`#0a0a0f`, purple and emerald), the typography (serif titles, monospace technical text), the tone of messages and security rules such as keeping the Gemini key on the server. New code therefore keeps the same identity without repeating the context in every request.

### Direct chat, outside the spec

Two small changes were made through chat with no task: `suppressHydrationWarning` on `<body>`, and the stats bar with the Banish All button.

## Limitations

- The optional tests in `tasks.md` have not been written yet.
- The unauthenticated GitHub API has a low hourly request limit. When it is reached, the app shows a themed rate-limit message.
- Voice quality and language depend on the voices installed in the browser.