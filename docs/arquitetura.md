# Arquitetura

O Yggdrasil é um aplicativo Electron para Windows. Ele abre terminais de verdade, organiza agentes de IA por projeto e mostra o que cada um está fazendo. A interface tem duas telas: **Mundo** e **Oficina**.

## Visão geral

```text
Janela do Electron (src/renderer)
        |  HTTP e WebSocket em 127.0.0.1:8740
Processo principal (src/main)
        |-- terminais reais (node-pty e ConPTY)  <-- CLI ygg
        |-- arquivos JSON na pasta de dados
        |-- Edge ou Chrome sem janela (navegador do canvas)
        '-- Python opcional (voz)
```

O servidor HTTP e WebSocket roda dentro do processo principal. A janela apenas carrega o endereço local. Por isso o servidor também funciona sem janela, com `node out/main/server-only.js`, como fazem a demonstração e o desenvolvimento.

Fechar a janela não encerra os agentes: o aplicativo continua na bandeja. Para encerrar tudo, use **Sair do Yggdrasil** no ícone da bandeja.

## Pastas do código

| Pasta | Conteúdo |
|---|---|
| `src/main` | Processo principal: servidor, serviços e rotas |
| `src/renderer` | Interface em JavaScript, sem etapa de compilação |
| `src/cli` | Cliente da CLI `ygg` |
| `resources` | Atalhos da CLI, ícones e serviço de voz |
| `scripts` | Compilação, demonstração, fotos da tela e ferramentas |
| `tests` | Testes com Vitest |

## Processo principal

| Arquivo | Papel |
|---|---|
| `index.ts` | Janela, bandeja, instância única e permissões |
| `server-only.ts` | Servidor sem janela |
| `app.ts` | Junta o servidor, os serviços e as rotas |
| `context.ts` | Cria e liga os serviços na ordem certa |
| `core/` | HTTP, segurança, caminhos, eventos, erros e histórico de atividades |
| `routes/` | Rotas HTTP e WebSocket |
| `services/` | Regras do aplicativo |

Principais serviços:

| Serviço | Papel |
|---|---|
| `workspaces.ts` | Projetos, terminais e tipos de agente |
| `agents.ts` | Conversa entre agentes, alcance no canvas e rotinas |
| `cli.ts` | Interpreta os comandos `ygg` e confere permissões |
| `code.ts` | Arquivos, Git, frentes e pull requests |
| `portal.ts` | Navegador dentro do canvas |
| `items.ts` | Papéis, prompts, equipes salvas, rotinas e contas |
| `imagens.ts` | Imagens próprias de agentes e projetos, e fotos de fundo |
| `data.ts` | Backups, exportação e importação |
| `importador.ts` | Traz projetos de outra pasta de dados compatível, que é só lida |
| `usage.ts` | Uso das contas do Claude Code e do Codex |
| `mundo/` | Personalidade, moedas, loja, reuniões, skills e voz |

## Interface

- `js/views/mundo.js` é o Mundo. A ilha em 3D fica em `js/mundo/` e usa three.js.
- `js/vistas/` tem as outras cinco vistas: Neurônios, Blocos, Formigueiro, Linhas e Jarvis. Cada uma é um arquivo, carregado só quando escolhido. O contrato está em [LEIA.md](../src/renderer/js/vistas/LEIA.md).
- `js/views/canvas.js` é a Oficina: terminais, notas, arquivos e navegadores. As peças ficam em `js/canvas/`.
- `js/casca.js` é a barra do alto, igual nas duas telas.
- `js/aparencia.js` guarda as preferências, e `js/paleta.js` calcula as cores a partir do fundo escolhido.
- `js/trama.js` dá a cor e o desenho de cada projeto. `js/imagens.js` cuida das imagens próprias, e `js/fundo.js`, das fotos de fundo.
- `css/tema.css` tem as cores, as letras e as peças comuns. Cada vista tem a própria folha, `css/vista-<nome>.css`.
- `js/api.js` faz as chamadas ao servidor com o token da sessão.
- `vendor/` guarda bibliotecas prontas. Veja [CREDITOS.md](../CREDITOS.md).

O three.js em `vendor/` é gerado por `node scripts/vendor.mjs`.

Alguns nomes mudam entre a tela e o código:

| Na tela | No código e na CLI |
|---|---|
| Projeto | `workspace` |
| Frente | `floor`, andar |
| Principal | térreo |
| Equipe salva | `partitura` |
| Grupo | `band`, banda |
| Navegador | `portal` |

## Como um pedido chega a outro agente

1. O agente roda `ygg ask "Nome" "pedido"` no terminal.
2. O cliente envia os argumentos para `/agent-api/cmd`, com a identidade e a chave daquele terminal.
3. O servidor confere se ele pode falar com o destino e escreve o pedido no outro terminal.
4. O servidor percebe o fim do turno. No Claude Code, isso vem dos hooks. Nos demais agentes, vem do silêncio na saída.
5. A resposta sai do registro da conversa do Claude Code ou, nos demais, da tela do terminal.

Os hooks valem só para os terminais abertos pelo Yggdrasil. As configurações do Claude Code do usuário não são alteradas.

## Mundo

O Mundo mostra o que acontece nos terminais. As seis vistas recebem os mesmos dados, a cada 1,2 segundo. Um agente trabalha quando há um turno aberto, conversa quando há um `ygg ask` em andamento e ganha moedas quando conclui um turno medido.

O sono e o tempo livre dos agentes saem do relógio e de um sorteio fixo, sem IA. As compras espontâneas e as conversas na taverna também não usam IA. O Claude Code instalado, no modelo Haiku, só entra para detalhar a personalidade de um agente novo e para decidir uma compra quando você convida o agente para a loja. O limite inicial é de 30 usos por dia e pode ser mudado, junto com a vida própria, nos ajustes do Mundo.

O uso, os controles e a diferença entre enfeite e estado real estão em [mundo.md](mundo.md).

## Dados e segurança

Não há banco de dados. Tudo fica em arquivos na [pasta de dados](configuracao.md#pasta-de-dados). As proteções do servidor estão em [SECURITY.md](../SECURITY.md).

## Por que só Windows

Os terminais usam o ConPTY. O código também depende de PowerShell, `taskkill`, caminhos do Edge e do Chrome no Windows e um instalador NSIS. Levar o projeto a outro sistema exige trocar essas partes.
