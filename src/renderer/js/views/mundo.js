// Mundo 3D: a vista principal do Yggdrasil. A oficina de terminais fica em views/canvas.js.
import { btn, clear, h, toast, toastError } from "../ui.js";
import { api } from "../api.js";
import { ic } from "../canvas/icons.js";
import { Cena } from "../mundo/cena.js";
import { Minimapa } from "../mundo/minimapa.js";
import { RUNAS } from "../mundo/pontos.js";
import { botaoBarra, naBarra } from "../casca.js";
import { carregarImagens, quadro } from "../imagens.js";
import { trama } from "../trama.js";
import { VozTela } from "../mundo/voz.js";
import * as P from "../mundo/paineis.js";

const MODOS = [["visao", "De cima", "1"], ["terceira", "Caminhar", "2"]], TRABALHA = ["trabalhando", "conversando", "reuniao"];
const NAV = [["reunioes", "Reuniões"], ["voce", "Você"], ["historico", "Histórico"], ["ajustes", "Ajustes"]];
/** Jeitos de ver os mesmos agentes. A ilha é a principal; as outras ficam em js/vistas e só são baixadas quando escolhidas. */
const VISTAS = [["yggdrasil", "Yggdrasil", "ilha em 3D"], ["neuronios", "Neurônios", "rede em 3D"], ["blocos", "Blocos", "vila de cubos em 3D"], ["formigueiro", "Formigueiro", "túneis em 2D"], ["linhas", "Linhas", "mapa em 2D"], ["jarvis", "Jarvis", "rede de luzes em 3D"]];
const HORAS = [["real", "Hora real"], ["amanhecer", "Amanhecer"], ["dia", "Dia"], ["entardecer", "Entardecer"], ["noite", "Noite"]], CLIMAS = [["limpo", "Limpo"], ["neve", "Neve"], ["nevoa", "Névoa"]];
const guardado = (k, p) => { try { return JSON.parse(localStorage.getItem(`yggdrasil.${k}`)) ?? p; } catch { return p; } }, guardar = (k, v) => { try { localStorage.setItem(`yggdrasil.${k}`, JSON.stringify(v)); } catch { /* vale só agora */ } };

export async function render(main) { const m = new Mundo(main); try { await m.iniciar(); } catch (e) { m.fechar(); throw e; } return () => m.fechar(); }

class Mundo {
  constructor(main) { this.main = main; this.falas = []; this.pensando = new Set(); this.aberto = null; }
  ag(id) { return this.por.get(id); }
  est(id) { return this.pEst?.get(id); }
  item(id) { return this.itens.get(id); }

  async iniciar() {
    this.montar(); this.d = await api.get("/api/mundo"); this.indexar(); this.seq = this.d.seq;
    this.cena = new Cena(this.palco, { reino: (r) => { this.filtro.value = r.nome; this.lista(true); }, escolher: (id) => this.escolher(id), coberto: () => this.coberto(), comigo: (id) => this.pensando.has(id) && Date.now() - this.pediEm < 25_000, modo: (x) => this.pintarModo(x), movel: (id) => this.aoMovel?.(id), moveu: (x) => this.salvarMim((v) => ({ moveis: v.moveis.map((q) => (q.item === x.item ? x : q)) })).catch(toastError), onde: (t) => this.lugar(t), dica: (l, tecla, sentado) => this.pintarDica(l, tecla, sentado), usar: (l) => this.usar(l), tecla: (e) => this.tecla(e), teclaSolta: (e) => { if (e.code === "KeyV") this.voz.apertar(false).catch(toastError); } });
    this.voz = new VozTela({ estado: () => this.pintarVoz(), ouviu: (t) => this.enviar(t), erro: toastError, fala: (id, s) => { const g = this.cena.ag.get(id); if (g) g.falando = s; }, posicao: (id) => this.posicaoSom(id) });
    void carregarImagens().catch(toastError); this.cena.setAmbiente(guardado("ceu", { hora: "real", clima: "limpo" })); this.cena.carregar(this.d); await this.pulsar(); this.cena.aplicarModo(); this.mapa = new Minimapa(this.cena); this.mapa.el.hidden = !guardado("minimapa", false); this.canto.prepend(this.mapa.el); const v = guardado("vista", "yggdrasil"); if (v !== "yggdrasil") await this.verComo(v); else if (!sessionStorage.getItem("yggdrasil.abriu")) { sessionStorage.setItem("yggdrasil.abriu", "1"); this.cena.abrir(); } this.pintarModo("visao"); this.lista(); void this.voz.atualizar();
    this.t2 = setInterval(() => { this.quemOuve(); this.voz.espaco(); }, 250); window.__mundo = this;
  }
  indexar() { this.por = new Map(this.d.agentes.map((a) => [a.id, a])); this.itens = new Map(this.d.loja.map((i) => [i.id, i])); }
  async recarregar() { await this.filaMim; const n = this.vezMim, d = await api.get("/api/mundo"); if (n !== this.vezMim) d.voce = this.d.voce; this.d = d; /* leitura mais velha que um salvamento não desfaz o que a pessoa acabou de mudar */ this.indexar(); this.cena.carregar(this.d); this.outra?.carregar(this.d); this.lista(true); this.aoMim?.(); }

