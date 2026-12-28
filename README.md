# Yggdrasil

O Yggdrasil é um aplicativo para Windows que abre agentes de IA em terminais de verdade, deixa um conversar com o outro e mostra o que cada um está fazendo.

Ele tem duas telas:

- **Oficina:** um canvas com terminais, notas, arquivos e navegadores, separados por projeto.
- **Mundo:** os mesmos agentes em seis vistas, da ilha em 3D a um mapa de linhas.

![A ilha em 3D, com um personagem para cada agente](docs/imagens/mundo.png)

## O que ele faz

- Roda Claude Code, Codex, Gemini CLI, OpenCode e terminais comuns, como PowerShell, Git Bash e WSL.
- Deixa os agentes trocarem pedidos, reuniões e notas pelo comando `ygg`.
- Mostra quem está trabalhando, conversando, livre ou esperando a sua autorização.
- Separa tarefas em **frentes**, cada uma com a própria pasta e branch do Git.
- Guarda papéis, prompts, equipes salvas e rotinas com horário.
- Faz um backup por dia dos projetos.
- Tem [voz local](docs/voz.md) opcional para falar com os agentes.

| | |
|---|---|
| ![Oficina, com terminais e notas](docs/imagens/oficina.png) Oficina | ![Agentes como neurônios](docs/imagens/neuronios.png) Neurônios |
| ![Agentes em uma vila de cubos](docs/imagens/blocos.png) Blocos | ![Agentes em um formigueiro](docs/imagens/formigueiro.png) Formigueiro |
| ![Agentes em um mapa de linhas](docs/imagens/linhas.png) Linhas | ![Agentes como uma rede de luzes](docs/imagens/jarvis.png) Jarvis |

As imagens usam projetos e estados de exemplo.

## Requisitos

- Windows, com o Git instalado para usar as frentes.
- Pelo menos um agente instalado e com login feito: [Claude Code](https://code.claude.com/docs), Codex, Gemini CLI ou OpenCode. Eles não vêm com o Yggdrasil e seguem os preços e regras de cada fornecedor.
- Edge ou Chrome, para o navegador dentro do canvas.
- GitHub CLI (`gh`), só para trabalhar com pull requests.

O Claude Code é o agente com mais recursos aqui. Os avisos de autorização, as moedas e o placar dependem dele.

## Instalar

1. Abra a página **Releases** deste repositório e baixe o instalador `.exe`.
2. Execute o arquivo. A instalação vale só para o seu usuário e não pede senha de administrador.

O instalador não tem assinatura digital, então o Windows pode mostrar um aviso. Se ainda não houver uma versão publicada, rode a partir do código.

## Rodar a partir do código

Você precisa do Node.js 22.12 ou mais novo. Na pasta do projeto:

```powershell
npm ci
npm start
```

Para conhecer sem ligar agentes nem gastar tokens, use a demonstração e abra `http://127.0.0.1:8750` no navegador:

```powershell
npm run demo
```

Ela usa dados de exemplo em uma pasta separada.

## Começar

1. Na **Oficina**, crie um projeto e escolha a pasta dele.
2. Adicione um agente e faça o login no terminal, se ele pedir.
3. Vá para o **Mundo** e clique no agente para conversar.

Fechar a janela não encerra os agentes. Para encerrar tudo, use **Sair do Yggdrasil** no ícone perto do relógio.

## Privacidade

- Os projetos, as notas e o histórico ficam no seu computador, em `%LOCALAPPDATA%\Yggdrasil`.
- O Yggdrasil não tem conta, servidor próprio nem coleta de uso.
- O servidor interno atende em `127.0.0.1:8740`, só neste computador.
- Cada agente envia as conversas ao próprio fornecedor, como faria fora do Yggdrasil.
- A voz roda no computador. Ela só usa a internet para baixar os modelos.

Um agente tem as mesmas permissões que você e pode alterar os seus arquivos. Leia [SECURITY.md](SECURITY.md) antes de usar.

## Limites conhecidos

- Funciona só no Windows.
- A interface está só em português.
- Fora do Claude Code, o fim de uma resposta é percebido pelo silêncio do terminal. Isso é menos exato.
- A voz precisa ser instalada à mão.
- Não há atualização automática.
- Uma frente separa arquivos, mas não isola o agente do resto do computador.

## Documentação

| Documento | Assunto |
|---|---|
| [Guia do Mundo](docs/mundo.md) | Vistas, teclas, painéis e aparência |
| [CLI `ygg`](docs/cli.md) | Comandos usados pelos agentes |
| [Configuração](docs/configuracao.md) | Portas, pastas e variáveis |
| [Voz](docs/voz.md) | Instalar e usar a voz |
| [Arquitetura](docs/arquitetura.md) | Como o código está organizado |
| [Como contribuir](CONTRIBUTING.md) | Testes, regras e pull requests |

## Licença e créditos

O código usa a [licença MIT](LICENSE). As bibliotecas e fontes usadas estão em [CREDITOS.md](CREDITOS.md), e os textos das licenças, em [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).

## In English

Yggdrasil is a Windows desktop app that runs AI coding agents, such as Claude Code, Codex, Gemini CLI and OpenCode, in real terminals. Agents can message each other through the `ygg` command, and you can watch what each one is doing in five views, from a 3D island to a line map. Projects and history stay on your computer, while each agent still talks to its own provider. The interface and the documentation are in Brazilian Portuguese. MIT licensed.
