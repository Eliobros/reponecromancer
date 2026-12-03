import { GoogleGenAI, Type } from "@google/genai";
import { AppError } from "./errors";
import type { MonsterDraft, ThreatLevel } from "./types";

export type { MonsterDraft } from "./types";

const MODEL = "gemini-2.5-flash";
const TIMEOUT_MS = 30000;
const THREAT_LEVELS: readonly ThreatLevel[] = ["Low", "Cursed", "Apocalyptic"];

export const MONSTER_FIELDS = [
  "monsterName",
  "monsterClass",
  "hp",
  "threatLevel",
  "lore",
  "banishmentSpell",
] as const;

export const monsterResponseSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      monsterName: { type: Type.STRING },
      monsterClass: { type: Type.STRING },
      hp: { type: Type.INTEGER },
      threatLevel: { type: Type.STRING, enum: [...THREAT_LEVELS] },
      lore: { type: Type.STRING },
      banishmentSpell: { type: Type.STRING },
    },
    required: [...MONSTER_FIELDS],
  },
};

export function buildPrompt(issues: { title: string; body: string }[]): string {
  const list = issues
    .map((i, n) => `### Issue ${n + 1}\nTitle: ${i.title}\nBody:\n${i.body}`)
    .join("\n\n");
  return [
    `You are a dark-fantasy RPG bestiary author. Turn each of the ${issues.length} GitHub issues below into one monster.`,
    `Return a JSON array with exactly ${issues.length} objects, in the same order as the issues.`,
    "Each object has: monsterName, monsterClass, hp, threatLevel, lore, banishmentSpell.",
    "Write monsterName, monsterClass and lore in English, in a grim, dark RPG tone.",
    "monsterName: 1-100 characters. monsterClass: 1-50 characters.",
    "hp: an integer from 100 to 1000, proportional to the severity of the issue.",
    "threatLevel: one of Low, Cursed, Apocalyptic, consistent with hp (Low 100-399, Cursed 400-699, Apocalyptic 700-1000).",
    "lore: exactly 2 sentences, at most 500 characters.",
    "banishmentSpell: a technical summary of how to fix the issue, at most 2 sentences and 300 characters.",
    "",
    list,
  ].join("\n");
}

function isDraft(value: unknown): value is MonsterDraft {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.monsterName === "string" &&
    typeof v.monsterClass === "string" &&
    typeof v.hp === "number" &&
    typeof v.threatLevel === "string" &&
    (THREAT_LEVELS as readonly string[]).includes(v.threatLevel) &&
    typeof v.lore === "string" &&
    typeof v.banishmentSpell === "string"
  );
}

function parseDrafts(text: string | undefined, expected: number): MonsterDraft[] | null {
  if (!text) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== expected) return null;
  if (!parsed.every(isDraft)) return null;
  return parsed.map((p) => ({
    monsterName: p.monsterName,
    monsterClass: p.monsterClass,
    hp: p.hp,
    threatLevel: p.threatLevel,
    lore: p.lore,
    banishmentSpell: p.banishmentSpell,
  }));
}

export async function generateMonsters(
  issues: { title: string; body: string }[],
  deps?: { client?: GoogleGenAI; apiKey?: string },
): Promise<MonsterDraft[]> {
  const apiKey = deps?.apiKey ?? process.env.GEMINI_API_KEY;
  if (!deps?.client && (!apiKey || apiKey.trim() === "")) {
    throw new AppError("SERVER_MISCONFIGURED", 500);
  }
  const client = deps?.client ?? new GoogleGenAI({ apiKey: apiKey as string });
  const prompt = buildPrompt(issues);

  for (let attempt = 0; attempt < 2; attempt++) {
    let text: string | undefined;
    try {
      const response = await client.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: monsterResponseSchema,
          abortSignal: AbortSignal.timeout(TIMEOUT_MS),
        },
      });
      text = response.text;
    } catch {
      throw new AppError("GEMINI_UNAVAILABLE", 502);
    }
    const drafts = parseDrafts(text, issues.length);
    if (drafts) return drafts;
  }
  throw new AppError("GEMINI_INVALID_RESPONSE", 502);
}
