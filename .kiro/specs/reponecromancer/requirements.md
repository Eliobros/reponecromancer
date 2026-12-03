# Requirements Document

## Introduction

O RepoNecromancer é um app web de tela única (Kiroween 2026, categoria Frankenstein) que transforma as issues abertas de um repositório público do GitHub em monstros de RPG sombrios. O usuário cola a URL de um repositório, o servidor busca as 5 issues abertas mais recentes na GitHub REST API pública, o Google Gemini gera a ficha de cada monstro em JSON estruturado, e o frontend exibe os monstros como cards góticos em um Bestiário. Cada card permite ouvir a lore narrada via Web Speech API.

Stack: Next.js (App Router), TypeScript, Tailwind CSS, Lucide Icons, GitHub REST API pública e `@google/genai`.

## Glossary

- **App**: Aplicação web RepoNecromancer, composta por frontend e backend Next.js.
- **Summon_Form**: Componente de tela estilizado como altar/grimório, com campo de URL e botão "Summon Monsters".
- **Example_Button**: Botão que preenche a URL de um repositório de exemplo e dispara a invocação.
- **Summon_API**: Rota de API `POST /api/summon` do servidor Next.js.
- **URL_Parser**: Módulo que extrai `owner` e `repo` de uma URL de repositório GitHub.
- **GitHub_Client**: Módulo servidor que consulta `https://api.github.com/repos/{owner}/{repo}/issues`.
- **Gemini_Client**: Módulo servidor que chama a Google Gemini API via `@google/genai`.
- **Issue**: Issue aberta de um repositório GitHub, excluindo pull requests.
- **Monster**: Objeto JSON gerado a partir de uma Issue, com os campos `monsterName`, `monsterClass`, `hp`, `threatLevel`, `lore`, `banishmentSpell` e `issueUrl`.
- **ThreatLevel**: Valor enumerado `Low`, `Cursed` ou `Apocalyptic`.
- **Bestiary**: Seção da tela que lista os Monster Cards.
- **Monster_Card**: Card gótico que apresenta um Monster.
- **HP_Bar**: Barra visual que representa o valor `hp` de um Monster.
- **Narrator**: Componente que usa `window.speechSynthesis` para narrar a lore.
- **Hear_Lore_Button**: Botão "Hear Lore" de cada Monster_Card.
- **Audio_Indicator**: Indicador visual exibido enquanto a narração de um Monster_Card está ativa.
- **Themed_Error**: Mensagem de erro em estilo sombrio de RPG exibida ao usuário.
- **GEMINI_API_KEY**: Variável de ambiente do servidor com a chave da Gemini API.

## Requirements

### Requirement 1: Invocação de Repositório

**User Story:** Como usuário, quero colar a URL de um repositório público do GitHub em um altar/grimório e invocar os monstros, para que eu veja as issues do projeto como criaturas de RPG.

#### Acceptance Criteria

1. THE Summon_Form SHALL exibir, em uma única tela, um campo de input para URL de repositório com limite máximo de 200 caracteres e um botão com o texto "Summon Monsters", ambos contidos em um elemento visual com moldura de altar/grimório.
2. WHEN o usuário clica em "Summon Monsters" com um campo de input contendo ao menos 1 caractere diferente de espaço, THE App SHALL enviar a URL, sem espaços no início e no fim, em uma requisição `POST` para a Summon_API em até 500 ms após o clique.
3. THE Summon_Form SHALL exibir exatamente 3 Example_Buttons, cada um com o nome do repositório como rótulo e associado a um repositório público do GitHub pré-definido.
4. WHEN o usuário clica em um Example_Button, THE Summon_Form SHALL substituir o conteúdo do campo de input pela URL do repositório associado e THE App SHALL enviar essa URL em uma requisição `POST` para a Summon_API em até 500 ms após o clique.
5. WHILE uma requisição à Summon_API está em andamento, THE Summon_Form SHALL manter desabilitados o botão "Summon Monsters" e os 3 Example_Buttons e exibir um indicador de carregamento temático, removendo o indicador e reabilitando os botões ao receber a resposta ou ao ocorrer erro.
6. IF o campo de input está vazio ou contém apenas espaços quando o usuário clica em "Summon Monsters", THEN THE Summon_Form SHALL exibir um Themed_Error indicando que uma URL é necessária, manter o foco no campo de input e não SHALL enviar requisição à Summon_API.
7. IF a requisição à Summon_API falha, THEN THE Summon_Form SHALL preservar a URL no campo de input e reabilitar o botão "Summon Monsters" e os Example_Buttons, conforme o Requirement 7.

