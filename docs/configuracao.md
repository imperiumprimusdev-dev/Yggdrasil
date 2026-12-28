# Configuração

O Yggdrasil funciona sem configurar nada. As variáveis abaixo servem para mudar pastas, portas e programas.

Defina a variável antes de abrir o aplicativo. Se ele já estiver aberto, saia pelo ícone da bandeja e abra de novo.

```powershell
$env:YGG_PORT = "8790"
npm start
```

Assim, a mudança vale só para aquele terminal. Para deixá-la fixa, use as variáveis de ambiente do Windows.

## Porta

O servidor atende em `http://127.0.0.1:8740`. Se a porta estiver ocupada, o aplicativo avisa e não abre. Use `YGG_PORT` para trocar.

| Porta | Uso |
|---|---|
| 8740 | Aplicativo |
| 8742 | Voz, só quando ligada |
| 8750 | Demonstração (`npm run demo`) |

## Pasta de dados

O padrão é `%LOCALAPPDATA%\Yggdrasil`. Para abri-la, use **Abrir pasta de dados** no ícone da bandeja.

| Item | Conteúdo |
|---|---|
| `workspaces\` | Um arquivo JSON por projeto |
| `items\` | Papéis, prompts, equipes salvas, rotinas e contas |
| `imagens\` | Imagens próprias de agentes e projetos, e fotos de fundo |
| `scrollback\` | Histórico dos terminais |
| `mundo\` | Moedas, tarefas, conversas e reuniões do Mundo |
| `agentes\` | Atalhos para as skills de cada agente |
| `accounts\` | Pastas de configuração das contas extras |
| `floors\` | Pastas de trabalho das frentes |
| `portals\` | Perfil usado pelo navegador do canvas |
| `portal-shots\` | Capturas de tela do navegador do canvas |
| `backups\` | Backups em zip |
| `voz\` | Python e modelos da voz, se instalada |
| `activity.jsonl` | Histórico de atividades |
| `claude-hooks.json` | Hooks usados só nos terminais do Yggdrasil |
| `window.json` | Tamanho e posição da janela |

O aplicativo faz um backup automático por dia e guarda os 20 mais recentes. Os backups manuais não são apagados sozinhos. O zip inclui projetos, itens, imagens próprias, fotos de fundo e dados do Mundo. Ele não inclui histórico dos terminais, pastas das contas, frentes nem voz. Para criar ou restaurar um backup, abra **Ajustes** e **Dados e backups** na Oficina.

As preferências de aparência, a vista escolhida, a cor da vista Jarvis, a hora e o clima do cenário ficam no armazenamento da própria janela, fora dessa pasta.

## Variáveis que você pode definir

### Aplicativo

| Variável | Para que serve | Padrão |
|---|---|---|
| `YGG_PORT` | Porta do servidor | `8740` |
| `YGG_DATA_DIR` | Pasta de dados | `%LOCALAPPDATA%\Yggdrasil` |
| `YGG_FLOORS_ROOT` | Pasta das frentes | `floors`, na pasta de dados |
| `YGG_CLAUDE_EXE` | Caminho do Claude Code usado para detectar o programa e nas decisões do Mundo. Os terminais continuam chamando `claude` | O `claude` encontrado no `PATH` |
| `YGG_IMPORTAR_DE` | Pasta de dados lida por **Importar projetos**, que nunca a altera | Primeira pasta compatível em `%LOCALAPPDATA%` |

### Navegador do canvas

| Variável | Para que serve | Padrão |
|---|---|---|
| `YGG_PORTAL_BROWSER` | Caminho do Edge ou do Chrome | O primeiro encontrado, com preferência pelo Edge |
| `YGG_PORTAL_PROFILE` | Pasta do perfil do navegador | `portals\profile`, na pasta de dados |

### Voz

| Variável | Para que serve | Padrão |
|---|---|---|
| `YGG_VOZ_PYTHON` | Python usado pela voz | `voz\venv\Scripts\python.exe`, na pasta de dados |
| `YGG_VOZ_MODELOS` | Pasta do modelo do Whisper | `voz\modelos`, na pasta de dados |
| `YGG_VOZ_HF` | Pasta do Hugging Face | `voz\hf`, na pasta de dados |
| `YGG_VOZ_PORT` | Porta do serviço de voz | `8742` |

Veja [voz.md](voz.md).

### Desenvolvimento e testes

| Variável | Para que serve |
|---|---|
| `YGG_HORA` | Fixa a hora do Mundo, inclusive a da rotina dos agentes. Aceita fração: `14.5` é 14h30 |
| `YGG_TOKEN` | Fixa o token da sessão. Sem ela, o token é sorteado. Não use no dia a dia |
| `YGG_SKIP_BROWSER` | Com qualquer valor, pula os testes que abrem o navegador |

## Variáveis que o Yggdrasil define

Não é preciso mexer nelas. Elas servem para os agentes, a CLI e os scripts.

Em cada terminal:

| Variável | Conteúdo |
|---|---|
| `YGG_URL` | Endereço do servidor |
| `YGG_TERMINAL_ID` | Identificador do terminal |
| `YGG_TERMINAL_NAME` | Nome do terminal |
| `YGG_WORKSPACE_ID` | Identificador do projeto |
| `YGG_AGENT_KEY` | Chave secreta do terminal. Não compartilhe |
| `YGG_NODE` | Programa que executa a CLI |
| `YGG_CLI` | Caminho de `ygg.js` |
| `YGG_CLI_SH` | Caminho da CLI para o Git Bash |

No script `--pre-run` de uma rotina:

| Variável | Conteúdo |
|---|---|
| `YGG_ROUTINE_NAME` | Nome da rotina |
| `YGG_TERMINAL_NAME` | Nome do terminal de destino |
| `YGG_WORKSPACE_NAME` | Nome do projeto |
| `YGG_WORKSPACE_DIR` | Pasta do projeto |

No serviço de voz, `YGG_VOZ_SENHA` leva a senha sorteada para aquela execução.
