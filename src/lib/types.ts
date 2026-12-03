export type ThreatLevel = "Low" | "Cursed" | "Apocalyptic";

/** Item bruto retornado pela GitHub REST API. */
export interface RawIssue {
  title: string;
  body: string | null;
  html_url: string;
  pull_request?: unknown;
}

/** Issue normalizada (uso interno no servidor). */
export interface Issue {
  title: string;
  body: string;
  url: string;
}

/** Saída bruta do Gemini, antes da validação. */
export interface MonsterDraft {
  monsterName: string;
  monsterClass: string;
  hp: number;
  threatLevel: ThreatLevel;
  lore: string;
  banishmentSpell: string;
}

/** Contrato de API e de UI. */
export interface Monster extends MonsterDraft {
  issueUrl: string;
}