### Requirement 2: Extração de Owner e Repo

**User Story:** Como usuário, quero que o app entenda diferentes formatos de URL do GitHub, para que eu não precise formatar a URL manualmente.

#### Acceptance Criteria

1. WHEN a Summon_API recebe `repoUrl` no formato `https://github.com/{owner}/{repo}`, THE URL_Parser SHALL extrair `owner` e `repo` preservando maiúsculas e minúsculas.
2. WHEN `repoUrl` contém sufixo `.git` após `{repo}`, THE URL_Parser SHALL extrair `owner` e `repo` removendo exatamente um sufixo `.git` final de `repo`.
3. WHEN `repoUrl` contém uma ou mais barras finais, o prefixo `www.` no host (`https://www.github.com/...`), um esquema `http://`, segmentos de caminho adicionais após `{repo}`, parâmetros de consulta ou fragmento, THE URL_Parser SHALL extrair `owner` e `repo` ignorando esses elementos.
4. IF `repoUrl` está ausente, não é string, está vazia, excede 2048 caracteres, não é uma URL do host `github.com` (ou `www.github.com`), ou tem `owner` ou `repo` vazios, THEN THE Summon_API SHALL responder com status HTTP 400 e o código de erro `INVALID_URL`, sem iniciar nenhuma chamada ao GitHub.
5. IF `owner` ou `repo` extraído contém caracteres fora de `A-Z`, `a-z`, `0-9`, `-`, `_` e `.`, ou excede 100 caracteres, ou `repo` é igual a `.` ou `..`, THEN THE Summon_API SHALL responder com status HTTP 400 e o código de erro `INVALID_URL`.
6. FOR ALL pares válidos `owner` e `repo` (conforme o critério 5), formatar a URL `https://github.com/{owner}/{repo}` e extrair novamente SHALL produzir os mesmos `owner` e `repo` (round-trip property).

### Requirement 3: Busca de Issues no GitHub

**User Story:** Como usuário, quero que o app busque as issues abertas mais recentes do repositório, para que os monstros reflitam bugs reais.

#### Acceptance Criteria

1. WHEN a Summon_API obtém `owner` e `repo` válidos, THE GitHub_Client SHALL consultar `https://api.github.com/repos/{owner}/{repo}/issues` com `state=open`, `sort=created`, `direction=desc`, `per_page=30` e sem autenticação.
2. THE GitHub_Client SHALL descartar da resposta todo item que contém o campo `pull_request`.
3. THE GitHub_Client SHALL retornar no máximo 5 Issues, mantendo a ordem de criação decrescente, cada uma com título, corpo e URL (`html_url`). Se o corpo da Issue for nulo, THE GitHub_Client SHALL representá-lo como string vazia.
4. WHEN a primeira página (30 itens) contém menos de 5 Issues após a filtragem e a resposta indica que existe uma próxima página (cabeçalho `Link` com `rel="next"`), THE GitHub_Client SHALL solicitar a página seguinte com os mesmos parâmetros, até um máximo de 3 páginas no total, parando assim que houver 5 Issues.
5. IF a GitHub API responde com status 404, THEN THE Summon_API SHALL responder com status HTTP 404 e código de erro `REPO_NOT_FOUND`, sem chamar o Gemini_Client.
6. IF a GitHub API responde com status 403 ou 429 e o cabeçalho `x-ratelimit-remaining` é igual a `0`, THEN THE Summon_API SHALL responder com status HTTP 429 e código de erro `GITHUB_RATE_LIMIT`, sem chamar o Gemini_Client.
7. IF o resultado filtrado contém 0 Issues, THEN THE Summon_API SHALL responder com status HTTP 200, lista vazia de monstros e código `NO_OPEN_ISSUES`, sem chamar o Gemini_Client.
8. IF a chamada à GitHub API falha por erro de rede, não recebe resposta em 10 segundos ou recebe status 5xx, THEN THE Summon_API SHALL responder com status HTTP 502 e código de erro `GITHUB_UNAVAILABLE`, sem chamar o Gemini_Client.
9. THE GitHub_Client SHALL truncar o corpo de cada Issue em no máximo 2000 caracteres antes de enviá-lo ao Gemini_Client.
10. IF a GitHub API responde com status 4xx não coberto pelos critérios 5 e 6 (inclui 403 sem `x-ratelimit-remaining` igual a `0`), THEN THE Summon_API SHALL responder com status HTTP 502 e código de erro `GITHUB_UNAVAILABLE`, sem chamar o Gemini_Client.

