# TON-618

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/frontend/assets/brand/logo-lockup-dark.svg">
    <img src="web/frontend/assets/brand/logo-lockup-light.svg" alt="TON-618" width="256">
  </picture>
</p>

As mesmas notas, sob outra perspectiva. Aplicação local de notas Markdown com backend Go, SQLite/FTS5 e interface responsiva. As pastas são caminhos virtuais armazenados no SQLite; o app não cria arquivos `.md` no disco.

## Requisitos

- Go 1.27 ou superior.
- Um compilador C disponível para o `cgo` (o driver SQLite compila o SQLite junto ao binário).

## Executar

Na raiz do projeto:

```sh
./run.sh
```

O script compila o backend com FTS5 e inicia o servidor em `http://localhost:8000`. É possível configurar:

```sh
./run.sh --data-dir ./meus-dados --port 8080
```

`PORT` e `NOTES_DIR` também podem fornecer os valores padrão. O banco fica em `notes.db` dentro do diretório de dados. Na primeira inicialização, o app cria o índice FTS5 e o índice de vínculos entre notas, indexando as notas existentes sem substituir os registros.

Para exigir senha, defina `AUTHENTICATION_PASSWORD` antes de iniciar:

```sh
AUTHENTICATION_PASSWORD='uma-senha-forte' ./run.sh
```

O login protege a interface principal e os endpoints da API, exceto `GET /api/health` e as rotas de login/status/logout. A sessão usa cookie HttpOnly/SameSite Strict e dura 30 dias por padrão. A chave que assina a sessão fica em `auth.key` no diretório de dados (permissão `0600`), então reiniciar o servidor não exige novo login; trocar `AUTHENTICATION_PASSWORD` invalida as sessões antigas. Para ajustar a duração, use um valor de duração do Go, como `AUTHENTICATION_SESSION_TTL=720h`; sessões não são renovadas automaticamente a cada requisição. Após cinco senhas incorretas do mesmo endereço IP, novas tentativas são limitadas por 15 minutos. Sem `AUTHENTICATION_PASSWORD`, o app permanece sem autenticação.

Use uma senha forte e HTTPS quando o app estiver acessível pela rede. Se HTTPS terminar em um proxy reverso, force o atributo Secure do cookie:

```sh
AUTHENTICATION_PASSWORD='uma-senha-forte' AUTHENTICATION_COOKIE_SECURE=true ./run.sh
```

`AUTHENTICATION_COOKIE_SECURE=true` deve ser usado somente quando o navegador acessa o app por HTTPS; caso contrário, o navegador não enviará o cookie.

Atrás de um proxy reverso, libere o tamanho dos uploads de anexos (o limite do app é 25 MiB por arquivo). No nginx, o padrão é 1 MB e precisa ser aumentado, por exemplo com `client_max_body_size 26m;` no `server` ou no `location` da aplicação. Sem isso, o proxy responde `413` antes de a requisição chegar ao backend.

### Captura via ntfy

