# Vistas do mundo

Uma vista é um jeito de ver os mesmos agentes. Yggdrasil (a ilha 3D) é a principal; as outras ficam nesta pasta, uma por arquivo.

## O contrato

```js
export class Vista {
  constructor(el, op) {}   // el: caixa vazia que ocupa a tela; op.escolher(id), op.coberto() => px tapados à direita
  carregar(d) {}           // retrato: d.agentes, d.departamentos. Chamado de novo quando algo muda
  pulso(p) {}              // a cada 1,2 s: p.agentes = [{ id, estado, texto, ligado, com, lugar }]
  falar(de, texto) {}      // alguém falou: mostrar por alguns segundos
  festejar(id) {}          // concluiu uma tarefa
  focar(id) {}             // leve a câmera até o agente
  marcar(id) {}            // agente escolhido na lista, ou null
  tudo() {}                // enquadrar tudo
  opcoes() {}              // opcional: elementos com as escolhas da vista, para o menu Vista
  fechar() {}              // solte laço, ouvintes e memória da placa de vídeo
}
```

- Agente: `{ id, nome, papel, depto, espaco: { id, nome }, persona: { cores } }`. O projeto dele é `espaco`.
- Estados: `trabalhando`, `conversando` (com `com`), `reuniao`, `precisa`, `concluiu`, `papo` (com `com`), `comprando`, `livre`, `dormindo`.

## Regras

1. **Nada é encenado.** Movimento, luz ou mensagem que pareça trabalho só aparece quando `estado` diz isso. `conversando` liga dois agentes de verdade; `papo` é descanso e deve parecer descanso.
2. **`precisa` é sempre ocre** (`--chama`) e se acha de longe.
3. **Cores** de `trama.js` (`tinta(espaco.id, ids)`) para projetos e das variáveis de `tema.css` para o resto, lidas com `getComputedStyle` e relidas no evento `yggdrasil-aparencia`: a vista funciona no tema claro e no escuro.
4. **Sem neon, degradê, vidro, brilho ou desfoque.** Forma e sombra simples. A exceção é a vista Jarvis, que é uma rede de luzes em fundo preto e tem as próprias cores.
5. **Leve:** pare o laço com a janela oculta; desenhe a no máximo 30 quadros por segundo com tudo parado; com `semMovimento()` só redesenhe quando algo mudar.
6. **Funciona de 1 a 80 agentes** e de 1 a 20 projetos.
7. Arrastar move, roda aproxima, clicar num agente chama `op.escolher(id)`, passar o mouse mostra nome e estado. Nomes com `calc(Npx * var(--etiquetas))`.
8. CSS em `css/vista-<nome>.css`, com o prefixo `vt-<nome>`.
9. **Imagem própria:** `imagemDe("agente", id)` e `imagemDe("projeto", id)`, de `js/imagens.js`, devolvem um endereço ou `null`. Se houver imagem, a vista mostra; ouça `yggdrasil-imagens` para atualizar. O fundo da tela também muda de cor: nunca suponha que ele é claro.

Para ver sem abrir o aplicativo: `npx electron scripts/vista.cjs neuronios pasta-das-fotos`.
