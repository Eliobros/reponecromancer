# Implementation Plan: RepoNecromancer

## Overview

Implementação incremental em TypeScript sobre o projeto Next.js existente (`src/app`). A ordem é: infraestrutura e tipos compartilhados, módulos de servidor puros (URL_Parser, GitHub_Client, validação, Gemini_Client), Route Handler `POST /api/summon`, e por fim os componentes de cliente (Themed_Error, Narrator, Monster_Card, Bestiary, Summon_Form, Summon_Screen) ligados em `page.tsx`. Cada módulo é conectado ao seguinte, sem código órfão. Os testes de propriedade usam fast-check com Vitest e cada propriedade fica em seu próprio arquivo `*.pN.test.ts(x)`, o que permite execução em paralelo.

## Tasks

- [x] 1. Preparar infraestrutura e tipos compartilhados
  - [x] 1.1 Instalar dependências e configurar testes
    - Instalar `@google/genai` e `lucide-react` (dependências) e `vitest`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `fast-check` (dev)
    - Criar `vitest.config.ts` (ambiente jsdom, alias `@/` para `src/`) e o script `"test": "vitest --run"` em `package.json`
    - Criar `.env.example` com `GEMINI_API_KEY=` vazio e garantir que `.env.local` está no `.gitignore`
    - _Requirements: 4.11, 4.12_

  - [x] 1.2 Criar `src/lib/errors.ts` e tipos de domínio
    - Definir `ErrorCode` e a classe `AppError` com `code` e `httpStatus`
    - Definir os tipos `Issue`, `RawIssue`, `MonsterDraft`, `Monster` e `ThreatLevel` em `src/lib/types.ts`
    - _Requirements: 2.4, 3.5, 3.6, 3.8, 4.8, 4.9, 4.10, 7.8_

- [x] 2. Implementar o URL_Parser
  - [x] 2.1 Criar `src/lib/url-parser.ts` com `parseRepoUrl`
    - Validar tipo, tamanho (≤ 2048), esquema `http(s)`, host `github.com`/`www.github.com`
    - Extrair os dois primeiros segmentos do caminho, remover um único `.git` final e validar contra `/^[A-Za-z0-9._-]{1,100}$/`, rejeitando `.` e `..` como `repo`
    - Lançar `AppError("INVALID_URL", 400)` em qualquer violação
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [ ]* 2.2 Escrever teste de propriedade para invariância de forma da URL
    - **Property 2: Invariância de forma da URL do GitHub**
    - Arquivo: `src/lib/__tests__/url-parser.p2.test.ts`
    - **Validates: Requirements 2.1, 2.2, 2.3**

  - [ ]* 2.3 Escrever teste de propriedade para round-trip de URL
    - **Property 3: Round-trip de formatação e extração de URL**
    - Arquivo: `src/lib/__tests__/url-parser.p3.test.ts`
    - **Validates: Requirements 2.6**

  - [ ]* 2.4 Escrever teste de propriedade para URLs estruturalmente inválidas
    - **Property 4: Rejeição de URLs estruturalmente inválidas**
    - Arquivo: `src/lib/__tests__/url-parser.p4.test.ts`
    - **Validates: Requirements 2.4**

  - [ ]* 2.5 Escrever teste de propriedade para owner/repo fora do alfabeto
    - **Property 5: Rejeição de owner/repo fora do alfabeto permitido**
    - Arquivo: `src/lib/__tests__/url-parser.p5.test.ts`
    - **Validates: Requirements 2.5**

- [x] 3. Implementar o GitHub_Client
  - [x] 3.1 Criar `src/lib/github-client.ts` com `fetchOpenIssues`
    - Chamar `https://api.github.com/repos/{owner}/{repo}/issues` com `state=open`, `sort=created`, `direction=desc`, `per_page=30`, sem autenticação e com timeout de 10 s
    - Descartar itens com `pull_request`, limitar a 5 issues, normalizar `body` nulo para `""` e truncar em 2000 caracteres
    - Paginar via header `Link` (`rel="next"`) até 3 páginas, parando ao atingir 5 issues
    - Mapear 404 → `REPO_NOT_FOUND`, 403/429 com `x-ratelimit-remaining: 0` → `GITHUB_RATE_LIMIT`, demais 4xx, 5xx, rede e timeout → `GITHUB_UNAVAILABLE`
    - Aceitar `fetchImpl` injetável para testes
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_

  - [ ]* 3.2 Escrever teste de propriedade para filtragem e limites de issues
    - **Property 6: Filtragem de pull requests e limites de issues**
    - Arquivo: `src/lib/__tests__/github-client.p6.test.ts`
    - **Validates: Requirements 3.2, 3.3, 3.9**

  - [ ]* 3.3 Escrever teste de propriedade para paginação limitada
    - **Property 7: Paginação limitada e parada antecipada**
    - Arquivo: `src/lib/__tests__/github-client.p7.test.ts`
    - **Validates: Requirements 3.4**

  - [ ]* 3.4 Escrever teste de propriedade para mapeamento de status 4xx
    - **Property 8: Mapeamento de status HTTP do GitHub para erros de domínio**
    - Arquivo: `src/lib/__tests__/github-client.p8.test.ts`
    - **Validates: Requirements 3.10**

  - [ ]* 3.5 Escrever testes de unidade do GitHub_Client
    - Cobrir 404, 403/429 com rate limit zerado, 5xx, erro de rede, timeout e 0 issues após o filtro
    - Arquivo: `src/lib/__tests__/github-client.test.ts`
    - _Requirements: 3.5, 3.6, 3.7, 3.8_

