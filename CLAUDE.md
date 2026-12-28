# Yggdrasil

Aplicativo Electron para Windows que abre agentes de IA em terminais de verdade e mostra o trabalho deles. Os detalhes estão em [docs/arquitetura.md](docs/arquitetura.md).

## Rodar e testar

| Comando | Uso |
|---|---|
| `npm ci` | Instala as dependências |
| `npm start` | Compila e abre o aplicativo |
| `npm run demo` | Servidor com dados de exemplo em `http://127.0.0.1:8750`, sem ligar agentes |
| `npm run typecheck` | Confere os tipos |
| `npm test` | Roda os testes. `npx vitest run tests/arquivo.test.ts` roda um só |
| `npx electron scripts/vista.cjs linhas <pasta> [agentes] [claro\|escuro]` | Fotografa uma vista, com a demonstração aberta |

`src/renderer` não é compilado: recarregue a tela. Mudou `src/main` ou `src/cli`, compile de novo. Os testes usam uma pasta de dados temporária. Não teste na porta 8740, que é a do aplicativo em uso.

## Onde fica cada coisa

| Caminho | Conteúdo |
|---|---|
| `src/main/services`, `src/main/routes` | Regras e rotas, em TypeScript |
| `src/main/services/cli.ts` | Comandos `ygg`. O cliente é `src/cli/ygg.ts` |
| `src/renderer/js/views/mundo.js` | Tela Mundo. Peças da ilha em `js/mundo/` |
| `src/renderer/js/vistas` | As outras cinco vistas. O contrato está em `LEIA.md` |
| `src/renderer/js/views/canvas.js` | Tela Oficina. Peças em `js/canvas/` |
| `src/renderer/js/{casca,aparencia,paleta,trama,imagens}.js` | Barra, preferências, cores, tramas e imagens |
| `src/renderer/css/tema.css` | Cores, letras e peças comuns |

Não edite à mão `out/`, `resources/cli/ygg.js` nem `src/renderer/vendor/`.

## Design

- Forma e sombra simples. Sem neon, degradê, vidro, brilho ou desfoque. Sombra só no que flutua. A exceção é a vista Jarvis (`js/vistas/jarvis.js`).
- Azul (`--acao`) é seleção e ação principal. Ocre (`--chama`) é "precisa de você", sempre como fundo. Vermelho (`--err`) é erro e exclusão.
- Use as variáveis de `tema.css`, nunca uma cor fixa no lugar delas. A pessoa escolhe o fundo, então a tela precisa funcionar em claro e escuro.
- A cor de um projeto vem de `tinta()` e o desenho, de `trama()`.
- Não escreva `px` direto em `font-size`. Use `calc(Npx * var(--letra))`, com N de 12 para cima, ou `var(--etiquetas)` nos nomes do Mundo.
- Respeite `semMovimento()` e pare o desenho com a janela escondida.
- Nada é encenado: só mostre trabalho, conversa ou recompensa que aconteceu.

## Texto

- Português do Brasil simples, sem travessão. O aplicativo é **o Yggdrasil**.
- Na tela: Projeto, Frente, Principal, Equipe salva, Grupo, Navegador, Agentes, Histórico. A CLI e o código mantêm os nomes `workspace`, `floor`, `partitura`, `band` e `portal`.
- Texto vindo de dados entra por `textContent`, nunca por `innerHTML`.
- Mudou um comando, uma tecla, uma variável ou uma pasta, atualize `docs/`.