O backend pode assinar um tópico do [ntfy](https://ntfy.sh) e transformar cada mensagem em uma nota na pasta virtual **Inbox**. O recurso fica desligado por padrão:

```sh
NTFY_ENABLED=true \
NTFY_SERVER_URL=https://ntfy.sh \
NTFY_TOPIC=meu-topico \
./run.sh
```

Para tópicos protegidos (com autenticação básica):

```sh
NTFY_ENABLED=true \
NTFY_SERVER_URL=https://ntfy.sh \
NTFY_TOPIC=meu-topico \
NTFY_USERNAME=seu_usuario \
NTFY_PASSWORD=sua_senha \
./run.sh
```

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `NTFY_ENABLED` | `false` | Ativa a assinatura do tópico. |
| `NTFY_SERVER_URL` | `https://ntfy.sh` | URL base do servidor ntfy (pode ser self-hosted). |
| `NTFY_TOPIC` | *(vazio)* | Tópico monitorado; obrigatório quando o recurso está ativo. |
| `NTFY_USERNAME` | *(vazio)* | Usuário da conta ntfy, para tópicos protegidos. |
| `NTFY_PASSWORD` | *(vazio)* | Senha da conta ntfy, para tópicos protegidos. |
| `NTFY_FOLDER` | `Inbox` | Pasta virtual onde as notas capturadas são salvas. |
| `NTFY_TAGS` | `ntfy` | Tags separadas por vírgulas aplicadas às notas capturadas. |

**Tópicos protegidos requerem nome de usuário e senha**
Se o tópico ntfy usar autenticação básica (como `ntfy.sh/meu-topico?poll=##` com um painel protegido), defina `NTFY_USERNAME` e `NTFY_PASSWORD`. Ambas devem ser configuradas juntas.

Para testar, publique uma mensagem no tópico; ela deve aparecer no Inbox em alguns segundos:

```sh
curl -d "Boleto do condomínio vence sexta-feira" https://ntfy.sh/meu-topico
```

O título da nota é gerado automaticamente a partir das palavras mais
representativas da mensagem e do nome dos anexos, para que a lista do Inbox
mostre o assunto sem precisar abrir cada nota. Palavras comuns (artigos,
preposições e verbos genéricos) são ignoradas; até três palavras são escolhidas
e mantidas na ordem em que aparecem no texto. Quando não há palavras úteis, o
título usa o título enviado no ntfy ou um carimbo de data e hora.

Anexos são baixados para o armazenamento de anexos do próprio app (limite de
25 MiB por arquivo) e aparecem como imagem ou link Markdown na nota. Ao
reconectar ou reiniciar, o monitor retoma do último evento processado e não
duplica notas. Na primeira execução, o histórico anterior do tópico é ignorado;
apenas mensagens novas são capturadas. As credenciais `NTFY_*` também podem ser
definidas no `docker-compose.yml`.

### Agenda e avisos

O ícone de calendário na barra lateral abre a agenda. O campo aceita datas em
português e mostra a data interpretada antes de salvar; os apontamentos
aparecem agrupados por semana (semana atual, próxima e anteriores) e podem ser
concluídos ou excluídos. A lista é salva no SQLite e entra no backup.

Os avisos usam o mesmo servidor e as mesmas credenciais ntfy da captura
(`NTFY_SERVER_URL`, `NTFY_USERNAME` e `NTFY_PASSWORD`). Para ativá-los, basta
definir `AGENDA_NTFY_TOPIC` no `docker-compose.yml` — ele **precisa ser
diferente** de `NTFY_TOPIC` para que a notificação não volte como nota. Sem
esse tópico, nenhum aviso é enviado. O restante do agendamento pode ser
ajustado em **Configurações → Agenda e avisos** ou pelas variáveis abaixo,
que servem como padrão inicial:

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `AGENDA_NTFY_TOPIC` | *(vazio)* | Tópico que recebe os lembretes; sem ele nada é enviado. |
| `AGENDA_TIMEZONE` | `America/Sao_Paulo` | Fuso usado no resumo semanal e nas datas das mensagens. |
| `AGENDA_REMINDER_HOURS` | `24` | Antecedência do lembrete, em horas (1 a 168). |
| `AGENDA_WEEKLY_ENABLED` | `true` | Liga o resumo semanal. |
| `AGENDA_WEEKLY_DAY` | `1` | Dia do resumo (1 = segunda … 7 = domingo). |
| `AGENDA_WEEKLY_HOUR` | `8` | Hora local do resumo (0 a 23). |

O servidor verifica a agenda a cada minuto. Cada lembrete e cada resumo é
registrado em `agenda_notifications`, então reiniciar o container não repete
mensagens; ao remarcar um compromisso, o lembrete é rearmado. O resumo lista os
compromissos em aberto do restante da semana e não é enviado quando a semana
está vazia.

Antes de iniciar, o script verifica a porta escolhida e encerra uma instância anterior do TON-618 que esteja escutando nela. Processos de outros aplicativos não são encerrados; nesse caso, escolha outra porta ou encerre o processo manualmente. A verificação requer `lsof` ou `fuser`.

Para ARM64, compile nativamente no dispositivo ou configure um compilador C cruzado para o alvo. Como SQLite usa `cgo`, `GOARCH=arm64` isoladamente não produz um binário executável com o driver.

## Recursos

- Busca paginada por título ou conteúdo, com FTS5.
- Árvore de pastas virtual com notas clicáveis dentro de cada pasta; crie notas e pastas pelos ícones ao lado de “Todas as notas”. Os itens são carregados sob demanda em lotes e podem ser movidos por arrastar e soltar. `Shift+clique` seleciona um intervalo de notas e `Ctrl/Cmd+clique` alterna notas na seleção; arraste a seleção para mover várias notas juntas ou pressione `Delete` para excluí-las após confirmação. A nota aberta é destacada no explorador e sua pasta é expandida automaticamente.
- Abrir notas pela árvore ou pelos cards de busca no painel principal, sem janela modal.
- Criar, editar e excluir notas com salvamento automático no SQLite e restauração da pesquisa ao voltar; notas e pastas podem ser reorganizadas pelo explorador lateral.
- Anexos enviados pelo editor ficam em `attachments/<id-da-nota>/` no diretório de dados, sem depender do caminho virtual da nota. O editor oferece upload, download e exclusão, insere links Markdown no conteúdo e pode mostrar imagens raster compatíveis no preview. O limite é 25 MiB por arquivo.
- A API calcula backlinks e relações a partir de links Markdown e wikilinks resolvidos pelo título/caminho virtual das notas. A interface inclui um grafo interativo com filtro por título/pasta, destaque de conexões, zoom, movimento e abertura de notas.
- Ao renomear uma nota, os links de entrada são atualizados: wikilinks (`[[Título]]`, `[[Título|alias]]`, `[[Pasta/Título]]`, `[[Título.md]]`, `[[Título#seção]]`), links Markdown e definições de referência passam a apontar para o novo título, preservando aliases, âncoras e trechos de código. Backlinks e grafo continuam apontando para a nota renomeada.
- O autocomplete de wikilinks sugere notas pelo título e, depois de `#`, os cabeçalhos da nota de destino (`[[Página#`). Também aceita `[[#` para cabeçalhos da própria nota, e os links com âncora abrem a nota já posicionada na seção correspondente.
- O painel **Tarefas** encontra marcações como `TODO:`, `FIXME:` e `BUG:` no texto de todas as notas, agrupa os resultados por nota e, com um clique, abre a nota na pasta correspondente e rola o editor e a pré-visualização até a linha marcada. Os marcadores são configuráveis em **Configurações → Tarefas**, ficam gravados no banco e valem para todos os navegadores que acessam a aplicação; eles também aparecem destacados no editor.
- Mover uma nota ou uma pasta preserva os links baseados em caminho: destinos relativos são recalculados a partir da nova localização e caminhos absolutos (`/Pasta/Nota`) acompanham a pasta movida, tanto nos links de entrada quanto nos de saída. Links por título e trechos de código permanecem inalterados.
- Editor Markdown próprio, inspirado no fluxo do Basalt, com barra de formatação, atalhos (`Ctrl/Cmd+B`, `I`, `K` e `Ctrl/Cmd+Alt+T` para inserir tabela; `Ctrl/Cmd+Alt+1/2/3` para escolher o modo e `Ctrl/Cmd+Alt+V` para alternar), desfazer/refazer, divisor redimensionável e modos dividido, edição e leitura. O modo edição destaca a sintaxe Markdown e blocos cercados usam Highlight.js (distribuição local, sem dependência de CDN); a leitura também colore o código e mostra o idioma informado na cerca, como ` ```js `. O realce do editor nunca altera a largura dos glifos e é atualizado linha a linha, para que seleção e cursor fiquem alinhados e as cores acompanhem a digitação; acima de 300 mil caracteres ele é desligado para manter a edição fluida. Colar conteúdo é um passo próprio de desfazer, e pares como `()`, `[]` e aspas fecham sozinhos sem duplicar o fechamento ao digitar ou colar.
- Notas com `note-type: markmap` no frontmatter são renderizadas como mapa mental interativo na pré-visualização (modos dividido e leitura) com a biblioteca Markmap, distribuída localmente em `web/frontend/vendor/markmap` e carregada sob demanda. O corpo Markdown continua editável; títulos e listas viram os nós do mapa, que aceita zoom, arraste e recolhimento de ramos. Opções do Markmap podem ser definidas no frontmatter em um bloco `markmap:`, por exemplo `maxWidth: 400`.
- Blocos de código com a linguagem `mermaid` são renderizados como diagramas na pré-visualização, com a biblioteca Mermaid 12 distribuída localmente em `web/frontend/vendor/mermaid` e carregada sob demanda. O tema do diagrama acompanha o tema claro/escuro do app e, em caso de erro de sintaxe, o código permanece visível com uma mensagem explicativa. O CSS do Mermaid é aplicado por folhas de estilo construídas (`CSSStyleSheet`), sem liberar estilos inline no CSP.
- Tags são lidas do frontmatter Markdown (`tags: sei-la`, lista YAML ou lista inline); tags legadas são migradas para o frontmatter quando a nota é aberta para edição. As tags aparecem no topo da lista e nos cards, podem ser clicadas para filtrar as notas e a API expõe a contagem de cada tag.
- A pesquisa no modo **Tabela** usa Tabulator e mostra colunas fixas (título, pasta, atualização) mais uma coluna para cada propriedade encontrada no frontmatter. O ícone de colunas ao lado da contagem de notas abre a lista de propriedades, onde é possível marcar quais exibir; a escolha fica salva no navegador e a busca continua filtrando por todas as colunas.
- Duas abas do navegador não sobrescrevem mais uma à outra silenciosamente: o editor envia a versão da nota junto com o salvamento e o servidor responde `409 Conflict` quando outra sessão já alterou o registro.
- Exportação de backup completo em um único arquivo `.zip`, com notas, pastas, tags, vínculos e anexos, além do endpoint de restauração do mesmo formato.
- Interface adaptada para desktop e mobile; tema claro/escuro.
- Design system em CSS puro, sem etapa de build: tokens em `web/frontend/styles/tokens.css`, base em `base.css`, componentes reutilizáveis em `components.css` e layouts de tela em `views.css`. Os temas claro e escuro, foco, movimento reduzido, tipografia e cores de sintaxe são derivados dos mesmos tokens.
- Paleta de comandos com `Ctrl/Cmd+K` para criar notas, navegar entre telas, alternar o tema, exportar backups e abrir notas por busca instantânea. A paleta também pode ser aberta pelo botão de busca na barra superior.
- O botão de ajuda na barra superior abre um diálogo com o conteúdo de `HELP.md`, na raiz do projeto, renderizado com o mesmo pipeline Markdown das notas. Editar o arquivo e reabrir o diálogo já mostra a versão nova.
- Captura via ntfy: mensagens de um tópico viram notas na pasta **Inbox**, com anexos, tags e título automático extraído das palavras mais representativas do texto e do nome dos arquivos. A configuração é feita por variáveis `NTFY_*` (veja **Captura via ntfy**).
- Agenda com apontamentos escritos em português (`dentista sexta 15h`, `reunião dia 24 às 9h`, `daqui a 3 dias`): o ícone de calendário na barra lateral abre um campo com prévia da data interpretada e a lista agrupada por semana, com opção de concluir e excluir. Os lembretes saem por ntfy 24 horas antes e em um resumo semanal (veja **Agenda e avisos**). O parser usa o chrono-node distribuído localmente em `web/frontend/vendor/chrono`.

O preview usa Goldmark no backend. HTML bruto é mantido inativo e destinos com esquemas inseguros em links/imagens são neutralizados.

Títulos de notas não são únicos. Um wikilink por título (`[[Relatório]]`) resolve para a nota de menor ID quando houver mais de uma; para desambiguar, use o caminho virtual (`[[Pasta/Relatório]]`). Renomear uma nota reescreve apenas os links que resolviam para ela.

O servidor envia cabeçalhos de segurança (`Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options` e `Referrer-Policy`), limita o corpo das requisições e registra mutações da API, falhas e requisições lentas no log.

## Atalhos de digitação e blocos dinâmicos

No editor, digitar um atalho no começo de uma palavra expande o texto no cursor (`Tab` expande na hora e `Ctrl/Cmd+Z` desfaz):

| Atalho | Resultado |
| --- | --- |
| `;hoje` | data atual em ISO (`2026-11-16`) |
| `;data` | data atual em `dd/mm/aaaa` |
| `;hora` | hora e minuto atuais |
| `;dia` | dia da semana e data |
| `;amanha` / `;ontem` | datas relativas em ISO |
| `;tabela3x4` | 3 colunas e 4 linhas de corpo (máximo 12x20); as dimensões são obrigatórias |

O preview interpreta comentários `<!-- ton618:... -->` sozinhos na linha e os substitui por conteúdo gerado a partir do banco. A saída é Markdown, com links que abrem as notas no próprio app:

| Bloco | Argumentos | Conteúdo gerado |
| --- | --- | --- |
| `<!-- ton618:tasks -->` | `pasta="Projetos"`, `limite=N` | linhas com marcadores de tarefa |
| `<!-- ton618:backlinks -->` | `limite=N` | notas que apontam para esta |
| `<!-- ton618:recentes -->` | `pasta="X"`, `limite=N` | últimas notas alteradas |
| `<!-- ton618:toc -->` | `nivel=3` | índice dos cabeçalhos da nota |
| `<!-- ton618:links -->` | `limite=N` | links de saída da nota, com destinos ausentes sinalizados |
| `<!-- ton618:tabela -->` | `colunas`, `pasta`, `tag`, `ordenar`, `limite` | tabela de notas, com filtros por coluna |

Cada nota aceita até 20 blocos, com até 50 itens cada. Nomes ou argumentos inválidos aparecem como aviso no preview, e `backlinks` e `links` exigem uma nota já salva.

No bloco `tabela`, cada item de `colunas` é uma coluna e pode carregar o valor que filtra as linhas: `colunas="titulo,pasta=Projetos,tags=amigo"` mostra **Título**, **Pasta** e **Tags**, mantendo apenas as notas da pasta `Projetos` com a tag `amigo`. As colunas aceitam `titulo`, `pasta`, `tags`, `atualizado`, `criado` e qualquer propriedade do frontmatter (`status`, `prioridade`…). Valores com espaço podem ser citados, inclusive com aspas aninhadas — `colunas="tags="amigo",pasta="sei lá""` —, e `|` separa alternativas (`tags=amigo|família`). Filtros de colunas diferentes se somam (E); na mesma coluna são alternativas (OU). Use `ordenar="prazo desc"` (ou `titulo`, `pasta`, `atualizado`, `criado`) para a ordem e `limite=N`, até 50, para o tamanho.

## Dados, anexos e backup

- As notas, pastas vazias e metadados ficam em `notes.db` no diretório de dados. Os caminhos das pastas associadas às notas também são mantidos nas próprias notas. O índice de busca FTS5 e o índice de vínculos (`note_links`) são mantidos no mesmo banco. O grafo e os backlinks são resolvidos a partir desse índice, sem reler o conteúdo de todas as notas a cada consulta.
- O estado da captura ntfy (último evento e IDs já processados) fica em `app_settings`, no mesmo `notes.db`; não há arquivo de estado separado para backup.
- Anexos são gravados em `attachments/<id-da-nota>/` no mesmo diretório de dados. O nome físico é aleatório; o nome original e o tipo de mídia ficam nos metadados SQLite. Assim, mover a nota para outra pasta virtual não move nem quebra o arquivo.
- Ao excluir uma nota, seus metadados de anexos são removidos pelo SQLite e os arquivos daquela nota são apagados do disco.
- Use **Configurações → Backup** para exportar um `.zip`. A exportação inclui `manifest.json`, cada nota como um arquivo Markdown legível dentro da mesma hierarquia de pastas do aplicativo (`notes/Pasta/Subpasta/…`) e os anexos de cada nota em uma pasta própria (`attachments/<id> - <título>/…`). O endpoint de restauração continua aceitando backups antigos e novos, preservando notas, pastas, tags, anexos e IDs para que os links dentro do conteúdo continuem funcionando. A restauração é tudo ou nada: um arquivo inválido não altera os dados existentes.
- Para backup manual, ainda é possível parar o servidor e copiar **o arquivo `notes.db` e a pasta `attachments/` juntos**. Restaurar somente o banco preserva as referências, mas não recupera o conteúdo dos arquivos; restaurar somente os anexos não recupera as notas nem os metadados.
- As pastas exibidas na árvore são virtuais: não são criadas como diretórios no disco. Apenas os anexos usam armazenamento em arquivos.

Ao anexar um arquivo pelo editor, uma imagem raster compatível é inserida como `![nome](URL)` e outros arquivos como `[nome](URL)`. A URL usa o ID da nota e do anexo; com autenticação ativada, o download também requer uma sessão válida.

## API principal

- `GET /api/notes?limit=30&offset=0&folder=...&tag=...`
- `POST /api/notes`
- `GET`, `PUT` e `DELETE /api/notes/{id}` (`PUT` aceita `version`; uma versão desatualizada retorna `409` com `{ "error", "note" }`)
- `GET /api/search?q=...&mode=title|content&limit=30&offset=0&folder=...&tag=...` (`mode` assume `title` quando omitido; `total_capped: true` indica que o total foi limitado a 1.000 resultados)
- `GET /api/tags` (nome e contagem de cada tag, sem diferenciar maiúsculas)
- `GET /api/tasks?markers=TODO,FIXME` (linhas com marcadores de tarefa; sem `markers`, usa os marcadores salvos no servidor)
- `GET` e `PUT /api/task-markers` (lista de marcadores compartilhada; `PUT` recebe `{ "markers": ["TODO", "LATER"] }`)
- `GET /api/folders`
- `POST /api/folders` com `{ "path": "Projetos/Ideias" }`
- `POST /api/folders/move` com `{ "source": "Antiga", "target": "Arquivo" }`
- `POST /api/folders/rename` com `{ "source": "Projetos/Antiga", "name": "Nova" }`
- `PATCH /api/notes/{id}/folder` com `{ "folder": "Projetos" }`
- `GET /api/folder-notes?folder=Projetos&limit=100&offset=0` (inclua `folder=` para listar somente notas sem pasta)
- `GET /api/tree-notes?folder=&folder=Projetos&limit=100` (árvore de pastas e notas diretas de todas as pastas expandidas em uma única resposta)
- `GET /api/notes/{id}/backlinks` e `GET /api/graph` (o grafo aceita `folder=...` e/ou `tag=...` para limitar nós e arestas)
- `GET /api/backup` (download `.zip`) e `POST /api/backup` (corpo binário do `.zip`)
- `GET` e `POST /api/notes/{id}/attachments`; `GET` e `DELETE /api/notes/{id}/attachments/{attachment_id}` (upload multipart no campo `file`)
- `GET /api/auth/status`, `POST /api/auth/login` e `POST /api/auth/logout`
- `POST /api/preview` com o corpo Markdown em texto simples
- `GET /api/help` com o conteúdo de `HELP.md` renderizado em HTML
- `GET /api/health`

Listagens aceitam limites de 1 a 100 registros e filtram por tag exata, sem diferenciar maiúsculas de minúsculas. Títulos aceitam até 256 caracteres, conteúdo até 5 MiB e caminhos de pasta devem ser relativos. Uploads aceitam um arquivo de até 25 MiB; são enviados como `multipart/form-data` usando o campo `file`. Links para anexos são servidos como download; imagens raster podem ser exibidas inline com `?inline=1`.

A busca combina os termos digitados com `AND`, cada palavra valendo como prefixo: `subjuguem a terra` exige as três palavras na nota, em qualquer ordem. Não há stemming, então formas diferentes da mesma palavra (`subjugam` × `subjuguem`) não se encontram. Para exigir a sequência exata, use aspas: `"subjuguem a terra"`. Quando a busca estrita não retorna nada, o servidor repete a consulta aceitando qualquer um dos termos, ordenada por relevância (bm25), para que a nota não desapareça por causa de uma palavra divergente. A busca por título e por conteúdo partilha as mesmas regras.

O endpoint do grafo retorna `{ "nodes": [{ "id", "title", "folder" }], "edges": [{ "source", "target", "type" }] }` e inclui somente notas que participam de pelo menos uma relação. Os tipos de aresta são `markdown` e `wikilink`. Wikilinks aceitam `[[Título]]` e `[[Título|alias]]`; links Markdown locais resolvem caminhos de nota com ou sem extensão `.md`. URLs externas não viram relações entre notas.

Para manter uma nota fora da árvore do explorador de pastas e arquivos, adicione `hide_from_explorer: true` ao frontmatter YAML da nota. Isso não remove a nota das demais listagens, da busca ou do grafo.

Com autenticação habilitada, `POST /api/auth/login` recebe `{ "password": "..." }` em JSON e define o cookie de sessão; o navegador deve manter esse cookie nas chamadas seguintes. `GET /api/auth/status` informa se a autenticação está habilitada e se a sessão atual está autenticada.

As pastas continuam virtuais: são valores no SQLite, não diretórios físicos. O editor é uma implementação própria; nenhum código-fonte do Basalt foi copiado.

## Testes

```sh
cd backend
go test -tags sqlite_fts5 ./...
go vet -tags sqlite_fts5 ./...
go test -tags sqlite_fts5 -race ./...
go test -tags sqlite_fts5 -run '^$' -bench BenchmarkNoteGraph ./...
# Biblioteca sintética de 10 mil notas: listagem, busca, salvamento e preview.
go test -tags sqlite_fts5 -run '^$' -bench BenchmarkLibrary -benchtime 10x ./...
cd ../web/frontend
npm test
npm run lint
npx playwright install chromium   # uma vez por máquina
npm run test:e2e
```

Os testes E2E sobem um backend isolado em `127.0.0.1:18080` com autenticação habilitada e um diretório de dados temporário; eles não tocam nos seus dados. Use `E2E_PORT` para escolher outra porta.

## Limitações conhecidas

- O banco usa uma única conexão (`SetMaxOpenConns(1)`), adequada para uso pessoal. Muitos usuários simultâneos vão serializar as operações.
- O rate limit de login é por endereço IP direto (`RemoteAddr`). Atrás de um proxy reverso, todos os clientes compartilham o IP do proxy.
- A sessão é assinada com uma chave aleatória por processo: reiniciar o servidor exige novo login.
- Backup manual com o servidor em execução deve usar a exportação pela interface; copiar apenas `notes.db` sem o WAL pode perder as últimas alterações.