### Requirement 4: Geração de Monstros com Gemini

**User Story:** Como usuário, quero que cada issue vire um monstro com ficha completa, para que eu entenda o bug de forma divertida e útil.

#### Acceptance Criteria

1. WHEN o GitHub_Client retorna de 1 a 5 Issues, THE Gemini_Client SHALL enviar título e corpo de todas as Issues ao Gemini em uma única chamada, solicitando resposta em JSON conforme um schema estruturado.
2. THE Gemini_Client SHALL solicitar, para cada Issue, os campos `monsterName`, `monsterClass`, `hp`, `threatLevel`, `lore`, `banishmentSpell` e `issueUrl`.
3. THE Summon_API SHALL validar que cada Monster possui `monsterName` com 1 a 100 caracteres, `monsterClass` com 1 a 50 caracteres, `hp` inteiro entre 100 e 1000 (inclusive), `threatLevel` pertencente a ThreatLevel, `lore` com exatamente 2 frases e no máximo 500 caracteres, e `banishmentSpell` com 1 a 300 caracteres.
4. THE Summon_API SHALL definir `issueUrl` de cada Monster com o valor `html_url` da Issue correspondente, sobrescrevendo o valor retornado pelo Gemini.
5. THE Gemini_Client SHALL instruir o Gemini a escolher `hp` proporcional à gravidade da Issue e `threatLevel` coerente com `hp`, de modo que valores maiores de `hp` correspondam a níveis de ThreatLevel iguais ou mais altos.
6. THE Gemini_Client SHALL instruir o Gemini a redigir `monsterName`, `monsterClass` e `lore` em inglês, em tom sombrio de RPG, e `banishmentSpell` como resumo técnico de correção com no máximo 2 frases.
7. WHEN a resposta do Gemini é válida, THE Summon_API SHALL responder com status HTTP 200 e um array de 1 a 5 Monsters, com a mesma quantidade e a mesma ordem das Issues enviadas.
8. IF a resposta do Gemini não é JSON válido, viola o schema do Monster ou contém quantidade de Monsters diferente da quantidade de Issues enviadas, THEN THE Summon_API SHALL repetir a chamada ao Gemini_Client uma vez e, se a segunda tentativa também falhar, responder com status HTTP 502 e código de erro `GEMINI_INVALID_RESPONSE`, sem retornar Monsters parciais.
9. IF a chamada ao Gemini falha por erro de rede, por não responder em 30 segundos ou por erro de quota, THEN THE Summon_API SHALL responder com status HTTP 502 e código de erro `GEMINI_UNAVAILABLE`, sem repetir a chamada.
10. IF `GEMINI_API_KEY` não está definida ou é uma string vazia no ambiente do servidor, THEN THE Summon_API SHALL responder com status HTTP 500 e código de erro `SERVER_MISCONFIGURED`, sem chamar o Gemini.
11. THE App SHALL ler `GEMINI_API_KEY` apenas em código executado no servidor e não SHALL incluí-la no bundle do cliente nem em respostas HTTP.
12. THE App SHALL fornecer um arquivo `.env.example` com `GEMINI_API_KEY` sem valor e manter `.env.local` ignorado pelo Git.
13. THE Summon_API SHALL serializar a resposta de Monsters em JSON, e FOR ALL listas válidas de 1 a 5 Monsters, desserializar o JSON serializado SHALL produzir uma lista equivalente, com os mesmos campos, valores e ordem (round-trip property).