- [x] 4. Implementar a validação de Monsters
  - [x] 4.1 Criar `src/lib/monster-validation.ts` com `validateMonster`
    - Validar `monsterName` (1–100), `monsterClass` (1–50), `hp` inteiro (100–1000), `threatLevel` do enum, `lore` com exatamente 2 frases e ≤ 500 caracteres, `banishmentSpell` (1–300)
    - Sobrescrever `issueUrl` com a URL da issue de origem
    - Lançar `AppError("GEMINI_INVALID_RESPONSE", 502)` em violações
    - _Requirements: 4.3, 4.4_

  - [ ]* 4.2 Escrever teste de propriedade para validação completa de MonsterDraft
    - **Property 9: Validação completa de um MonsterDraft**
    - Arquivo: `src/lib/__tests__/monster-validation.p9.test.ts`
    - **Validates: Requirements 4.3**

  - [ ]* 4.3 Escrever teste de propriedade para sobrescrita de `issueUrl`
    - **Property 10: issueUrl sempre sobrescrito**
    - Arquivo: `src/lib/__tests__/monster-validation.p10.test.ts`
    - **Validates: Requirements 4.4**

  - [ ]* 4.4 Escrever teste de propriedade para round-trip JSON de Monsters
    - **Property 12: Round-trip de serialização JSON de Monsters**
    - Arquivo: `src/lib/__tests__/monster-serialization.p12.test.ts`
    - **Validates: Requirements 4.13**

- [x] 5. Implementar o Gemini_Client
  - [x] 5.1 Criar `src/lib/gemini-client.ts` com `generateMonsters`
    - Ler `GEMINI_API_KEY` apenas no servidor e lançar `SERVER_MISCONFIGURED` (500) se ausente ou vazia, antes de instanciar o cliente
    - Montar um único prompt com todas as issues, em inglês, tom sombrio de RPG, com instruções de `hp`, `threatLevel`, `lore` (2 frases) e `banishmentSpell` (até 2 frases)
    - Chamar `ai.models.generateContent` com `responseMimeType: "application/json"` e `responseSchema` (array dos 6 campos), timeout de 30 s
    - Repetir uma vez se o JSON for inválido, violar o schema ou tiver quantidade diferente de itens; depois lançar `GEMINI_INVALID_RESPONSE`
    - Mapear rede, timeout e quota para `GEMINI_UNAVAILABLE` sem retry
    - Aceitar `client` e `apiKey` injetáveis
    - _Requirements: 4.1, 4.2, 4.5, 4.6, 4.8, 4.9, 4.10, 4.11_

  - [ ]* 5.2 Escrever testes de unidade do Gemini_Client
    - Cobrir falha seguida de sucesso, falha seguida de falha, erro de rede/timeout/quota sem retry, chave ausente e presença dos 6 campos no schema e das instruções no prompt
    - Arquivo: `src/lib/__tests__/gemini-client.test.ts`
    - _Requirements: 4.2, 4.5, 4.6, 4.8, 4.9, 4.10_

