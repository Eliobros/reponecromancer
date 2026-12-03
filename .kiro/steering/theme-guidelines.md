---
inclusion: always
---

# RepoNecromancer: Theme Guidelines

This document guides all new code and copy in the project. The Kiroween category is **Frankenstein**: the app is a creature stitched together from parts with different origins.

## Frankenstein architecture

Each external service is a "body part" wired in by small, pure modules in `src/lib/`.

| Part | Origin | Module | Role |
| --- | --- | --- | --- |
| Corpse | Public GitHub REST API | `github-client.ts` | Supplies open issues (pull requests excluded) |
| Lightning | Google Gemini (`@google/genai`) | `gemini-client.ts` | Brings the text to life and returns structured JSON |
| Voice | Browser Web Speech API | `hooks/use-narrator.ts` | Narrates the lore at no API cost |
| Surgeon | Next.js Route Handler | `app/api/summon/route.ts` | Orchestrates parse, fetch, generation, validation |
| Skin | Tailwind + Lucide | `components/*` | Cards, altar and icons |

Architecture rules:
- Modules in `src/lib/` import neither React nor each other. Only the route stitches them together.
- Failures travel as `AppError` with a closed `ErrorCode` set (`src/lib/errors.ts`). The route returns only the `code`, never an internal message.
- `GEMINI_API_KEY` is read on the server only. Never expose it through `NEXT_PUBLIC_`.
- The server validates everything Gemini returns (`monster-validation.ts`) and overwrites `issueUrl` with the issue's real `html_url`.
- The screen keeps a single error slot (`ThemedError`) in `summon-screen.tsx`.
- External clients accept injectable dependencies (`fetchImpl`, `client`) for testing.

## Gothic visual identity

- Background: `#0a0a0f`. Base text: `text-gray-200`.
- Borders: purple (`purple-500`) and emerald (`emerald-400`), 1px or thicker.
- Titles use a serif font (`font-serif`). Technical text such as `banishmentSpell`, numbers and HP uses `font-mono`.
- Text is at least 14px. No horizontal scrolling from 360px to 1920px.
- Threat: `Low` uses `Skull`, `Cursed` uses `Flame`, `Apocalyptic` uses `Biohazard` (Lucide), each with its own color.
- Narration shows the audio indicator (`Volume2` with `animate-pulse`) and toggles the button between "Hear Lore" and "Stop Lore". Pitch 0.8, rate 0.95.
- The Bestiary stats bar shows the monster count and Total HP, plus the "Banish All" button.

## Tone of voice

- UI text is in English, dark and short: "Summon Monsters", "Banish All", "Hear Lore".
- Error messages are RPG-themed but say what to do next. Examples: repository not found or private, GitHub rate limit reached, no monsters dwell here.
- Never show stack traces, keys, file paths or exception messages.
- Monsters (name, class, lore) are generated in English, with a lore of exactly 2 sentences.

## Code conventions

- Strict TypeScript. Use `"use client"` only when state or browser APIs are needed.
- Code comments may cite the requirement they satisfy, such as `(Req 7.9)`.
- Behavior changes start in `.kiro/specs/reponecromancer/`: requirement, design, then task.
- Save files as UTF-8 without BOM.