### Requirement 5: Bestiário Interativo

**User Story:** Como usuário, quero ver os monstros em cards góticos, para que a experiência seja imersiva e as informações fiquem claras.

#### Acceptance Criteria

1. WHEN a Summon_API retorna uma lista de 1 a 5 Monsters, THE Bestiary SHALL renderizar exatamente um Monster_Card para cada Monster, na mesma ordem da lista retornada.
2. WHEN a Summon_API retorna uma lista vazia de Monsters, THE Bestiary SHALL não renderizar nenhum Monster_Card e o Themed_Error `NO_OPEN_ISSUES` SHALL ser exibido conforme o Requirement 7.
3. THE Monster_Card SHALL exibir `monsterName`, `monsterClass`, HP_Bar com o valor numérico inteiro de `hp`, `threatLevel`, `lore`, `banishmentSpell` e um link para `issueUrl` que abre em nova aba com `target="_blank"` e `rel="noopener noreferrer"`.
4. IF um campo de texto de um Monster (`monsterName`, `monsterClass`, `lore` ou `banishmentSpell`) estiver ausente ou vazio, THEN THE Monster_Card SHALL exibir um texto substituto indicando valor indisponível para esse campo e manter os demais campos visíveis.
5. THE App SHALL usar fundo de cor `#0a0a0f`, bordas de 1px ou mais na cor roxa ou esmeralda nos Monster_Cards, fonte com serifa (família `serif`) nos títulos e fonte monospace (família `monospace`) em `banishmentSpell`.
6. THE HP_Bar SHALL preencher uma porcentagem da largura total da barra igual a `hp / 1000 × 100`, limitada ao intervalo de 0% a 100%.
7. THE Monster_Card SHALL diferenciar cada um dos três valores de ThreatLevel por uma cor distinta e por um ícone distinto da biblioteca Lucide Icons, exibindo ambos junto ao valor de `threatLevel`.
8. WHEN uma nova invocação é concluída com sucesso, THE Bestiary SHALL remover todos os Monster_Cards anteriores e renderizar somente os Monster_Cards da nova resposta.
9. IF uma nova invocação falhar, retornar `NO_OPEN_ISSUES` ou for bloqueada por URL vazia, THEN THE Bestiary SHALL remover todos os Monster_Cards anteriores, para não misturar resultados de invocações diferentes.
10. THE Bestiary SHALL exibir todo o conteúdo sem rolagem horizontal e com texto de no mínimo 14px em larguras de viewport de 360px a 1920px.

### Requirement 6: Narração Necromântica

**User Story:** Como usuário, quero ouvir a lore de cada monstro narrada, para que a experiência seja mais dramática.

#### Acceptance Criteria