  montar() {
    this.palco = h("div.mu-palco"); this.caixa = h("div.mu-outra", { hidden: true }); this.agentesEl = h("div.mu-agentes"); this.conta = h("span"); this.filtro = h("input", { type: "search", placeholder: "Buscar", "aria-label": "Buscar agente ou projeto" }); this.filtro.addEventListener("input", () => this.lista(true));
    this.nav = NAV.map(([k, n]) => botaoBarra({ nome: n, id: k, onClick: () => (this.aberto?.[0] === k ? this.fecharPainel() : this.abrir(k)) })); this.onde = naBarra({ onde: "Ilha inteira", itens: this.nav }).onde;
    this.modos = h("div.mu-pe.mu-modos", { role: "group", "aria-label": "Câmera" }, MODOS.map(([k, r, n]) => h("button", { type: "button", title: `${r} (tecla ${n})`, dataset: { k }, onclick: () => this.cena.setModo(k) }, r)));
    this.dica = h("div.mu-dica", { hidden: true }); this.canto = h("div.mu-canto");
    this.texto = h("textarea", { rows: 1, maxlength: 4000, "aria-label": "Mensagem" }); this.texto.addEventListener("input", () => { this.texto.style.height = "auto"; this.texto.style.height = `${Math.min(170, this.texto.scrollHeight)}px`; });
    this.texto.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); void this.enviar(); } if (e.key === "Escape") { this.texto.blur(); this.cena.cv.focus(); } });
    this.para = h("div.mu-para"); this.aviso = h("div.mu-aviso", { hidden: true, role: "status" }); this.mic = h("button.mu-mic", { type: "button", onclick: () => this.usarMic() }, ic("ai"));
    this.compositor = h("div.mu-compor", { hidden: true }, this.aviso, this.para, h("div.mu-compor-linha", this.texto, this.mic, btn("Enviar", { kind: "primary", onClick: () => this.enviar() })));
    this.painel = h("aside.mu-painel", { hidden: true, "aria-label": "Painel" }); this.novidades = h("div.mu-novidades", { "aria-live": "polite" });
    this.menuVista = h("div.mu-menu", { hidden: true }); this.bVista = h("button", { type: "button", title: "Escolher como ver os agentes", "aria-expanded": "false", onclick: () => this.abrirVista() }, "Vista");
    this.canto.append(this.menuVista, h("div.mu-pe", this.bVista));
    const aberta = guardado("agentes", innerWidth > 1000); this.bCol = h("button.mu-abre", { type: "button", title: "Mostrar os agentes", hidden: aberta, onclick: () => this.coluna(true) }, "Agentes");
    this.col = h("aside.mu-col", { "aria-label": "Agentes", hidden: !aberta }, h("div.mu-col-topo", h("h2", "Agentes ", this.conta), h("button", { type: "button", title: "Skills instaladas e quem usa cada uma", onclick: () => this.abrir("skills") }, "Skills"), h("button", { type: "button", title: "Esconder a lista", "aria-label": "Esconder a lista de agentes", onclick: () => this.coluna(false) }, ic("x"))), h("label.mu-busca", ic("search"), this.filtro), this.agentesEl);
    this.barraFoto = h("div.mu-foto-barra", { hidden: true }, h("span", "Gire e aproxime à vontade"), btn("Salvar imagem", { kind: "primary", sm: true, onClick: () => this.salvarFoto() }), btn("Sair", { sm: true, onClick: () => this.fotografar(false) }));
    this.raiz = h("div.mu", this.col, h("div.mu-area", this.palco, this.caixa, this.novidades, this.dica, this.bCol, this.modos, this.compositor, this.canto, this.painel, this.barraFoto)); clear(this.main, this.raiz);
    // Depois de um clique num botão fora do painel, o teclado volta para o mundo (andar, E, Espaço).
    this.raiz.addEventListener("click", (e) => { if (e.detail && e.target.closest("button") && !e.target.closest(".mu-painel, .mu-menu, .mu-compor")) queueMicrotask(() => { if (!this.painel.contains(document.activeElement)) this.cena?.cv.focus({ preventScroll: true }); }); });
    this.atalho = (e) => { const n = /^Digit([1-6])$/.exec(e.code)?.[1]; if (n && e.altKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); void this.verComo(VISTAS[n - 1][0]); } else if (e.key === "Escape" && !this.menuVista.hidden) this.abrirVista(false); else if (this.cena?.parada && !e.ctrlKey && !e.altKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !document.querySelector("dialog[open]")) { if (e.key === "Escape") this.fecharPainel(); if (e.key === "Enter" && e.target.tagName !== "BUTTON") { e.preventDefault(); this.escrever(); } } }; addEventListener("keydown", this.atalho); this.aoCaber = () => this.caber(); for (const e of ["resize", "yggdrasil-aparencia"]) addEventListener(e, this.aoCaber);
  }
  coluna(abre) { this.col.hidden = !abre; this.bCol.hidden = abre; guardar("agentes", abre); }
  /** Sem espaço para tudo, a lista dá lugar ao painel aberto. */
  caber() { this.raiz.classList.remove("apertado"); if (!this.painel.hidden && !this.col.hidden) this.raiz.classList.toggle("apertado", this.raiz.clientWidth - this.col.offsetWidth - this.painel.offsetWidth < 420); }
  coberto() { return this.painel.hidden ? 0 : this.painel.offsetWidth; }
  lugar(t) { if (!this.cena?.parada) this.onde.textContent = t; }

  // ---------------------------------------------------------------- jeitos de ver
  /** Troca o jeito de ver. A ilha fica parada enquanto outra vista está aberta, para não gastar a placa de vídeo à toa. */
  async verComo(id) {
    const v = VISTAS.find((x) => x[0] === id) || VISTAS[0], vez = (this.vezVista = (this.vezVista || 0) + 1); id = v[0]; if (id === (this.vista || "yggdrasil")) return; if (this.cena.fotografando) this.fotografar(false);
    let Vista = null; if (id !== "yggdrasil") try { ({ Vista } = await import(`../vistas/${id}.js`)); } catch (e) { toastError(e); return; } if (this.fim || vez !== this.vezVista) return;
    if (this.aberto?.[0] === "quarto") this.fecharPainel(); this.outra?.fechar(); this.outra = null; clear(this.caixa); this.vista = id; guardar("vista", id); const ilha = !Vista; if (!ilha && this.cena.modo !== "visao") this.cena.setModo("visao");
    this.cena.parada = !ilha; this.palco.hidden = !ilha; this.caixa.hidden = ilha; this.modos.hidden = !ilha; this.dica.hidden = true; this.mapa.el.classList.toggle("fora", !ilha); this.onde.textContent = ilha ? "Ilha inteira" : v[1];
    if (Vista) try { this.outra = new Vista(this.caixa, { escolher: (x) => this.escolher(x), coberto: () => this.coberto() }); this.outra.carregar(this.d); if (this.p) this.outra.pulso(this.p); this.outra.marcar(this.sel || null); } catch (e) { console.error(e); toastError(e); this.outra = null; await this.verComo("yggdrasil"); return; }
    if (!this.menuVista.hidden) this.pintarVista(); this.alvos = null; this.quemOuve();
  }
  verAgente(id) { if (this.outra) this.outra.focar(id); else this.cena.verAgente(id); }
  verTudo() { if (this.outra) this.outra.tudo(); else { this.cena.setModo("visao"); this.cena.tudo(); } }
  abrirVista(abre = this.menuVista.hidden) {
    this.menuVista.hidden = !abre; this.bVista.setAttribute("aria-expanded", String(abre)); if (this.foraVista) removeEventListener("pointerdown", this.foraVista, true); this.foraVista = null; if (!abre) return; this.pintarVista();
    this.foraVista = (e) => { if (!this.menuVista.contains(e.target) && !this.bVista.contains(e.target)) this.abrirVista(false); }; addEventListener("pointerdown", this.foraVista, true);
  }
  pintarVista() {
    const ilha = !this.cena.parada, a = this.cena.ambiente, grupo = (t, l, k) => h("div", h("b", t), h("div.ap-op", { role: "group", "aria-label": t }, l.map(([v, r]) => h("button", { type: "button", "aria-pressed": String(a[k] === v), onclick: () => { this.cena.setAmbiente({ [k]: v }); guardar("ceu", a); this.pintarVista(); } }, r))));
    clear(this.menuVista, h("div.mu-vistas", { role: "group", "aria-label": "Como ver os agentes" }, VISTAS.map(([k, n, t], i) => h("button", { type: "button", title: `Alt+${i + 1}`, "aria-pressed": String(k === (this.vista || "yggdrasil")), onclick: () => this.verComo(k) }, h("b", n), h("small", t)))),
      ilha ? [grupo("Hora do cenário", HORAS, "hora"), grupo("Clima", CLIMAS, "clima")] : this.outra?.opcoes?.(),
      h("div.mu-acoes", btn("Ver tudo", { sm: true, onClick: () => { this.verTudo(); this.abrirVista(false); } }), ilha ? [btn("Meus olhos", { sm: true, title: "Andar em primeira pessoa (tecla 3)", onClick: () => { this.abrirVista(false); this.cena.setModo("primeira"); this.cena.cv.focus(); } }), btn(this.mapa.el.hidden ? "Mostrar mapa" : "Esconder mapa", { sm: true, title: "Tecla M", onClick: () => { this.alternarMapa(); this.pintarVista(); } }), btn("Tirar foto", { sm: true, title: "Tecla F", onClick: () => { this.abrirVista(false); this.fotografar(true); } })] : null));
  }
  // ---------------------------------------------------------------- lugares, céu, mapa e foto
  pintarDica(l, tecla, sentado) { this.dica.hidden = !l && !sentado; if (sentado) clear(this.dica, h("kbd", "E"), h("b", "Levantar")); else if (l) clear(this.dica, tecla ? h("kbd", "E") : null, h("b", l.nome), h("span", l.dica)); }
  usar(l) {
    const [k, i] = l.id.split(":"); if (k === "poco") void this.abrir("historico", "tarefas"); if (k === "arvore") { const n = this.p.agentes.filter((e) => TRABALHA.includes(e.estado)).length; this.novidade(n ? `${n} ${n === 1 ? "agente está trabalhando" : "agentes estão trabalhando"} agora.` : "Ninguém está trabalhando agora."); }
    if (k === "runa") { const r = RUNAS[+i], l2 = new Set(guardado("runas", [])), nova = !l2.has(r.nome); l2.add(r.nome); guardar("runas", [...l2]); this.novidades.prepend(h("div.mu-runa", h("i", r.s), h("div", h("b", r.nome), h("p", r.t), h("small", nova ? `Runa descoberta: ${l2.size} de ${RUNAS.length}` : `${l2.size} de ${RUNAS.length} runas descobertas`)))); const e = this.novidades.firstChild; setTimeout(() => e.remove(), 11000); }
    if (k === "predio") { const p = l.predio.id, abre = { loja: ["voce", "loja"], galeria: ["historico", "placar"], reunioes: ["reunioes"], operacoes: ["skills"] }[p]; if (this.cena.modo !== "visao") { if (p === "residencial") this.cena.entrarNoQuarto(); else if (abre) void this.abrir(...abre); } }
  }
  alternarMapa() { this.mapa.el.hidden = !this.mapa.el.hidden; guardar("minimapa", !this.mapa.el.hidden); this.mapa.pintar(); }
  fotografar(liga) { this.cena.fotografando = liga; this.raiz.classList.toggle("em-foto", liga); this.barraFoto.hidden = !liga; this.cena.cv.focus(); }
  async salvarFoto() { const b = await this.cena.capturar(); if (!b) { toast("Não consegui gerar a imagem.", "err"); return; } const a = h("a", { href: URL.createObjectURL(b), download: `yggdrasil-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  pintarModo(k) { for (const b of this.modos.children) b.setAttribute("aria-pressed", String(b.dataset.k === k)); if (k === "visao") this.lugar("Ilha inteira"); else { this.cena.onde = null; this.cena.cv.focus({ preventScroll: true }); } this.alvos = null; this.quemOuve(); }
  tecla(e) { const i = { Digit1: "visao", Digit2: "terceira", Digit3: "primeira" }[e.code]; if (i) this.cena.setModo(i); if (e.code === "Enter" && e.target.tagName !== "BUTTON") { e.preventDefault(); this.escrever(); } if (e.code === "KeyM") this.alternarMapa(); if (e.code === "KeyF") this.fotografar(!this.cena.fotografando); if (e.code === "Escape") { if (this.cena.fotografando) this.fotografar(false); else this.fecharPainel(); } if (this.cena.decorando && this.cena.modo === "visao" && this.cena.movelSel && !this.cena.arrasto) { if (e.code === "KeyR") void this.girarMovel(); if (e.code === "Delete") void this.guardarMovel(); } if (e.code === "KeyV" && !e.repeat) { if (this.voz.info.ouvir) this.voz.apertar(true).catch(toastError); else this.usarMic(); } }
  /** Enter: escreve para quem está ouvindo; sem ninguém, leva à lista para escolher. */
  escrever() { if (this.ouvintes?.length) this.texto.focus(); else { this.coluna(true); this.filtro.focus(); } }
  /** Vai para a oficina; com um agente, já focando o terminal dele. */
  classico(a) { try { localStorage.setItem("yggdrasil.modo", JSON.stringify("oficina")); if (a) { localStorage.setItem("yggdrasil.active", JSON.stringify(a.espaco.id)); sessionStorage.setItem("yggdrasil.focar", a.id); } } catch { /* segue */ } window.dispatchEvent(new Event("yggdrasil-modo")); }

  // ---------------------------------------------------------------- pulso
  async pulsar() {
    clearTimeout(this.t1); if (this.fim) return;
    try {
      const p = await api.get(`/api/mundo/pulso?depois=${this.seq}`); if (this.fim) return; const nova = p.seq < this.seq; this.seq = p.seq; this.p = p; this.pEst = new Map(p.agentes.map((e) => [e.id, e])); this.semServidor = false;
      const ids = p.agentes.map((e) => e.id); let mudou = nova || ids.length !== this.por.size || ids.some((i) => !this.por.has(i));
      for (const e of p.eventos) { if (e.kind === "doc") mudou = true; else mudou = this.evento(e.data ?? e) || mudou; }
      for (const e of p.agentes) { const a = this.ag(e.id); if (a && a.saldo !== e.saldo) { a.saldo = e.saldo; mudou = true; } }
      if (mudou) await this.recarregar(); this.cena.pulso(p); this.outra?.pulso(p); this.lista();
    } catch (e) { if (!this.semServidor) { this.semServidor = true; toastError(e); } }
    this.t1 = setTimeout(() => this.pulsar(), document.hidden ? 5000 : 1200);
  }
  /** Devolve true quando o retrato precisa ser lido de novo. */
  evento(e) {
    const n = (id) => this.ag(id)?.nome || "Agente";
    if (e.tipo === "fala") { const f = e.fala; this.falas.push(f); if (this.falas.length > 400) this.falas.shift(); this.cena.falar(f.de, f.texto); this.outra?.falar(f.de, f.texto); if (f.tipo === "agente") { this.pensando.delete(f.de); this.voz.falar(f.de, f.texto); const eu = this.cena.eu; eu?.balao?.remove(); if (eu) eu.balao = null; if (this.aberto?.[1] !== f.de && !(this.cena.modo !== "visao" && this.ouvintes?.includes(f.de))) this.novidade(`${n(f.de)}: ${f.texto}`, () => this.abrir("agente", f.de)); } this.aoFalar?.(); return false; }
    if (e.tipo === "erro") { this.pensando.delete(e.agente); this.aoFalar?.(); this.novidade(`${n(e.agente)}: ${e.texto}`, () => this.abrir("agente", e.agente)); return false; }
    if (e.tipo === "tarefa") { for (const q of e.agentes) this.festejar(q.agente); this.novidade(`${e.agentes.map((q) => `${n(q.agente)} +${q.moedas}`).join(", ")} por: ${e.titulo}`, () => this.abrir("historico", "tarefas")); return true; }
    if (e.tipo === "conquista") { this.festejar(e.agente); this.novidade(`${n(e.agente)} conquistou "${e.nome}"`, () => this.abrir("agente", e.agente, "perfil")); return true; }
    if (e.tipo === "compra") { this.novidade(`${n(e.agente)} comprou ${e.nome}. ${e.motivo}`, () => this.abrir("agente", e.agente, "quarto")); return true; }
    if (e.tipo === "guardou") { this.novidade(`${n(e.agente)} preferiu guardar as moedas. ${e.motivo}`); return false; }
    if (e.tipo === "precisa") { this.novidade(`${n(e.agente)} precisa da sua autorização`, () => this.classico(this.ag(e.agente))); return false; }
    if (e.tipo === "reuniao") { this.aoReuniao?.().catch(() => {}); return true; }
    return e.tipo === "voce" || e.tipo === "personas" || e.tipo === "skills";
  }
  festejar(id) { this.cena.festejar(id); this.outra?.festejar(id); }
  novidade(t, f) { const b = h("button", { type: "button", onclick: () => { f?.(); b.remove(); } }, t.length > 150 ? `${t.slice(0, 147)}…` : t); this.novidades.prepend(b); while (this.novidades.children.length > 3) this.novidades.lastChild.remove(); setTimeout(() => b.remove(), 9000); }

  // ---------------------------------------------------------------- barra lateral
  lista(forcar) {
    if (!this.pEst) return; const q = this.filtro.value.trim().toLowerCase(), chave = JSON.stringify([q, this.sel, this.p.agentes.map((e) => [e.id, e.estado, e.texto, e.ligado])]); if (!forcar && chave === this.chLista) return; this.chLista = chave; this.conta.textContent = this.d.agentes.length;
    const ordem = { precisa: 0, reuniao: 2, conversando: 2, trabalhando: 1, concluiu: 3 }, est = (a) => this.est(a.id)?.estado, topo = this.agentesEl.scrollTop, ativo = document.activeElement?.dataset?.agente;
    const todos = this.d.agentes.filter((a) => !q || `${a.nome} ${a.papel} ${a.espaco.nome}`.toLowerCase().includes(q)).sort((a, b) => (ordem[est(a)] ?? 5) - (ordem[est(b)] ?? 5) || a.nome.localeCompare(b.nome)), dormem = todos.filter((a) => est(a) === "dormindo"), l = todos.filter((a) => est(a) !== "dormindo");
    const linha = (a) => { const e = this.est(a.id), pede = e?.estado === "precisa", tr = TRABALHA.includes(e?.estado); return h(`button.mu-ag${pede ? ".precisa" : ""}`, { type: "button", dataset: { agente: a.id }, "aria-pressed": String(this.sel === a.id), title: `${a.papel}, ${a.espaco.nome}${e?.ligado ? "" : ". Terminal desligado"}`, onclick: () => this.escolher(a.id, true) }, quadro("agente", a.id, quadro("projeto", a.espaco.id, trama(a.espaco.id))), h("span", h("b", a.nome), h("small", pede ? "Precisa de você" : tr ? `${e.texto}, ${a.espaco.nome}` : e?.texto || ""))); };
    clear(this.agentesEl, !this.d.agentes.length ? h("div.mu-vazia", h("p", "Nenhum agente ainda. Eles nascem na Oficina: crie um projeto, adicione um agente e ele aparece aqui."), btn("Ir para a Oficina", { kind: "primary", onClick: () => this.classico() })) : !todos.length ? h("p.mu-vazia", "Ninguém com esse nome.") : [l.map(linha), dormem.length ? h("button.mu-dobra", { type: "button", "aria-expanded": String(!!q || !!this.verDormindo), onclick: () => { this.verDormindo = !this.verDormindo; this.lista(true); } }, l.length ? `Mais ${dormem.length}, dormindo` : `${dormem.length} dormindo`) : null, q || this.verDormindo ? dormem.map(linha) : null]); this.agentesEl.scrollTop = topo; if (ativo) this.agentesEl.querySelector(`[data-agente="${CSS.escape(ativo)}"]`)?.focus({ preventScroll: true });
  }
  escolher(id, ir) { this.sel = id; this.cena.escolhido = id; this.outra?.marcar(id); if (ir) this.verAgente(id); void this.abrir("agente", id); this.lista(); this.alvos = null; this.quemOuve(); }

  // ---------------------------------------------------------------- painel
  async abrir(k, ...arg) {
    if (k === "loja") { k = "voce"; arg = ["loja", ...arg]; } if (k === "quarto") { k = "voce"; arg = ["quarto"]; } if (k === "placar" || k === "livro") { arg = [k === "placar" ? k : "tarefas"]; k = "historico"; }
    if (k === "voce" && arg[0] === "quarto" && this.cena.parada) await this.verComo("yggdrasil");
    this.aoFalar = this.aoReuniao = this.aoMovel = this.aoMim = null; this.cena.decorar(k === "voce" && arg[0] === "quarto"); const vez = (this.vez = (this.vez || 0) + 1); this.aberto = [k, ...arg]; this.sel = this.cena.escolhido = k === "agente" ? arg[0] : null; this.outra?.marcar(this.sel); this.lista();
    try { const r = await P[k](this, ...arg); if (vez !== this.vez) return; this.painel.hidden = false; if (this.compositor.parentNode === this.painel) this.painel.after(this.compositor); clear(this.painel, h("div.mu-painel-topo", h("h2", r.titulo), h("button", { type: "button", title: "Fechar", "aria-label": "Fechar painel", onclick: () => this.fecharPainel() }, ic("x"))), h("div.mu-painel-corpo", r.corpo)); const c = this.painel.lastChild; if (k === "agente") this.painel.append(this.compositor); if (k === "agente" && (arg[1] || "conversa") === "conversa") c.scrollTop = c.scrollHeight; this.raiz.classList.add("com-painel"); this.raiz.classList.toggle("com-largo", !!r.largo); this.caber(); } catch (e) { toastError(e); }
    for (const b of this.nav) b.setAttribute("aria-pressed", String(b.dataset.k === k)); this.alvos = null; this.quemOuve();
  }
  fecharPainel() { this.vez++; this.aoMovel = this.aoMim = null; this.cena.decorar(false); this.aberto = null; this.sel = this.cena.escolhido = null; this.outra?.marcar(null); if (this.compositor.parentNode === this.painel) this.painel.after(this.compositor); this.painel.hidden = true; this.aoFalar = this.aoReuniao = null; this.raiz.classList.remove("com-painel", "com-largo"); this.caber(); for (const b of this.nav) b.setAttribute("aria-pressed", "false"); this.lista(); this.alvos = null; this.quemOuve(); }
  conversa(id, antigas) { const v = new Map(antigas.map((f) => [f.id, f])); for (const f of this.falas) if (f.de === id || f.para.split(",").includes(id)) v.set(f.id, f); return [...v.values()].sort((a, b) => (a.em < b.em ? -1 : 1)); }

  // ---------------------------------------------------------------- você
  /** Guarda visual, roupa ou quarto. Uma mudança por vez; `d` pode ser função para partir sempre do estado mais novo. */
  salvarMim(d) { return this.mim(() => api.put("/api/mundo/voce", typeof d === "function" ? d(this.d.voce) : d)); }
  comprar(item) { return this.mim(() => api.post("/api/mundo/voce/comprar", { item })); }
  mim(f) { const p = (this.filaMim || Promise.resolve()).then(f).then((v) => { this.vezMim = (this.vezMim || 0) + 1; this.d.voce = v; this.cena.atualizarVoce(v); return v; }, (e) => { this.cena.chaveMeu = null; this.cena.atualizarVoce(this.d.voce); throw e; }); this.filaMim = p.catch(() => {}); return p; }
  async girarMovel() { const id = this.cena.movelSel; if (id) try { await this.salvarMim(() => ({ moveis: this.cena.girado(id) })); } catch (e) { toastError(e); } }
  async guardarMovel(id = this.cena.movelSel) { if (!id) return; try { await this.salvarMim((v) => ({ moveis: v.moveis.filter((m) => m.item !== id) })); this.aoMovel?.(null); } catch (e) { toastError(e); } }

  // ---------------------------------------------------------------- falar
  /** Andando: quem está perto ouve. Vista de cima: só quem foi escolhido. */
  quemOuve() {
    if (!this.cena || !this.voz) return; const l = this.cena.modo === "visao" ? (this.sel && this.ag(this.sel) ? [this.sel] : []) : this.cena.perto(), ch = l.join(); if (ch === this.alvos) return; this.alvos = ch; this.ouvintes = l; const nomes = l.map((i) => this.ag(i)?.nome).filter(Boolean);
    clear(this.para, [h("span", this.cena.modo === "visao" ? "Para" : "Ouvindo você:"), nomes.map((n, i) => h("button", { type: "button", onclick: () => this.abrir("agente", l[i]) }, n))]); this.texto.placeholder = `Escreva para ${nomes.length > 1 ? "o grupo" : nomes[0] || ""}`; this.compositor.hidden = !!this.aberto && this.aberto[0] !== "agente" || !nomes.length && !this.texto.value.trim() && this.aviso.hidden;
  }
  async enviar(texto, acordar = false) {
    const daCaixa = texto === undefined; const t = (texto ?? this.texto.value).trim(); if (!t) return; const para = [...(this.ouvintes || [])]; if (!para.length) { toast("Ninguém por perto para ouvir."); return; }
    try { const r = await api.post("/api/mundo/falar", { para, texto: t, acordar }); this.aviso.hidden = true; if (r.enviados.length && daCaixa) { this.texto.value = ""; this.texto.style.height = "auto"; } for (const i of r.enviados) this.pensando.add(i); this.pediEm = Date.now(); this.aoFalar?.();
      if (r.dormindo.length) { const n = r.dormindo.map((i) => this.ag(i).nome).join(", "); this.aviso.hidden = false; clear(this.aviso, h("span", `${n} está com o terminal desligado.`), btn("Ligar e falar", { sm: true, onClick: async () => { this.aviso.hidden = true; if (daCaixa) this.texto.value = ""; await this.falarPara(r.dormindo, t); } }), btn("Agora não", { sm: true, kind: "ghost", onClick: () => { this.aviso.hidden = true; } })); } } catch (e) { toastError(e); }
  }
  async falarPara(para, t) { const r = await api.post("/api/mundo/falar", { para, texto: t, acordar: true }); for (const i of r.enviados) this.pensando.add(i); this.aoFalar?.(); toast("Ligando o terminal. A resposta chega aqui."); }
  async acordar(id) { await api.post(`/api/mundo/agentes/${id}/acordar`); toast(`${this.ag(id).nome} está com o terminal ligado.`, "ok"); void this.abrir("agente", id); }

  // ---------------------------------------------------------------- voz
  async usarMic() { const v = this.voz; try { if (!v.info.disponivel) toast("A voz é opcional e ainda não foi instalada. O passo a passo está em docs/voz.md."); else if (!v.info.ligada) { toast("Ligando a voz. Na primeira vez ela baixa 1,6 GB."); await v.ligar(); } else if (!v.info.ouvir) toast(v.info.etapa || "Carregando a voz"); else await v.maosLivres(); } catch (e) { toastError(e.name === "NotAllowedError" ? new Error("O microfone foi bloqueado pelo Windows ou não existe.") : e); } }
  pintarVoz() { const v = this.voz, i = v.info, t = !i.disponivel ? "Voz indisponível" : !i.ligada ? "Ligar a voz" : !i.ouvir ? i.etapa || "Carregando a voz" : v.abrindo ? "Abrindo o microfone" : v.gravando ? "Ouvindo" : v.transcrevendo ? "Entendendo" : v.mic ? "Microfone aberto. Clique para fechar" : "Abrir microfone (ou segure V)"; this.mic.className = `mu-mic${v.mic ? " aberto" : ""}${v.gravando ? " gravando" : ""}${v.abrindo || v.transcrevendo || (i.ligada && !i.ouvir && i.etapa !== "Com problema") ? " ocupado" : ""}`; this.mic.title = t; this.mic.setAttribute("aria-label", t); if (!this.micOk) { this.micOk = true; const s = ic("x"); s.firstChild.setAttribute("d", "M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3zM6 11v1a6 6 0 0 0 12 0v-1M12 18v3"); clear(this.mic, s); } }
  posicaoSom(id) { const c = this.cena, g = c.ag.get(id); if (!g || c.modo === "visao") return { vol: 1, pan: 0 }; const dx = g.pos.x - c.eu.pos.x, dz = g.pos.z - c.eu.pos.z, d = Math.hypot(dx, dz) || 1, a = Math.atan2(dx, dz) - c.olhoGiro; return { vol: Math.max(0.08, 1 / (1 + Math.max(0, d - 2) * 0.35)), pan: Math.max(-0.8, Math.min(0.8, -Math.sin(a))) }; }
  fechar() { this.fim = true; clearTimeout(this.t1); clearInterval(this.t2); removeEventListener("keydown", this.atalho); for (const e of ["resize", "yggdrasil-aparencia"]) removeEventListener(e, this.aoCaber); if (this.foraVista) removeEventListener("pointerdown", this.foraVista, true); if (window.__mundo === this) delete window.__mundo; for (const x of [this.outra, this.voz, this.mapa, this.cena]) try { x?.fechar(); } catch (e) { console.error("Ao fechar o mundo", e); } }
}
