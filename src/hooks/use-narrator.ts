"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

interface ActiveNarration {
  id: string;
  utterance: SpeechSynthesisUtterance;
  /** Resets the owning hook instance's state (isSpeaking = false). */
  reset: () => void;
}

// Module-level singleton: only one narration may be active across all cards (Req 6.5).
let activeNarration: ActiveNarration | null = null;

function hasSpeechSynthesis(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Cancels the active narration (if any). Detaches listeners first so the
 * browser's "canceled"/"interrupted" error event is not reported as a failure.
 */
const subscribeNoop = () => () => {};
export function cancelAllNarration(): void {
  const current = activeNarration;
  activeNarration = null;
  if (!current) return;
  current.utterance.onend = null;
  current.utterance.onerror = null;
  if (hasSpeechSynthesis()) {
    window.speechSynthesis.cancel();
  }
  current.reset();
}

export function useNarrator(
  cardId: string,
  lore: string
): {
  isSpeaking: boolean;
  isSupported: boolean;
  /** false até a montagem confirmar a detecção; evita piscar "indisponível" no 1º quadro. */
  supportChecked: boolean;
  speechError: boolean;
  toggle: () => void;
} {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState(false);
  // Tri-valor: null on server/hydration, true/false after mount (Req 6.7).
  const support = useSyncExternalStore<boolean | null>(
    subscribeNoop,
    hasSpeechSynthesis,
    () => null
  );
  const mounted = useRef(true);

  // Cancel this card's narration on unmount (Req 6.9).
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (activeNarration?.id === cardId) {
        cancelAllNarration();
      }
    };
  }, [cardId]);

  const toggle = useCallback(() => {
    if (!lore || lore.trim() === "") return; // Req 6.10
    if (!hasSpeechSynthesis()) return; // Req 6.7

    setSpeechError(false);

    // Same card already narrating: stop (Req 6.6).
    if (activeNarration?.id === cardId) {
      cancelAllNarration();
      return;
    }

    // Another card narrating: cancel it first (Req 6.5).
    cancelAllNarration();

    const utterance = new SpeechSynthesisUtterance(lore);
    utterance.pitch = 0.8;
    utterance.rate = 0.95;

    const reset = () => {
      if (mounted.current) setIsSpeaking(false);
    };
    const entry: ActiveNarration = { id: cardId, utterance, reset };

    utterance.onend = () => {
      if (activeNarration === entry) activeNarration = null;
      reset();
    };
    utterance.onerror = () => {
      if (activeNarration === entry) activeNarration = null;
      reset();
      if (mounted.current) setSpeechError(true);
    };

    activeNarration = entry;
    setIsSpeaking(true);
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      activeNarration = null;
      setIsSpeaking(false);
      setSpeechError(true);
    }
  }, [cardId, lore]);

  return {
    isSpeaking,
    isSupported: support === true,
    supportChecked: support !== null,
    speechError,
    toggle,
  };
}