1. THE Monster_Card SHALL exibir um Hear_Lore_Button com o texto "Hear Lore" enquanto nenhuma narração desse Monster_Card estiver ativa.
2. WHEN o usuário clica em Hear_Lore_Button e nenhuma narração desse Monster_Card está ativa, THE Narrator SHALL iniciar a narração do campo `lore` do Monster via `window.speechSynthesis` com `pitch` 0.8 e `rate` 0.95, em até 500 ms após o clique.
3. WHILE a narração de um Monster_Card está ativa, THE Monster_Card SHALL exibir o Audio_Indicator com animação contínua, e a Hear_Lore_Button SHALL exibir o texto "Stop Lore".
4. WHEN a narração de um Monster_Card termina, THE Monster_Card SHALL ocultar o Audio_Indicator em até 500 ms e restaurar o texto "Hear Lore" na Hear_Lore_Button.
5. WHEN o usuário clica em Hear_Lore_Button de um Monster_Card enquanto a narração de outro Monster_Card está ativa, THE Narrator SHALL cancelar a narração anterior, THE Monster_Card anterior SHALL ocultar seu Audio_Indicator e restaurar o texto "Hear Lore", e THE Narrator SHALL iniciar a nova narração em até 500 ms.
6. WHEN o usuário clica em Hear_Lore_Button enquanto a narração desse Monster_Card está ativa, THE Narrator SHALL interromper a narração, THE Monster_Card SHALL ocultar o Audio_Indicator em até 500 ms e restaurar o texto "Hear Lore" na Hear_Lore_Button.
7. IF `window.speechSynthesis` não está disponível no navegador, THEN THE Monster_Card SHALL exibir o Hear_Lore_Button com atributo desabilitado, sem iniciar narração ao clique, e uma mensagem temática de indisponibilidade visível no Monster_Card.
8. IF a síntese de voz emite um evento de erro durante a narração de um Monster_Card, THEN THE Monster_Card SHALL ocultar o Audio_Indicator, restaurar o texto "Hear Lore" na Hear_Lore_Button, manter a Hear_Lore_Button habilitada e exibir um Themed_Error.
9. WHEN uma nova invocação é iniciada ou o componente é desmontado, THE Narrator SHALL cancelar qualquer narração ativa em até 500 ms.
10. IF o campo `lore` do Monster está vazio ou ausente, THEN THE Monster_Card SHALL exibir a Hear_Lore_Button desabilitada e não iniciar narração.

### Requirement 7: Tratamento de Erros Temático

**User Story:** Como usuário, quero mensagens de erro no tema sombrio, para que mesmo as falhas mantenham a imersão e me digam o que fazer.

#### Acceptance Criteria

1. IF a Summon_API retorna `REPO_NOT_FOUND`, THEN THE App SHALL exibir, em até 500 ms após receber a resposta, um Themed_Error em tom sombrio informando que o repositório não foi encontrado ou é privado, e SHALL manter o valor digitado no campo de URL.
2. IF a Summon_API retorna `GITHUB_RATE_LIMIT`, THEN THE App SHALL exibir, em até 500 ms após receber a resposta, um Themed_Error informando que o limite da API do GitHub foi atingido e que o usuário deve tentar novamente mais tarde, e SHALL manter o valor digitado no campo de URL.
3. IF a Summon_API retorna `NO_OPEN_ISSUES`, THEN THE App SHALL exibir, em até 500 ms após receber a resposta, um Themed_Error informando que o repositório não possui issues abertas e que nenhum monstro habita ali, e SHALL manter o valor digitado no campo de URL.
4. IF a Summon_API retorna `INVALID_URL`, THEN THE App SHALL exibir, em até 500 ms após receber a resposta, um Themed_Error que contém literalmente o formato esperado `https://github.com/owner/repo`, e SHALL manter o valor digitado no campo de URL.
5. IF a Summon_API retorna `GITHUB_UNAVAILABLE`, `GEMINI_UNAVAILABLE`, `GEMINI_INVALID_RESPONSE` ou `SERVER_MISCONFIGURED`, THEN THE App SHALL exibir, em até 500 ms após receber a resposta, um único Themed_Error genérico de falha do ritual, com um botão "Try Again" que, ao ser acionado, reenvia a invocação com a mesma URL, e SHALL manter o valor digitado no campo de URL.
6. IF a requisição do frontend à Summon_API falha por erro de rede ou não recebe resposta em 90 segundos, THEN THE App SHALL exibir, em até 500 ms após a falha ou o timeout, um Themed_Error de falha de conexão com um botão "Try Again" que reenvia a invocação com a mesma URL.
7. IF a Summon_API retorna um código de erro fora da lista dos critérios 1 a 5, THEN THE App SHALL exibir o Themed_Error genérico de falha do ritual descrito no critério 5.
8. THE App SHALL exibir cada Themed_Error sem conter stack traces, chaves de API, caminhos de arquivo ou texto de mensagens internas de exceção.
9. THE App SHALL exibir no máximo 1 Themed_Error por vez.
10. WHEN o usuário inicia uma nova invocação, THE App SHALL remover o Themed_Error anterior da tela em até 100 ms, antes de exibir qualquer novo estado de carregamento ou resultado.