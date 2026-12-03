# Design Document

## Overview

RepoNecromancer é uma aplicação Next.js (App Router) de tela única que transforma issues abertas de um repositório público do GitHub em monstros de RPG. O fluxo é: o usuário envia uma URL de repositório pelo Summon_Form; o frontend chama `POST /api/summon`; o Route Handler no servidor extrai `owner`/`repo`, busca issues na GitHub REST API pública, envia os dados ao Google Gemini (`@google/genai`) solicitando uma resposta JSON estruturada, valida o resultado e devolve um array de Monsters; o frontend renderiza o Bestiary com Monster_Cards e permite narrar a lore de cada monstro via Web Speech API.

Toda a lógica que toca segredos (GEMINI_API_KEY) e chamadas de rede externas (GitHub, Gemini) roda exclusivamente no servidor, dentro do Route Handler e dos módulos que ele importa. O frontend é puramente apresentacional e de orquestração de estado de UI.

**Stack confirmada no projeto:** Next.js 16 (App Router, Route Handlers com `Request`/`Response` nativos), React 19, TypeScript, Tailwind CSS 4, `lucide-react`, `@google/genai` (SDK oficial, inicializado com `new GoogleGenAI({ apiKey })` e chamado via `ai.models.generateContent({ model, contents, config: { responseMimeType: "application/json", responseSchema } })` para obter JSON estruturado). Fontes: [README do pacote `@google/genai`](https://www.npmjs.com/package/@google/genai) instalado em `node_modules/@google/genai`, e `node_modules/next/dist/docs/app/api-reference/file-conventions/route.md` (convenção de Route Handlers do Next.js instalado neste projeto, que difere de versões mais antigas).

## Architecture

### Visão em camadas

```mermaid
flowchart TD
    subgraph Client["Cliente (Browser)"]
        SF[Summon_Form]
        BE[Bestiary]
        MC[Monster_Card x N]
        NAR[useNarrator hook]
        SF --> BE --> MC --> NAR
    end

    subgraph Server["Servidor (Next.js Route Handler)"]
        RH["/api/summon route.ts"]
        PARSE[parseRepoUrl]
        GHC[GitHub_Client]
        VAL[validateMonster]
        GEM[Gemini_Client]
        RH --> PARSE
        RH --> GHC
        RH --> GEM
        RH --> VAL
    end

    subgraph External["Serviços Externos"]
        GH[(GitHub REST API)]
        GAI[(Google Gemini API)]
    end

    SF -- "POST /api/summon {repoUrl}" --> RH
    GHC -- "GET /repos/{owner}/{repo}/issues" --> GH
    GEM -- "generateContent" --> GAI
    RH -- "200 {monsters[]} | 4xx/5xx {error}" --> SF
```

### Fluxo de uma invocação (sequência)

```mermaid
sequenceDiagram
    participant U as Usuário
    participant F as Summon_Form (client)
    participant R as Route Handler (/api/summon)
    participant P as URL_Parser
    participant G as GitHub_Client
    participant V as Validação
    participant M as Gemini_Client

    U->>F: clica "Summon Monsters"
    F->>R: POST {repoUrl}
    R->>P: parseRepoUrl(repoUrl)
    alt URL inválida
        P-->>R: erro INVALID_URL
        R-->>F: 400 INVALID_URL
    else URL válida
        P-->>R: {owner, repo}
        R->>G: fetchOpenIssues(owner, repo)
        alt repo não encontrado
            G-->>R: erro REPO_NOT_FOUND
            R-->>F: 404 REPO_NOT_FOUND
        else rate limit
            G-->>R: erro GITHUB_RATE_LIMIT
            R-->>F: 429 GITHUB_RATE_LIMIT
        else indisponível
            G-->>R: erro GITHUB_UNAVAILABLE
            R-->>F: 502 GITHUB_UNAVAILABLE
        else 0 issues
            G-->>R: []
            R-->>F: 200 {monsters: [], code: NO_OPEN_ISSUES}
        else 1-5 issues
            G-->>R: issues[]
            R->>M: generateMonsters(issues)
            alt resposta inválida (após 1 retry)
                M-->>R: erro GEMINI_INVALID_RESPONSE
                R-->>F: 502 GEMINI_INVALID_RESPONSE
            else indisponível
                M-->>R: erro GEMINI_UNAVAILABLE
                R-->>F: 502 GEMINI_UNAVAILABLE
            else sucesso
                M-->>R: monsters brutos
                R->>V: validar + sobrescrever issueUrl
                V-->>R: monsters válidos
                R-->>F: 200 {monsters: [...]}
            end
        end
    end
    F->>U: renderiza Bestiary ou Themed_Error
```

### Decisões de arquitetura

- **Rota única `POST /api/summon`**: todo o processo (parse, GitHub, Gemini, validação) acontece em um único Route Handler orquestrador, com módulos puros importados para cada responsabilidade. Isso evita múltiplas viagens de rede do cliente e mantém `GEMINI_API_KEY` só no servidor (Requirement 4.11).
- **Módulos puros e testáveis separados do Route Handler**: `parseRepoUrl`, `fetchOpenIssues`, `generateMonsters` e `validateMonster` são funções puras ou com dependências injetáveis (fetch, cliente Gemini), para permitir testes unitários e de propriedade sem rede real.
- **Normalização de erros com `AppError`**: cada módulo lança um erro tipado com um `code` da lista fixa de códigos de erro do domínio; o Route Handler apenas mapeia `code -> status HTTP` e serializa a resposta. Isso garante que nenhuma mensagem interna (stack trace, chave de API) escape para o cliente (Requirement 7.8).
- **Client Components isolados**: `Summon_Form`, `Bestiary`, `Monster_Card` e o hook `useNarrator` são Client Components (`"use client"`), pois dependem de estado de UI e da Web Speech API, indisponível no servidor.
- **`page.tsx` como orquestrador de estado de tela**: mantém o estado de `monsters`, `status` (`idle | loading | success | error`) e `error` atual; options de retry guardam a última `repoUrl` enviada.

## Components and Interfaces

### Módulos de servidor

#### `src/lib/errors.ts`
```ts
export type ErrorCode =
  | "INVALID_URL"
  | "REPO_NOT_FOUND"
  | "GITHUB_RATE_LIMIT"
  | "GITHUB_UNAVAILABLE"
  | "NO_OPEN_ISSUES"
  | "GEMINI_INVALID_RESPONSE"
  | "GEMINI_UNAVAILABLE"
  | "SERVER_MISCONFIGURED";

export class AppError extends Error {
  constructor(public readonly code: ErrorCode, public readonly httpStatus: number, message?: string) {
    super(message ?? code);
  }
}
```
`NO_OPEN_ISSUES` não é lançado como erro (é um 200 com lista vazia), mas compartilha o mesmo vocabulário de `code` usado pelo frontend para selecionar o Themed_Error.

#### `src/lib/url-parser.ts` (URL_Parser)
- `parseRepoUrl(repoUrl: unknown): { owner: string; repo: string }`
- Responsabilidades (Requirement 2):
  1. Valida que `repoUrl` é string não vazia, ≤ 2048 caracteres.
  2. Faz `new URL(repoUrl)` (aceita apenas se não lançar); rejeita se não lançar `http://` ou `https://`.
  3. Valida host igual a `github.com` ou `www.github.com` (case-insensitive).
  4. Extrai os dois primeiros segmentos não vazios do `pathname` como `owner` e `repo`, ignorando segmentos adicionais, barras finais, query string e fragment (o próprio `URL` já separa query/fragment).
  5. Remove exatamente um sufixo `.git` final de `repo` (`repo.replace(/\.git$/, "")`, aplicado uma única vez).
  6. Valida `owner` e `repo` finais contra `/^[A-Za-z0-9._-]{1,100}$/` e rejeita `repo === "."` ou `repo === ".."`.
  7. Em qualquer violação, lança `AppError("INVALID_URL", 400)`.
- Função pura, sem I/O — ideal para testes de propriedade, incluindo o round-trip do Requirement 2.6.

#### `src/lib/github-client.ts` (GitHub_Client)
```ts
export interface RawIssue { title: string; body: string | null; html_url: string; pull_request?: unknown }
export interface Issue { title: string; body: string; url: string }

export async function fetchOpenIssues(
  owner: string,
  repo: string,
  deps?: { fetchImpl?: typeof fetch }
): Promise<Issue[]>
```
- Chama `GET https://api.github.com/repos/{owner}/{repo}/issues?state=open&sort=created&direction=desc&per_page=30`, sem header de autenticação, com timeout de 10s (via `AbortSignal.timeout(10000)`).
- Filtra itens com campo `pull_request` presente (Requirement 3.2).
- Pagina usando o header `Link` (`rel="next"`) enquanto houver menos de 5 issues filtradas e o total de páginas buscadas for < 3 (Requirement 3.4).
- Trunca `body` em 2000 caracteres e normaliza `null` para `""` (Requirements 3.3, 3.9).
- Mapeia status de resposta para erros:
  - `404` → `AppError("REPO_NOT_FOUND", 404)`
  - `403 | 429` com header `x-ratelimit-remaining === "0"` → `AppError("GITHUB_RATE_LIMIT", 429)`
  - outros `4xx`, erro de rede, timeout ou `5xx` → `AppError("GITHUB_UNAVAILABLE", 502)`
- Retorna no máximo 5 `Issue` (`{ title, body, url }`), preservando ordem de criação decrescente.

#### `src/lib/gemini-client.ts` (Gemini_Client)
```ts
export interface MonsterDraft {
  monsterName: string; monsterClass: string; hp: number;
  threatLevel: "Low" | "Cursed" | "Apocalyptic"; lore: string; banishmentSpell: string;
}

export async function generateMonsters(
  issues: { title: string; body: string }[],
  deps?: { client?: GoogleGenAI; apiKey?: string }
): Promise<MonsterDraft[]>
```
- Lê `GEMINI_API_KEY` do ambiente do servidor; se ausente/vazia lança `AppError("SERVER_MISCONFIGURED", 500)` antes de instanciar o cliente (Requirement 4.10).
- Monta um único prompt com título+corpo de todas as issues e solicita `config.responseMimeType = "application/json"` com `config.responseSchema` descrevendo um array de objetos com os 6 campos monstro (sem `issueUrl`, que é preenchido pelo Route Handler — Requirement 4.4).
- Prompt instrui tom sombrio em inglês, `hp` proporcional à severidade, `threatLevel` coerente com `hp` (faixas: `Low` 100–399, `Cursed` 400–699, `Apocalyptic` 700–1000, usadas apenas como guia de prompt, não como validação rígida), `lore` com exatamente 2 frases, `banishmentSpell` como resumo técnico de correção em até 2 frases (Requirements 4.5, 4.6).
- Timeout de 30s via `AbortSignal.timeout(30000)`.
- Faz `JSON.parse` da resposta e valida estrutura básica (array do mesmo tamanho de `issues`); se inválido, repete a chamada **uma vez**; se a segunda tentativa também falhar, lança `AppError("GEMINI_INVALID_RESPONSE", 502)` (Requirement 4.8).
- Erros de rede, timeout ou quota (sem retry) lançam `AppError("GEMINI_UNAVAILABLE", 502)` (Requirement 4.9).

#### `src/lib/monster-validation.ts`
```ts
export interface Monster extends MonsterDraft { issueUrl: string }

export function validateMonster(draft: unknown, issueUrl: string): Monster
```
- Valida os limites de campo do Requirement 4.3 (`monsterName` 1–100, `monsterClass` 1–50, `hp` inteiro 100–1000, `threatLevel` enum, `lore` exatamente 2 frases e ≤ 500 caracteres, `banishmentSpell` 1–300 caracteres).
- "Exatamente 2 frases" é verificado com uma heurística de contagem de terminadores de frase (`.`, `!`, `?`) seguidos de espaço/fim de string, ignorando abreviações comuns (`Mr.`, `e.g.`) — ver Correctness Properties.
- Sobrescreve `issueUrl` com o `html_url` da issue correspondente (ignora qualquer valor vindo do Gemini) (Requirement 4.4).
- Lança `AppError("GEMINI_INVALID_RESPONSE", 502)` se qualquer campo violar as regras — tratado pelo Route Handler como parte do fluxo de retry do Gemini_Client (uma única repetição completa da geração, não apenas da validação).

#### `src/app/api/summon/route.ts` (Summon_API)
- `export async function POST(request: Request): Promise<Response>`
- Orquestra, nesta ordem: ler corpo (`{ repoUrl: string }`) → `parseRepoUrl` → `fetchOpenIssues` → se vazio, responder `200 { monsters: [], code: "NO_OPEN_ISSUES" }` → `generateMonsters` → `validateMonster` por item → responder `200 { monsters: Monster[] }`.
- Captura qualquer `AppError` lançado pelos módulos e responde `{ status: error.httpStatus, body: { code: error.code } }`.
- Captura qualquer erro não tipado (defensivo) e responde `502 { code: "GEMINI_UNAVAILABLE" }` **apenas se já passou da etapa do GitHub**, ou `500 { code: "SERVER_MISCONFIGURED" }` caso o erro seja anterior à validação de URL — na prática, todos os caminhos esperados já lançam `AppError`, então este é só um fallback de segurança.

### Componentes de cliente

#### `src/app/page.tsx`
- Server Component mínimo que renderiza `<SummonScreen />` (Client Component), mantendo `layout.tsx` como está.

#### `src/components/summon-screen.tsx` (orquestrador client)
- Estado: `status: "idle" | "loading" | "success" | "error"`, `monsters: Monster[]`, `errorCode: ErrorCode | null`, `lastRepoUrl: string`.
- Expõe `handleSummon(repoUrl: string)`: valida não-vazio no cliente (Requirement 1.6), limpa erro anterior em até 100ms antes de iniciar o `loading` (Requirement 7.10), faz `fetch("/api/summon", { method: "POST", body: JSON.stringify({ repoUrl: repoUrl.trim() }), signal: AbortSignal.timeout(90000) })`.
- Em sucesso: atualiza `monsters` e `status = "success"`; em erro de resposta (JSON com `code`) ou erro de rede/timeout: limpa `monsters` (`[]`) para não misturar resultados (Requirement 5.9), define `errorCode` e `status = "error"`, preserva `lastRepoUrl` para o botão "Try Again".
- Renderiza `Summon_Form`, `Themed_Error` (quando houver) e `Bestiary`.

#### `src/components/summon-form.tsx` (Summon_Form)
- Input controlado (`maxLength={200}`), botão "Summon Monsters", 3 `Example_Button` fixos (ex: `facebook/react`, `vercel/next.js`, `microsoft/vscode`).
- `disabled={status === "loading"}` em todos os botões durante requisição (Requirement 1.5).
- Em submit com campo vazio/só espaços: não chama `onSummon`, mostra erro local e mantém foco (`inputRef.current?.focus()`), sem atingir a rede (Requirement 1.6).
- `Example_Button` substitui o valor do input e chama `onSummon` imediatamente com a URL do exemplo (Requirement 1.4).

#### `src/components/themed-error.tsx` (Themed_Error)
- Recebe `code: ErrorCode | "NETWORK_ERROR" | null` e `onRetry?: () => void`.
- Mapa `code -> mensagem temática` fixo (ver Error Handling); renderiza no máximo uma instância por vez porque é controlado por um único slot de estado no `summon-screen.tsx`.
- Mostra botão "Try Again" apenas para os códigos do Requirement 7.5/7.6/7.7 (os "genéricos"/rede); para `REPO_NOT_FOUND`, `GITHUB_RATE_LIMIT`, `NO_OPEN_ISSUES`, `INVALID_URL` não mostra "Try Again" (não especificado como obrigatório pelos critérios 7.1–7.4).

#### `src/components/bestiary.tsx` (Bestiary)
- Recebe `monsters: Monster[]`; se vazio e `status === "success"`, não renderiza cards (o `Themed_Error` de `NO_OPEN_ISSUES` é quem comunica o estado, Requirement 5.2).
- Renderiza `<MonsterCard key={monster.issueUrl + index} monster={monster} />` na ordem recebida, em um grid responsivo sem overflow horizontal (Requirement 5.10, via Tailwind `grid` + `overflow-x-hidden` + unidades `rem`/`%`).

#### `src/components/monster-card.tsx` (Monster_Card)
- Props: `monster: Monster`.
- Usa `useNarrator()` para controlar narração própria (um hook por card; coordenação entre cards via um módulo singleton simples, ver abaixo).
- Campos ausentes/vazios (`monsterName`, `monsterClass`, `lore`, `banishmentSpell`) exibem placeholder temático (`"— unknown —"`) mantendo o resto do card visível (Requirement 5.4). Como a validação do servidor já impõe limites mínimos de 1 caractere, este caso cobre principalmente dados que cheguem vazios por robustez defensiva no cliente.
- `HP_Bar`: `width: ${Math.min(100, Math.max(0, hp / 1000 * 100))}%` (Requirement 5.6).
- Ícone e cor por `threatLevel` via `lucide-react`: `Low` → `Skull` verde-esmeralda, `Cursed` → `Flame` roxo, `Apocalyptic` → `Zap`/`Biohazard` vermelho (paleta final a critério de implementação, desde que distinta por nível — Requirement 5.7).
- Estilo: fundo `#0a0a0f`, borda `border border-purple-700` ou `border-emerald-700`, título em `font-serif`, `banishmentSpell` em `font-mono` (Requirement 5.5).
- Link para `issueUrl`: `<a href={monster.issueUrl} target="_blank" rel="noopener noreferrer">`.

#### `src/hooks/use-narrator.ts` (Narrator)
```ts
export function useNarrator(cardId: string, lore: string): {
  isSpeaking: boolean;
  isSupported: boolean;
  speechError: boolean;
  toggle: () => void;
}
```
- Mantém um registro singleton em módulo (`activeNarration: { id: string; utterance: SpeechSynthesisUtterance } | null`) fora do hook, compartilhado por todas as instâncias de `Monster_Card`, para garantir que apenas uma narração esteja ativa por vez (Requirement 6.5).
- `isSupported = typeof window !== "undefined" && "speechSynthesis" in window` (Requirement 6.7).
- `toggle()`:
  - Se já narrando este `cardId`: `window.speechSynthesis.cancel()` (Requirement 6.6).
  - Se narrando outro card: cancela o anterior, depois inicia o novo (Requirement 6.5).
  - Se nenhuma narração ativa: cria `SpeechSynthesisUtterance(lore)` com `pitch = 0.8`, `rate = 0.95`, registra listeners `onend`/`onerror`, chama `window.speechSynthesis.speak(...)` (Requirement 6.2).
- `onend`: limpa estado singleton, `isSpeaking = false` (Requirement 6.4).
- `onerror`: limpa estado singleton, `isSpeaking = false`, define `speechError = true` por um ciclo (consumido pelo card para disparar `Themed_Error`) (Requirement 6.8).
- `useEffect` de desmontagem e um efeito disparado ao iniciar nova invocação (`summon-screen` expõe uma função `cancelAllNarration()` chamada antes de `handleSummon` substituir os monstros) cancelam qualquer narração ativa (Requirement 6.9).
- Se `lore` vazio/ausente, `toggle` é um no-op e o card desabilita o botão (Requirement 6.10).

## Data Models

### Issue (interno, servidor)
| Campo | Tipo | Observações |
|---|---|---|
| `title` | `string` | Do GitHub, nunca nulo. |
| `body` | `string` | Normalizado de `null` para `""`, truncado em 2000 caracteres. |
| `url` | `string` | `html_url` da issue. |

### MonsterDraft (saída bruta do Gemini, antes de validar)
| Campo | Tipo |
|---|---|
| `monsterName` | `string` |
| `monsterClass` | `string` |
| `hp` | `number` |
| `threatLevel` | `"Low" \| "Cursed" \| "Apocalyptic"` |
| `lore` | `string` |
| `banishmentSpell` | `string` |

### Monster (contrato de API e de UI)
```ts
interface Monster {
  monsterName: string;      // 1-100 chars
  monsterClass: string;     // 1-50 chars
  hp: number;                // inteiro, 100-1000
  threatLevel: "Low" | "Cursed" | "Apocalyptic";
  lore: string;               // exatamente 2 frases, <=500 chars
  banishmentSpell: string;   // 1-300 chars
  issueUrl: string;           // sempre = html_url da issue de origem
}
```

### Contrato de `POST /api/summon`

**Request body:**
```ts
interface SummonRequest { repoUrl: string }
```

**Response (200, sucesso com monstros):**
```ts
interface SummonSuccessResponse { monsters: Monster[] }
```

**Response (200, sem issues abertas):**
```ts
interface SummonEmptyResponse { monsters: []; code: "NO_OPEN_ISSUES" }
```

**Response (erro, 4xx/5xx):**
```ts
interface SummonErrorResponse { code: ErrorCode }
```

`Monster[]` é serializado/desserializado via `JSON.stringify`/`JSON.parse` padrão — todos os campos são tipos primitivos ou strings, então a serialização é estruturalmente sem perdas (ver Correctness Properties, round-trip do Requirement 4.13).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*


**Reflexão de redundância:** as propriedades 2.1, 2.2 e 2.3 (prework) são todas invariâncias do `parseRepoUrl` sobre variações sintáticas da mesma URL base; foram consolidadas em uma única Property 2 ("invariância de forma"). A propriedade 2.6 (round-trip format→parse) é logicamente distinta (parte de `owner`/`repo` e reconstrói a URL, não o inverso) e foi mantida separada como Property 3. As propriedades 5.8 e 5.9 do prework (substituição total em sucesso / preservação em falha) foram mantidas separadas porque testam branches opostos (sucesso vs. falha), mas compartilham o mesmo property test parametrizado por um booleano de resultado — documentadas como Properties 13 e 14. As sub-partes de validação do Requirement 4.3 (tamanhos de string, faixa de `hp`, enum de `threatLevel`, contagem de frases de `lore`) foram combinadas em uma única Property 7 com múltiplas asserções, pois todas validam o mesmo objeto `MonsterDraft` e são exercitadas pelo mesmo gerador.

### Property 1: Rejeição de URL vazia ou em branco

*For any* string composta inteiramente de caracteres de espaço em branco (incluindo a string vazia), submeter o Summon_Form com essa string no campo de URL não deve disparar nenhuma requisição à Summon_API e deve manter o foco no campo de input.

**Validates: Requirements 1.6**

### Property 2: Invariância de forma da URL do GitHub

*For any* par válido `(owner, repo)` (conforme Property 5) e *for any* combinação dos elementos decorativos — esquema `http://` ou `https://`, prefixo `www.`, barras finais, sufixo `.git` em `repo`, segmentos de caminho adicionais, query string e fragment — `parseRepoUrl` aplicado à URL decorada deve produzir exatamente o mesmo `owner` e `repo` que `parseRepoUrl` aplicado à URL canônica `https://github.com/{owner}/{repo}`.

**Validates: Requirements 2.1, 2.2, 2.3**

### Property 3: Round-trip de formatação e extração de URL

*For any* par válido `(owner, repo)` (conforme Property 5), formatar a URL `https://github.com/{owner}/{repo}` e em seguida extrair `owner`/`repo` dessa URL com `parseRepoUrl` deve produzir o mesmo par `(owner, repo)` original.

**Validates: Requirements 2.6**

### Property 4: Rejeição de URLs estruturalmente inválidas

*For any* valor que viole ao menos uma das condições — não é string, é string vazia, excede 2048 caracteres, não tem host `github.com`/`www.github.com`, ou resulta em `owner` ou `repo` vazios — `parseRepoUrl` deve lançar `AppError("INVALID_URL")` e a Summon_API não deve, nesse caso, invocar o GitHub_Client.

**Validates: Requirements 2.4**

### Property 5: Rejeição de owner/repo fora do alfabeto permitido

*For any* string candidata a `owner` ou `repo` que contenha ao menos um caractere fora de `A-Z`, `a-z`, `0-9`, `-`, `_`, `.`, ou que exceda 100 caracteres, ou que seja igual a `.` ou `..` (quando candidata a `repo`), `parseRepoUrl` deve lançar `AppError("INVALID_URL")`.

**Validates: Requirements 2.5**

### Property 6: Filtragem de pull requests e limites de issues

*For any* lista de itens brutos retornados pela GitHub API, onde cada item pode ou não conter o campo `pull_request` e pode ter `body` nulo ou qualquer string, `fetchOpenIssues` deve retornar uma lista que: (a) não contém nenhum item originalmente marcado com `pull_request`; (b) tem no máximo 5 elementos; (c) preserva a ordem relativa de criação decrescente dos itens de entrada; (d) mapeia `body: null` para `""`; (e) nunca tem `body` com mais de 2000 caracteres.

**Validates: Requirements 3.2, 3.3, 3.9**

### Property 7: Paginação limitada e parada antecipada

*For any* sequência de 1 a 4 páginas simuladas de issues/PRs (cada página com uma distribuição aleatória de itens issue/PR e um indicador aleatório de existência de próxima página), `fetchOpenIssues` nunca deve requisitar mais de 3 páginas no total, e deve parar de requisitar páginas adicionais assim que acumular 5 issues filtradas.

**Validates: Requirements 3.4**

### Property 8: Mapeamento de status HTTP do GitHub para erros de domínio

*For any* status HTTP 4xx retornado pela GitHub API que não seja 404, nem seja {403, 429} acompanhado do header `x-ratelimit-remaining: "0"`, `fetchOpenIssues` deve lançar `AppError("GITHUB_UNAVAILABLE")`.

**Validates: Requirements 3.10**

### Property 9: Validação completa de um MonsterDraft

*For any* objeto candidato a `MonsterDraft` com valores arbitrários (incluindo tipos e tamanhos fora dos limites) para `monsterName`, `monsterClass`, `hp`, `threatLevel`, `lore` e `banishmentSpell`, `validateMonster` deve aceitá-lo se e somente se simultaneamente: `monsterName` tem 1–100 caracteres; `monsterClass` tem 1–50 caracteres; `hp` é inteiro em `[100, 1000]`; `threatLevel` ∈ `{Low, Cursed, Apocalyptic}`; `lore` tem exatamente 2 frases e no máximo 500 caracteres; `banishmentSpell` tem 1–300 caracteres.

**Validates: Requirements 4.3**

### Property 10: issueUrl sempre sobrescrito

*For any* `MonsterDraft` válido com um campo `issueUrl` arbitrário (incluindo ausente, vazio ou com valor diferente do esperado) e *for any* `html_url` real de issue, `validateMonster(draft, html_url).issueUrl` deve ser sempre igual a `html_url`, independentemente do valor presente no draft.

**Validates: Requirements 4.4**

### Property 11: Correspondência posicional entre issues e monstros

*For any* lista de 1 a 5 issues e *for any* resposta simulada do Gemini com drafts válidos na mesma quantidade e ordem, a resposta final da Summon_API deve ter o mesmo número de elementos que a lista de issues, e o `issueUrl` do monstro na posição `i` deve ser igual à `url` da issue na posição `i`.

**Validates: Requirements 4.7**

### Property 12: Round-trip de serialização JSON de Monsters

*For any* lista de 1 a 5 `Monster` válidos (conforme Property 9), `JSON.parse(JSON.stringify(monsters))` deve produzir uma lista profundamente igual à lista original, com os mesmos campos, valores e ordem.

**Validates: Requirements 4.13**

### Property 13: Renderização completa e ordenada do Bestiary

*For any* lista de 1 a 5 `Monster` válidos, o Bestiary deve renderizar exatamente um Monster_Card por monstro, na mesma ordem da lista, e cada Monster_Card deve exibir todos os campos do seu Monster correspondente (`monsterName`, `monsterClass`, `hp`, `threatLevel`, `lore`, `banishmentSpell`, link para `issueUrl` com `target="_blank"` e `rel="noopener noreferrer"`).

**Validates: Requirements 5.1, 5.3**

### Property 14: Placeholder para campos de texto vazios

*For any* `Monster` em que um subconjunto arbitrário dos campos `monsterName`, `monsterClass`, `lore`, `banishmentSpell` seja vazio ou ausente, o Monster_Card deve exibir o texto substituto apenas para os campos vazios/ausentes desse subconjunto, mantendo todos os demais campos (vazios ou não) visíveis no card.

**Validates: Requirements 5.4**

### Property 15: Substituição ou limpeza do Bestiary após nova invocação

*For any* lista anterior de 0 a 5 `Monster` exibida no Bestiary e *for any* nova lista de 0 a 5 `Monster`: se a nova invocação é bem-sucedida, os cards exibidos após a resposta devem corresponder exatamente à nova lista (nenhum card da lista anterior permanece); se a nova invocação falha ou retorna `NO_OPEN_ISSUES`, nenhum card da lista anterior deve permanecer.

**Validates: Requirements 5.8, 5.9**

### Property 16: Clamp da largura da HP_Bar

*For any* valor numérico de `hp` (incluindo valores fora da faixa `[100, 1000]`), a largura percentual calculada pela HP_Bar deve ser igual a `max(0, min(100, hp / 1000 × 100))`.

**Validates: Requirements 5.6**

### Property 17: Exclusividade de narração entre Monster_Cards

*For any* conjunto de 2 a 5 Monster_Cards montados simultaneamente e *for any* card inicialmente em narração ativa, ao acionar Hear_Lore_Button de um card diferente, o card originalmente ativo deve transicionar para o estado "não narrando" (texto "Hear Lore", Audio_Indicator oculto) e o novo card deve transicionar para o estado "narrando" (texto "Stop Lore", Audio_Indicator visível), nunca havendo dois cards simultaneamente no estado "narrando".

**Validates: Requirements 6.3, 6.5**

### Property 18: Mapeamento de código de erro desconhecido para erro genérico

*For any* string de código de erro retornada pela Summon_API que não pertença ao conjunto `{INVALID_URL, REPO_NOT_FOUND, GITHUB_RATE_LIMIT, NO_OPEN_ISSUES, GITHUB_UNAVAILABLE, GEMINI_UNAVAILABLE, GEMINI_INVALID_RESPONSE, SERVER_MISCONFIGURED}`, o App deve exibir o Themed_Error genérico de falha do ritual (o mesmo exibido para `GITHUB_UNAVAILABLE`/`GEMINI_UNAVAILABLE`/`GEMINI_INVALID_RESPONSE`/`SERVER_MISCONFIGURED`), com botão "Try Again".

**Validates: Requirements 7.5, 7.7**

### Property 19: No máximo um Themed_Error visível

*For any* sequência arbitrária de eventos de sucesso e erro disparados em sequência pelo App, após processar cada evento o DOM deve conter no máximo 1 elemento Themed_Error.

**Validates: Requirements 7.9**

## Error Handling

### Vocabulário único de erros

Todos os erros de domínio compartilham o tipo `ErrorCode` (`src/lib/errors.ts`). O Route Handler nunca repassa `message`, `stack` ou qualquer detalhe do erro original (ex.: corpo da resposta do GitHub, exceção do SDK do Gemini) para o cliente — apenas o `code` e o `httpStatus` associado. Erros não esperados (bugs) são capturados por um `try/catch` externo no Route Handler e tratados como `GEMINI_UNAVAILABLE` (502) ou `SERVER_MISCONFIGURED` (500) conforme a etapa em que ocorreram, nunca expondo o erro original.

### Tabela de mapeamento código → HTTP → mensagem

| `code` | HTTP | Origem | Mensagem temática (resumo) | Botão "Try Again" |
|---|---|---|---|---|
| `INVALID_URL` | 400 | `parseRepoUrl` | Formato inválido; inclui literalmente `https://github.com/owner/repo` | Não |
| `REPO_NOT_FOUND` | 404 | `fetchOpenIssues` (GitHub 404) | Repositório não encontrado ou privado | Não |
| `GITHUB_RATE_LIMIT` | 429 | `fetchOpenIssues` (GitHub 403/429 + header zerado) | Limite da API do GitHub atingido, tentar mais tarde | Não |
| `NO_OPEN_ISSUES` | 200 | `fetchOpenIssues` (0 issues após filtro) | Repositório sem issues abertas, nenhum monstro habita ali | Não |
| `GITHUB_UNAVAILABLE` | 502 | `fetchOpenIssues` (rede/timeout/5xx/4xx não mapeado) | Falha genérica do ritual | Sim |
| `GEMINI_INVALID_RESPONSE` | 502 | `generateMonsters`/`validateMonster` (após 1 retry) | Falha genérica do ritual | Sim |
| `GEMINI_UNAVAILABLE` | 502 | `generateMonsters` (rede/timeout/quota) | Falha genérica do ritual | Sim |
| `SERVER_MISCONFIGURED` | 500 | `generateMonsters` (API key ausente) | Falha genérica do ritual | Sim |
| *(qualquer outro/desconhecido)* | — | Rede do frontend ou código não mapeado | Falha genérica do ritual | Sim |
| `NETWORK_ERROR` (interno do frontend) | — | `fetch` rejeitado ou timeout de 90s no cliente | Falha de conexão | Sim |

### Estratégia de retry

- **Gemini_Client**: exatamente 1 retry automático quando a resposta é JSON inválido, viola o schema do Monster, ou tem contagem de itens diferente da quantidade de issues enviadas. Nenhum retry para falhas de rede/timeout/quota (essas já indicam indisponibilidade, repetir não ajuda e custaria mais 30s).
- **GitHub_Client**: sem retry automático; falhas de transporte resultam imediatamente em `GITHUB_UNAVAILABLE`.
- **Frontend ("Try Again")**: reenvio manual e explícito pelo usuário, reaproveitando `lastRepoUrl`; nunca automático, para não disparar múltiplas chamadas custosas ao Gemini sem ação do usuário.

### Garantia de não exposição de dados sensíveis

- Nenhuma mensagem do mapa `code -> mensagem` é gerada dinamicamente a partir de erros internos; todas são strings estáticas escritas no código do `themed-error.tsx`.
- `GEMINI_API_KEY` é lida apenas em `src/lib/gemini-client.ts` via `process.env`, nunca passada para `NextResponse`/`Response` nem para props de Client Components.
- Erros não tratados são logados no servidor (`console.error`) para observabilidade, mas a resposta HTTP ao cliente contém apenas `{ code }`.

## Testing Strategy

### Abordagem dual

- **Testes de unidade/exemplo**: cobrem casos específicos, exemplos fixos de UI (3 Example_Buttons, estilos estáticos, textos de botão), transições de estado determinísticas (loading, erro, narração iniciar/parar) e mapeamentos finitos (status HTTP → código de erro, threatLevel → ícone/cor).
- **Testes de propriedade**: cobrem os módulos puros de maior superfície de entrada — `parseRepoUrl`, `fetchOpenIssues` (com fetch mockado), `validateMonster`, serialização de `Monster`, cálculo da HP_Bar, renderização do Bestiary/Monster_Card e coordenação de narração entre cards — usando as 19 Correctness Properties acima como especificação.

### Biblioteca de PBT

Usar **fast-check** (`npm install --save-dev fast-check`), a biblioteca de property-based testing padrão para TypeScript/JavaScript, integrada com o test runner do projeto (a ser adicionado: **Vitest**, por ser o runner recomendado para projetos Next.js/React modernos com suporte nativo a TypeScript e ESM). Cada teste de propriedade:
- Usa `fc.assert(fc.property(...), { numRuns: 100 })` ou configuração equivalente garantindo no mínimo 100 execuções.
- Inclui um comentário/tag no formato: `// Feature: reponecromancer, Property N: <enunciado resumido>`.

### Geradores (arbitraries) principais

- `validOwnerOrRepo()`: strings de 1–100 caracteres do alfabeto `[A-Za-z0-9._-]`, excluindo `.` e `..` quando usado como `repo`.
- `invalidRepoUrlComponent()`: strings contendo ao menos um caractere fora do alfabeto permitido, ou strings > 100 caracteres.
- `rawIssueList()`: listas de 0–40 objetos `{ title, body: string|null, html_url, pull_request?: {} }` com presença aleatória de `pull_request`.
- `monsterDraft({ valid: boolean })`: gera drafts de Monster dentro ou deliberadamente fora dos limites de cada campo, incluindo `lore` com número controlado de frases.
- `monsterList(n)`: listas de `n` Monsters válidos para testes de renderização/serialização.

### Testes de unidade/exemplo específicos

- Mapeamento 404/403+429/4xx-restante do GitHub (Requirements 3.5, 3.6, 3.8).
- Fluxo completo de retry do Gemini: falha+sucesso, falha+falha (Requirement 4.8); falha de rede/timeout/quota sem retry (Requirement 4.9).
- Smoke test de schema estático enviado ao Gemini (6 campos) e presença das instruções de prompt (Requirements 4.2, 4.5, 4.6).
- Smoke test de `.env.example` e `.gitignore` (Requirement 4.12).
- Ciclo de vida de loading/disabled dos botões do Summon_Form com fetch mockado pendente (Requirement 1.5).
- Narração: iniciar com pitch/rate corretos, parar ao clicar no mesmo card, erro de síntese, cancelamento ao desmontar/nova invocação, lore vazio desabilita o botão (Requirements 6.1, 6.2, 6.4, 6.6–6.10).
- Mensagens específicas por código de erro conhecido e ausência de dados sensíveis em todas as mensagens estáticas (Requirements 7.1–7.4, 7.6, 7.8).
- Remoção do erro anterior em até 100ms ao iniciar nova invocação, com fake timers (Requirement 7.10).
- Smoke visual de responsividade em 360px/768px/1920px sem scroll horizontal e fonte ≥14px (Requirement 5.10).

### Ferramentas e organização

- **Vitest** + **@testing-library/react** para componentes e hooks.
- **fast-check** para propriedades.
- Módulos de servidor (`url-parser`, `github-client`, `gemini-client`, `monster-validation`) testados em Node puro, com `fetch`/cliente Gemini injetados via parâmetro `deps` para permitir mocks sem depender de rede real.
- Estrutura sugerida: `src/lib/__tests__/*.test.ts`, `src/components/__tests__/*.test.tsx`, `src/hooks/__tests__/*.test.ts`.
