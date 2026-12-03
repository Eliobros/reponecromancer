import { AppError } from "./errors";
import type { Monster, ThreatLevel } from "./types";

const THREAT_LEVELS: readonly ThreatLevel[] = ["Low", "Cursed", "Apocalyptic"];

// Abreviações comuns cujo ponto final não encerra uma frase.
const ABBREVIATIONS = /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e)\./gi;

function invalid(): never {
  throw new AppError("GEMINI_INVALID_RESPONSE", 502);
}

function isStringInRange(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

/** Conta frases: segmentos separados por terminadores (.!?) seguidos de espaço ou fim. */
export function countSentences(text: string): number {
  const cleaned = text.replace(ABBREVIATIONS, (m) => m.replace(/\./g, "\u0000"));
  const trimmed = cleaned.trim();
  if (trimmed === "") return 0;
  return trimmed.split(/(?<=[.!?])\s+/).filter((s) => s.trim() !== "").length;
}

/**
 * Valida um MonsterDraft vindo do Gemini e devolve um Monster com `issueUrl`
 * sobrescrito pela URL da issue de origem.
 * @throws AppError("GEMINI_INVALID_RESPONSE", 502) em qualquer violação.
 */
export function validateMonster(draft: unknown, issueUrl: string): Monster {
  if (typeof draft !== "object" || draft === null || Array.isArray(draft)) invalid();
  const d = draft as Record<string, unknown>;

  if (!isStringInRange(d.monsterName, 1, 100)) invalid();
  if (!isStringInRange(d.monsterClass, 1, 50)) invalid();
  if (typeof d.hp !== "number" || !Number.isInteger(d.hp) || d.hp < 100 || d.hp > 1000) invalid();
  if (typeof d.threatLevel !== "string" || !THREAT_LEVELS.includes(d.threatLevel as ThreatLevel)) {
    invalid();
  }
  if (!isStringInRange(d.lore, 1, 500) || countSentences(d.lore) !== 2) invalid();
  if (!isStringInRange(d.banishmentSpell, 1, 300)) invalid();

  return {
    monsterName: d.monsterName,
    monsterClass: d.monsterClass,
    hp: d.hp,
    threatLevel: d.threatLevel as ThreatLevel,
    lore: d.lore,
    banishmentSpell: d.banishmentSpell,
    issueUrl,
  };
}
