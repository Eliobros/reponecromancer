"use client";

import { useId } from "react";
import { Biohazard, Flame, Skull, Volume2, type LucideIcon } from "lucide-react";
import { hpToPercent } from "@/lib/hp";
import type { Monster, ThreatLevel } from "@/lib/types";
import { useNarrator } from "@/hooks/use-narrator";
import { ThemedError } from "@/components/themed-error";

export const PLACEHOLDER = "— unknown —";

const THREAT_STYLES: Record<
  ThreatLevel,
  { Icon: LucideIcon; text: string; bar: string }
> = {
  Low: { Icon: Skull, text: "text-emerald-400", bar: "bg-emerald-500" },
  Cursed: { Icon: Flame, text: "text-purple-400", bar: "bg-purple-500" },
  Apocalyptic: { Icon: Biohazard, text: "text-red-500", bar: "bg-red-600" },
};

function textOrPlaceholder(value: string | null | undefined): string {
  return typeof value === "string" && value.trim() !== "" ? value : PLACEHOLDER;
}

export interface MonsterCardProps {
  monster: Monster;
}

export function MonsterCard({ monster }: MonsterCardProps) {
  const cardId = useId();
  const hasLore =
    typeof monster.lore === "string" && monster.lore.trim() !== "";
  const { isSpeaking, isSupported, supportChecked, speechError, toggle } =
    useNarrator(cardId, hasLore ? monster.lore : "");

  const threat = THREAT_STYLES[monster.threatLevel] ?? THREAT_STYLES.Low;
  const ThreatIcon = threat.Icon;
  const percent = hpToPercent(monster.hp);
  const borderColor =
    monster.threatLevel === "Low" ? "border-emerald-700" : "border-purple-700";
  // Só declara indisponibilidade após a montagem confirmar (evita flash no 1º quadro).
  const unsupported = supportChecked && !isSupported;

  return (
    <article
      data-testid="monster-card"
      className={`flex min-w-0 flex-col gap-3 rounded-lg border ${borderColor} bg-[#0a0a0f] p-4 text-[14px] text-zinc-200 break-words`}
    >
      <header className="flex flex-col gap-1">
        <h3 className="font-serif text-xl text-zinc-100">
          {textOrPlaceholder(monster.monsterName)}
        </h3>
        <p className="font-serif italic text-zinc-400">
          {textOrPlaceholder(monster.monsterClass)}
        </p>
        <p
          data-testid="threat-level"
          className={`flex items-center gap-1 ${threat.text}`}
        >
          <ThreatIcon aria-hidden="true" size={16} />
          <span>{monster.threatLevel}</span>
        </p>
      </header>

      <div>
        <div className="mb-1 flex justify-between">
          <span>HP</span>
          <span data-testid="hp-value">{monster.hp}</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded bg-zinc-800">
          <div
            data-testid="hp-bar-fill"
            className={`h-full ${threat.bar}`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <p data-testid="lore">{textOrPlaceholder(monster.lore)}</p>

      <p className="font-mono text-emerald-300" data-testid="banishment-spell">
        {textOrPlaceholder(monster.banishmentSpell)}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          disabled={!hasLore || unsupported}
          className="flex items-center gap-2 rounded border border-purple-700 px-3 py-1 hover:bg-purple-900/40 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSpeaking ? "Stop Lore" : "Hear Lore"}
        </button>
        {isSpeaking && (
          <span
            data-testid="audio-indicator"
            className="flex items-center text-purple-400 animate-pulse"
            aria-label="Narration playing"
          >
            <Volume2 aria-hidden="true" size={18} />
          </span>
        )}
      </div>

      {unsupported && (
        <p data-testid="speech-unsupported" className="text-zinc-400">
          The spirits are mute here. Your browser cannot speak the lore aloud.
        </p>
      )}

      {speechError && <ThemedError code="SPEECH_ERROR" />}

      <a
        href={monster.issueUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="text-purple-300 underline hover:text-purple-200"
      >
        View the cursed issue
      </a>
    </article>
  );
}

export default MonsterCard;