- [x] 6. Implementar o Route Handler `POST /api/summon`
  - [x] 6.1 Criar `src/app/api/summon/route.ts`
    - Ler `{ repoUrl }`, chamar `parseRepoUrl`, `fetchOpenIssues` e `generateMonsters` e aplicar `validateMonster` a cada item, nesta ordem
    - Responder `200 { monsters: [], code: "NO_OPEN_ISSUES" }` quando não houver issues, sem chamar o Gemini
    - Converter qualquer `AppError` em `{ code }` com o status HTTP correspondente, sem expor mensagens internas, e registrar erros inesperados com `console.error`
    - _Requirements: 2.4, 3.5, 3.6, 3.7, 3.8, 4.4, 4.7, 4.8, 4.9, 4.10, 4.11, 7.8_

  - [ ]* 6.2 Escrever teste de propriedade para correspondência posicional
    - **Property 11: Correspondência posicional entre issues e monstros**
    - Arquivo: `src/app/api/summon/__tests__/route.p11.test.ts`
    - **Validates: Requirements 4.7**

  - [ ]* 6.3 Escrever testes de unidade da rota
    - Verificar status e código para cada erro, que o GitHub não é chamado com URL inválida, que o Gemini não é chamado em erros do GitHub ou com 0 issues, e que a resposta nunca contém stack trace nem a chave de API
    - Arquivo: `src/app/api/summon/__tests__/route.test.ts`
    - _Requirements: 2.4, 3.5, 3.6, 3.7, 3.8, 4.10, 4.11, 7.8_

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Implementar a interface do usuário
  - [x] 8.1 Criar `src/components/themed-error.tsx`
    - Mapa estático `code → mensagem temática`, incluindo `NETWORK_ERROR` e o erro genérico para códigos desconhecidos
    - A mensagem de `INVALID_URL` deve conter literalmente `https://github.com/owner/repo`
    - Botão "Try Again" (via `onRetry`) apenas para `GITHUB_UNAVAILABLE`, `GEMINI_UNAVAILABLE`, `GEMINI_INVALID_RESPONSE`, `SERVER_MISCONFIGURED`, `NETWORK_ERROR` e códigos desconhecidos
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8_

  - [x] 8.2 Criar `src/hooks/use-narrator.ts`
    - Registro singleton em módulo para garantir uma única narração ativa
    - `toggle` inicia com `pitch` 0.8 e `rate` 0.95, para a narração do mesmo card e cancela a de outro card antes de iniciar
    - `onend` e `onerror` limpam o estado, e `onerror` ativa `speechError`
    - `isSupported` detecta `window.speechSynthesis`, `toggle` é no-op com `lore` vazio, e `cancelAllNarration()` exportado para desmontagem e nova invocação
    - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10_

  - [x] 8.3 Criar `src/components/monster-card.tsx` e o utilitário `src/lib/hp.ts`
    - Função `hpToPercent(hp)` com limite entre 0 e 100, usada pela HP_Bar
    - Exibir todos os campos, link para `issueUrl` com `target="_blank"` e `rel="noopener noreferrer"`, e placeholder temático para textos vazios
    - Ícone e cor distintos por `threatLevel` com `lucide-react`; fundo `#0a0a0f`, borda roxa ou esmeralda, títulos em `font-serif`, `banishmentSpell` em `font-mono`, texto mínimo de 14px
    - Integrar `useNarrator`: "Hear Lore"/"Stop Lore", Audio_Indicator animado, botão desabilitado sem suporte (com mensagem temática) ou com `lore` vazio, e Themed_Error em caso de `speechError`
    - _Requirements: 5.3, 5.4, 5.5, 5.6, 5.7, 5.10, 6.1, 6.3, 6.7, 6.8, 6.10_

  - [x] 8.4 Criar `src/components/bestiary.tsx`
    - Renderizar um `MonsterCard` por monstro, na ordem recebida, em grid responsivo sem rolagem horizontal (360px a 1920px)
    - Não renderizar cards para lista vazia
    - _Requirements: 5.1, 5.2, 5.10_

  - [x] 8.5 Criar `src/components/summon-form.tsx`
    - Input controlado com `maxLength={200}`, botão "Summon Monsters" e exatamente 3 Example_Buttons (ex.: `facebook/react`, `vercel/next.js`, `microsoft/vscode`), em moldura de altar/grimório
    - Desabilitar todos os botões e mostrar indicador de carregamento temático durante `loading`
    - Entrada vazia ou em branco: erro local temático, foco no input e nenhuma chamada a `onSummon`
    - Example_Button preenche o input e chama `onSummon` imediatamente
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_

  - [x] 8.6 Criar `src/components/summon-screen.tsx` e ligar em `src/app/page.tsx`
    - Estado `status`, `monsters`, `errorCode` e `lastRepoUrl`
    - `handleSummon`: remover o erro anterior em até 100 ms, chamar `cancelAllNarration()`, enviar `POST /api/summon` com `repoUrl` sem espaços nas pontas e timeout de 90 s
    - Sucesso com `monsters` não vazio substitui os cards. Sucesso com `NO_OPEN_ISSUES` ou erro limpa os cards anteriores (`monsters = []`) e mostra no máximo um Themed_Error. "Try Again" reenvia `lastRepoUrl` e a URL permanece no input
    - Aplicar estilo global sombrio (fundo `#0a0a0f`) em `globals.css` e `layout.tsx`, e atualizar `page.tsx` para renderizar `<SummonScreen />`
    - _Requirements: 1.2, 1.7, 5.1, 5.2, 5.8, 5.9, 6.9, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.9, 7.10_

  - [ ]* 8.7 Escrever teste de propriedade para código de erro desconhecido
    - **Property 18: Mapeamento de código de erro desconhecido para erro genérico**
    - Arquivo: `src/components/__tests__/themed-error.p18.test.tsx`
    - **Validates: Requirements 7.5, 7.7**

  - [ ]* 8.8 Escrever testes de unidade do Narrator
    - Cobrir início com pitch/rate corretos, parada no mesmo card, erro de síntese, cancelamento ao desmontar, lore vazio e ausência de `speechSynthesis`
    - Arquivo: `src/hooks/__tests__/use-narrator.test.ts`
    - _Requirements: 6.2, 6.4, 6.6, 6.7, 6.8, 6.9, 6.10_

  - [ ]* 8.9 Escrever teste de propriedade para o clamp da HP_Bar
    - **Property 16: Clamp da largura da HP_Bar**
    - Arquivo: `src/lib/__tests__/hp.p16.test.ts`
    - **Validates: Requirements 5.6**

  - [ ]* 8.10 Escrever teste de propriedade para placeholders de campos vazios
    - **Property 14: Placeholder para campos de texto vazios**
    - Arquivo: `src/components/__tests__/monster-card.p14.test.tsx`
    - **Validates: Requirements 5.4**

  - [ ]* 8.11 Escrever teste de propriedade para exclusividade de narração
    - **Property 17: Exclusividade de narração entre Monster_Cards**
    - Arquivo: `src/components/__tests__/monster-card.p17.test.tsx`
    - **Validates: Requirements 6.3, 6.5**

  - [ ]* 8.12 Escrever teste de propriedade para renderização do Bestiary
    - **Property 13: Renderização completa e ordenada do Bestiary**
    - Arquivo: `src/components/__tests__/bestiary.p13.test.tsx`
    - **Validates: Requirements 5.1, 5.3**

  - [ ]* 8.13 Escrever teste de propriedade e testes de unidade do Summon_Form
    - **Property 1: Rejeição de URL vazia ou em branco**
    - Incluir testes de unidade para os 3 Example_Buttons, desabilitação durante `loading` e `maxLength` de 200
    - Arquivo: `src/components/__tests__/summon-form.p1.test.tsx`
    - **Validates: Requirements 1.6**
    - _Requirements: 1.1, 1.3, 1.4, 1.5_

  - [ ]* 8.14 Escrever teste de propriedade para substituição ou limpeza do Bestiary
    - **Property 15: Substituição ou limpeza do Bestiary após nova invocação**
    - Arquivo: `src/components/__tests__/summon-screen.p15.test.tsx`
    - **Validates: Requirements 5.8, 5.9**

  - [ ]* 8.15 Escrever teste de propriedade para no máximo um Themed_Error
    - **Property 19: No máximo um Themed_Error visível**
    - Arquivo: `src/components/__tests__/summon-screen.p19.test.tsx`
    - **Validates: Requirements 7.9**

  - [ ]* 8.16 Escrever testes de unidade do Summon_Screen
    - Cobrir mensagens por código de erro, "Try Again" reenviando a mesma URL, erro de rede e timeout de 90 s, remoção do erro anterior em até 100 ms (fake timers) e preservação da URL no input
    - Arquivo: `src/components/__tests__/summon-screen.test.tsx`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.10_

- [x] 9. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tarefas marcadas com `*` são opcionais e podem ser puladas para um MVP mais rápido
- Cada tarefa referencia requisitos específicos para rastreabilidade
- Os checkpoints garantem validação incremental
- Testes de propriedade validam propriedades universais de corretude (mínimo de 100 execuções cada, com fast-check)
- Testes de unidade validam exemplos e casos de borda
- Os módulos de servidor recebem `fetch` e o cliente Gemini por injeção para testes sem rede real

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1", "3.1", "4.1", "5.1", "8.1", "8.2"] },
    { "id": 3, "tasks": ["2.2", "2.3", "2.4", "2.5", "3.2", "3.3", "3.4", "3.5", "4.2", "4.3", "4.4", "5.2", "6.1", "8.3", "8.7", "8.8"] },
    { "id": 4, "tasks": ["6.2", "6.3", "8.4", "8.5", "8.9", "8.10", "8.11"] },
    { "id": 5, "tasks": ["8.6", "8.12", "8.13"] },
    { "id": 6, "tasks": ["8.14", "8.15", "8.16"] }
  ]
}
```
