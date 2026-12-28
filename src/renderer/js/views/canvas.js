// Oficina do Yggdrasil: o canvas infinito de agentes, terminais e notas.
// À esquerda ficam os projetos; no alto, o projeto aberto e, se houver mais de uma, a frente. No canvas ficam
// terminais reais (PTY no servidor), notas em markdown, textos e os fios que ligam tudo.
import { api } from "../api.js";
import { h, clear, toast, toastError, openModal, confirmDialog, debounce } from "../ui.js";
import { aparencia, painelAparencia } from "../aparencia.js";
import { botaoBarra, naBarra } from "../casca.js";
import { tinta, trama } from "../trama.js";
import { camadaFundo, OFICINA } from "../fundo.js";
import { carregarImagens, escolherImagem, imagemDe, quadro, tirarImagem } from "../imagens.js";
import { ic } from "../canvas/icons.js";
import { TermView } from "../canvas/term.js";
import { NoteView, TextView, NOTE_COLORS, NOTE_NAMES } from "../canvas/note.js";
import { libraryDialog, routinesDialog, composeDialog, commandPalette, loadItems } from "../canvas/orchestra.js";
import { FilesView } from "../canvas/files.js";
import { PortalView } from "../canvas/portal.js";
import { PenCapture, DrawingView, PEN_COLORS } from "../canvas/draw.js";
import { dataDialog, usageDialog, accountMenu, exportWorkspace } from "../canvas/data.js";
import { floorsOf, newFloorDialog, statusDialog, landingDialog, deleteFloorDialog, seedText, STATE_LABEL } from "../canvas/floors.js";

const GRID = 20;
const ZMIN = 0.1, ZMAX = 4;
const CORES_GRUPO = ["#7A5C86", "#1F4E79", "#365E32", "#9E2B25", "#8A5E3C", "#4A5551"];
const TECLAS = [
  ["Projetos e busca", [["Ctrl+K", "Buscar tudo"], ["Ctrl+Shift+P", "Buscar tudo, mesmo com um terminal em uso"], ["R", "Achar um projeto"], ["Alt+M / Alt+O", "Ir para o Mundo ou para a Oficina"]]],
  ["Criar", [["T", "Agente ou terminal"], ["N", "Nota"], ["A", "Texto"], ["F", "Arquivos"], ["P", "Navegador"], ["D", "Desenho"]]],
  ["Editar", [["Enter", "Entrar no item selecionado"], ["F2", "Renomear"], ["Ctrl+D", "Duplicar"], ["Ctrl+A", "Selecionar tudo"], ["Setas", "Mover aos poucos (com Shift, mais)"], ["Delete", "Excluir"], ["Ctrl+Z / Ctrl+Y", "Desfazer e refazer"], ["Esc", "Voltar ao ponteiro"]]],
  ["Ver", [["Ctrl+roda", "Aproximar e afastar"], ["Ctrl+0", "100%"], ["Shift+1", "Ver tudo"], ["Shift+2", "Ver a seleção"], ["Espaço+arrastar", "Mover o canvas"], ["Ctrl+Shift+F", "Buscar dentro do terminal"]]],
];
const MIN = { terminal: [320, 180], note: [160, 100], text: [40, 24], files: [520, 300], portal: [360, 240], stack: [240, 180], drawing: [24, 24] };
const BAND_PAD = 24, BAND_HEAD = 40;
const uid = () => crypto.randomUUID();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const snap = (v, on = true) => (on ? Math.round(v / GRID) * GRID : v);
const LS = {
  get(k, d) { try { const v = localStorage.getItem(`yggdrasil.${k}`); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`yggdrasil.${k}`, JSON.stringify(v)); } catch { /* armazenamento indisponível */ } },
};
const isTyping = (el) => !!el && (el.closest?.(".xterm") || el.closest?.(".cm-editor") || el.closest?.(".yg-portal") || el.isContentEditable ||
  ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
const shortPath = (p) => { if (!p) return "—"; const parts = p.split(/[\\/]/).filter(Boolean); return parts.length > 2 ? `…\\${parts.slice(-2).join("\\")}` : p; };

export async function render(main) {
  const app = new Yggdrasil(main);
  await app.init();
  app.focarPedido();
  return () => app.destroy();
}

class Yggdrasil {
  constructor(main) {
    this.main = main;
    this.state = { workspaces: [], terminals: {}, presets: [] };
    this.doc = null;
    this.rev = 0;
    this.recs = new Map();        // id do nó -> { node, el, body, view, ... }
    this.sel = new Set();
    this.selConn = null;
    this.tool = "select";
    this.undoStack = [];
    this.redoStack = [];
    this.saving = null;
    this.dirty = false;
    this.spaceDown = false;
    this.disposers = [];
    document.body.classList.add("yg-on");
    this.build();
  }

  // ===================================================================
  // Estrutura
  // ===================================================================
  build() {
    // -- projetos, à esquerda --
    this.filter = h("input.yg-input.yg-filter", { type: "search", placeholder: "Buscar projeto", "aria-label": "Buscar projeto", hidden: true });
    this.filter.addEventListener("input", () => this.pintarProjetos());
    this.filter.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { this.limparBusca(); this.viewport.focus(); }
      if (e.key === "Enter") this.wsList.querySelector(".yg-projeto")?.click();
      if (e.key === "ArrowDown") { e.preventDefault(); this.wsList.querySelector(".yg-projeto")?.focus(); }
    });
    this.wsList = h("div.yg-projetos", { role: "tablist", "aria-orientation": "vertical", "aria-label": "Projetos" });
    this.wsList.addEventListener("keydown", (e) => {
      if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key) || e.target.tagName === "INPUT") return;
      const bs = [...this.wsList.children], i = bs.indexOf(document.activeElement);
      e.preventDefault(); e.stopPropagation();
      if (e.key === "ArrowUp" && !i && !this.filter.hidden) { this.filter.focus(); return; }
      bs[e.key === "Home" ? 0 : e.key === "End" ? bs.length - 1 : clamp(i + (e.key === "ArrowDown" ? 1 : -1), 0, bs.length - 1)]?.focus();
    });
    this.btRecolher = h("button.yg-hbtn.yg-recolher", { type: "button", onclick: () => this.recolher(!this.root.classList.contains("yg-fechada")) }, ic("chevron"));
    const coluna = h("aside.yg-coluna", { "aria-label": "Projetos" }, h("div.yg-coluna-topo", h("h2", "Projetos"), this.btRecolher), this.filter, this.wsList,
      h("button.yg-novo", { type: "button", title: "Novo projeto", onclick: () => this.newWorkspaceDialog() }, ic("plus"), h("span", "Novo projeto")));

    // -- barra do aplicativo --
    this.lugar = h("span.yg-lugar");
    this.saveState = h("span.yg-save-state", { "aria-live": "polite" });
    const menuDe = (fn) => (e) => { const r = e.currentTarget.getBoundingClientRect(); fn(r.left, r.bottom + 2, e.currentTarget); };
    this.btUso = botaoBarra({ nome: "Uso", id: "uso", onClick: menuDe((x, y) => this.usagePopover(x, y)) });
    naBarra({ onde: [this.lugar, this.saveState], itens: [
      botaoBarra({ nome: "Buscar", dica: "Buscar tudo (Ctrl+Shift+P)", id: "buscar", onClick: () => commandPalette(this) }),
      botaoBarra({ nome: "Rotinas", dica: "Rotinas deste projeto", id: "rotinas", onClick: () => (this.doc ? routinesDialog(this) : toast("Abra um projeto primeiro.", "err")) }),
      botaoBarra({ nome: "Biblioteca", dica: "Papéis, prompts e equipes salvas", id: "biblioteca", onClick: () => libraryDialog(this) }),
      this.btUso,
      botaoBarra({ nome: "Ajustes", id: "ajustes", onClick: menuDe((x, y) => this.menu([
        { label: "Aparência", onClick: painelAparencia },
        { label: "Dados e backups", onClick: () => dataDialog(this) },
        { label: "Importar projetos", onClick: () => this.importDialog() },
        { label: "Teclas", onClick: () => this.teclasDialog() }], x, y)) })] });

    // -- canvas --
    this.world = h("div.yg-world");
    this.ropes = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.ropes.classList.add("yg-ropes");
    this.world.append(this.ropes);
    this.marquee = h("div.yg-marquee", { hidden: true });
    this.viewport = h("div.yg-viewport", { tabindex: "-1", "aria-label": "Canvas" }, this.world, this.marquee);
    this.emptyHint = h("div.yg-empty", { hidden: true });

    const ferramenta = (nome, title, onclick, menu) => h("button", { type: "button", title, "aria-haspopup": menu ? "menu" : null, "aria-pressed": "false", onclick }, nome);
    this.toolBtns = {
      terminal: ferramenta("Agente", "Novo agente ou terminal (T)", () => this.terminalMenu(), true),
      note: ferramenta("Nota", "Nova nota: clique no lugar dela (N)", () => this.setTool(this.tool === "note" ? "select" : "note")),
      mais: ferramenta("Mais", "Texto, arquivos, navegador, desenho e equipes salvas", () => this.maisMenu(), true),
    };
    this.toolBtns.terminal.removeAttribute("aria-pressed");
    this.toolbar = h("div.yg-caixa.yg-ferramentas", { role: "toolbar", "aria-label": "Ferramentas" }, Object.values(this.toolBtns));
    this.selbar = h("div.yg-caixa.yg-selbar", { role: "toolbar", "aria-label": "Ações da seleção", hidden: true });
    this.zoomLabel = h("button", { type: "button", title: "Zoom, ver tudo e mapa", "aria-haspopup": "menu", onclick: () => this.zoomMenu() }, "100%");
    this.minimap = h("canvas.yg-minimap", { width: 240, height: 150, hidden: !LS.get("minimap", false), "aria-label": "Mapa do canvas" });
    const foto = camadaFundo(OFICINA); this.disposers.push(foto.soltar);
    this.stage = h("section.yg-stage", foto.el, this.viewport, this.emptyHint, h("div.yg-rodape", this.toolbar, this.selbar, h("div.yg-vista", this.minimap, h("div.yg-caixa.yg-zoom", this.zoomLabel))));
    this.root = h("div.yg", coluna, this.stage);
    clear(this.main, this.root);
    this.recolher(LS.get("coluna", innerWidth < 900), false);
    this.setTool("select");
    this.bindCanvas();
    this.bindKeys();
    this.bindMinimap();
    const ouvir = (nome, fn) => { window.addEventListener(nome, fn); this.disposers.push(() => window.removeEventListener(nome, fn)); };
    ouvir("yggdrasil-aparencia", () => { if (this.cam) { this.applyCamera(); this.drawMinimap(); } });
    ouvir("yggdrasil-imagens", () => { for (const rec of this.recs.values()) if (rec.node.type === "terminal") { rec.sig = null; this.paintTermHeader(rec); } });
    carregarImagens().catch(() => {}); // sem imagens, ficam as tramas
  }

  /** Recolhida, a coluna mostra só os quadradinhos dos projetos. */
  recolher(sim, guardar = true) {
    this.root.classList.toggle("yg-fechada", sim);
    const t = sim ? "Mostrar os nomes dos projetos" : "Recolher a lista de projetos";
    this.btRecolher.title = t; this.btRecolher.setAttribute("aria-label", t); this.btRecolher.setAttribute("aria-expanded", String(!sim));
    if (guardar) LS.set("coluna", sim);
  }



  setTool(tool) {
    const prev = this.tool;
    this.tool = tool;
    if (prev === "draw" && tool !== "draw") this.pen?.commit();
    if (tool === "draw" && !this.pen) this.pen = new PenCapture(this);
    this.toolBtns.note.setAttribute("aria-pressed", String(tool === "note"));
    this.toolBtns.mais.setAttribute("aria-pressed", String(tool === "text" || tool === "draw"));
    this.viewport.dataset.tool = tool;
    if (prev !== tool) this.renderSelbar();
  }

  toggleMinimap() {
    this.minimap.hidden = !this.minimap.hidden;
    LS.set("minimap", !this.minimap.hidden);
    this.drawMinimap();
  }

  zoomMenu() {
    this.menu([
      { label: "Aproximar", hint: "Ctrl+=", onClick: () => this.zoomBy(1.2) },
      { label: "Afastar", hint: "Ctrl+-", onClick: () => this.zoomBy(1 / 1.2) },
      { label: "Voltar a 100%", hint: "Ctrl+0", onClick: () => this.zoomTo(1) }, "-",
      { label: "Ver tudo", hint: "Shift+1", onClick: () => this.fitAll() },
      { label: "Ver a seleção", hint: "Shift+2", disabled: !this.sel.size, onClick: () => this.fitSelection() }, "-",
      { label: this.minimap.hidden ? "Mostrar mapa" : "Esconder mapa", onClick: () => this.toggleMinimap() },
    ], 0, 0, this.zoomLabel);
  }

  maisMenu() {
    this.menu([
      { label: "Texto", hint: "A", onClick: () => this.setTool("text") },
      { label: "Arquivos", hint: "F", onClick: () => this.addFiles() },
      { label: "Navegador", hint: "P", onClick: () => this.addPortal() },
      { label: "Desenho", hint: "D", onClick: () => this.setTool("draw") },
      { label: "Equipe salva…", onClick: () => this.partituraMenu() },
    ], 0, 0, this.toolBtns.mais);
  }

  teclasDialog() {
    openModal({ title: "Teclas", wide: true, body: h("div.yg-teclas", TECLAS.map(([nome, linhas]) => h("section", h("h3", nome), h("dl", linhas.map(([k, t]) => [h("dt", k), h("dd", t)]))))), actions: [{ label: "Fechar", kind: "primary" }] });
  }

  // ===================================================================
  // Dados
  // ===================================================================
  async init() {
    await this.refreshState();
    const want = LS.get("active", null);
    const first = this.state.workspaces.find((w) => w.id === want) || this.state.workspaces[0];
    await this.refreshRoles();
    if (first) await this.openWorkspace(first.id);
    else this.showNoWorkspace();
    this.seq = 0;
    try { this.seq = (await api.get("/api/ygg/poll?after=999999999")).seq; } catch { /* servidor fora */ }
    this.agendarConsulta();
    const voltou = () => { if (!document.hidden) this.pollTerminals().finally(() => this.agendarConsulta()); };
    document.addEventListener("visibilitychange", voltou);
    this.disposers.push(() => document.removeEventListener("visibilitychange", voltou));
    this.refreshPlan();
    this.planTimer = setInterval(() => this.refreshPlan(), 5 * 60 * 1000);
  }

  /** Pergunta o estado dos terminais a cada 1,2 s; com a janela oculta, a cada 5 s. */
  agendarConsulta() {
    clearTimeout(this.pollTimer);
    if (this.fechado) return;
    this.pollTimer = setTimeout(() => this.pollTerminals().finally(() => this.agendarConsulta()), document.hidden ? 5000 : 1200);
  }

  async refreshState() {
    try {
      this.state = await api.get("/api/ygg/state");
    } catch (err) { toastError(err); }
    this.pintarProjetos();
  }

  async pollTerminals() {
    if (this.polling) return;
    this.polling = true;
    let r;
    try { r = await api.get(`/api/ygg/poll?after=${this.seq || 0}`); } catch { this.polling = false; return; } finally { this.polling = false; }
    if (r.seq < (this.seq || 0)) this.seq = 0;
    this.seq = r.seq;
    this.state.terminals = r.terminals;
    for (const ev of r.events) this.onEvent(ev);
    if (document.hidden) return;
    this.pintarProjetos();
    for (const rec of this.recs.values()) if (rec.node.type === "terminal") this.paintTermHeader(rec);
  }

  onEvent(ev) {
    if (ev.kind === "doc") {
      if (ev.workspace === "*") { this.refreshState(); if (this.doc) { this.rev = -1; this.reloadDoc(); } return; }
      if (ev.workspace === this.doc?.id && ev.rev > this.rev) this.reloadDoc();
      else if (ev.workspace !== this.doc?.id) this.refreshState();
    } else if (ev.kind === "toast") {
      if (ev.workspace && ev.workspace !== this.doc?.id && !ev.reminder && !ev.notify) return;
      toast(ev.text);
      if ((ev.notify || ev.reminder) && document.hidden && "Notification" in window && Notification.permission === "granted") {
        try { new Notification("Yggdrasil", { body: ev.text }); } catch { /* sem notificação do sistema */ }
      }
    } else if (ev.kind === "routines") {
      this.onRoutinesChanged?.();
    } else if (ev.kind === "ask" && ev.workspace === this.doc?.id) {
      this.pulseRope(ev.source, ev.target);
    }
  }

  pulseRope(a, b) {
    const byTitle = (t) => this.doc.nodes.find((n) => n.type === "terminal" && n.title === t);
    const na = byTitle(a), nb = byTitle(b);
    if (!na || !nb) return;
    const c = this.doc.connections.find((x) => (x.a === na.id && x.b === nb.id) || (x.a === nb.id && x.b === na.id));
    if (!c) return;
    // O fio pode ser redesenhado no meio da conversa: guardamos até quando ele fica marcado.
    (this.pulsos ||= new Map()).set(c.id, performance.now() + 2600);
    this.marcarFios();
    setTimeout(() => this.marcarFios(), 2650);
  }

  marcarFios() {
    const agora = performance.now();
    for (const [id, ate] of this.pulsos) if (ate <= agora) this.pulsos.delete(id);
    for (const g of this.ropes.querySelectorAll(".yg-rope")) g.classList.toggle("pulse", this.pulsos.has(g.dataset.id));
  }

  /** O servidor (CLI dos agentes, partituras) mudou o workspace aberto: recarrega mantendo câmera e seleção. */
  async reloadDoc() {
    if (!this.doc || this.reloading) return;
    this.reloading = true;
    try {
      if (this.dirty) { this.scheduleSave.cancel?.(); await this.saveNow(); }
      const data = await api.get(`/api/ygg/workspaces/${this.doc.id}`);
      if (data.rev <= this.rev && !this.dirty) return;
      this.doc = { ...data.doc, camera: this.doc.camera };
      this.rev = data.rev;
      if (!floorsOf(this.doc).some((f) => f.id === this.floor)) this._floor = "ground";
      this.syncNodes();
      this.pintarLugar();
      this.updateSummary(this.doc);
    } catch (err) { toastError(err); } finally { this.reloading = false; }
  }

  /** O mundo 3D pediu para abrir o terminal de um agente: troca de frente, centraliza e seleciona. */
  focarPedido() {
    const id = sessionStorage.getItem("yggdrasil.focar"); sessionStorage.removeItem("yggdrasil.focar");
    const n = id && this.doc?.nodes.find((x) => x.id === id);
    if (!n) return;
    this.setFloor(n.floor || "ground");
    const z = Math.min(1, (this.viewport.clientWidth - 80) / (n.w || 600));
    this.cam = { zoom: z, x: this.viewport.clientWidth / 2 - (n.x + (n.w || 600) / 2) * z, y: this.viewport.clientHeight / 2 - (n.y + (n.h || 400) / 2) * z };
    this.applyCamera();
    this.select([n.id]);
  }

  get floor() { return this._floor || "ground"; }

  floorObj(id = this.floor) { return this.doc ? floorsOf(this.doc).find((f) => f.id === id) || floorsOf(this.doc)[0] : null; }

  floorPath() { return this.floorObj()?.path || this.doc?.workingDirectory || ""; }

  /** Nós da frente visível. */
  vis() {
    if (!this.doc) return [];
    const stacked = new Set(this.doc.nodes.filter((n) => n.type === "stack").flatMap((n) => n.members || []));
    return this.doc.nodes.filter((n) => (n.floor || "ground") === this.floor && !stacked.has(n.id));
  }

  setFloor(id) {
    if (!this.doc) return;
    if (!floorsOf(this.doc).some((f) => f.id === id)) id = "ground";
    if (id === this._floor) return;
    this._floor = id;
    LS.set(`floor.${this.doc.id}`, id);
    this.sel.clear();
    this.selConn = null;
    const cams = LS.get(`cam.${this.doc.id}`, {});
    if (cams[id]) { this.cam = { ...cams[id] }; this.applyCamera(); }
    this.syncNodes();
    this.pintarLugar();
    this.pintarProjetos();
    if (!cams[id] && this.vis().length) this.fitAll();
  }

  preset(kind) { return this.state.presets.find((p) => p.id === kind) || { id: kind, name: kind, icon: "terminal" }; }

  async openWorkspace(id) {
    if (this.doc?.id === id) return;
    await this.flushSave();
    let data;
    try { data = await api.get(`/api/ygg/workspaces/${id}`); } catch (err) { toastError(err); return; }
    this.clearCanvas();
    this.doc = data.doc;
    this.rev = data.rev;
    this.undoStack = []; this.redoStack = [];
    LS.set("active", id);
    this._floor = LS.get(`floor.${id}`, "ground");
    if (!floorsOf(this.doc).some((f) => f.id === this._floor)) this._floor = "ground";
    const cam = this.doc.camera || { x: 0, y: 0, zoom: 1 };
    this.cam = { x: cam.x, y: cam.y, zoom: cam.zoom || 1 };
    this.lastZoom = null;
    this.syncNodes();
    this.applyCamera();
    this.pintarProjetos();
    this.pintarLugar();
    const fcam = LS.get(`cam.${id}`, {})[this.floor];
    if (fcam && this.floor !== "ground") { this.cam = { ...fcam }; this.applyCamera(); }
    if (!this.vis().length) this.cam = { x: this.viewport.clientWidth / 2, y: this.viewport.clientHeight / 2, zoom: 1 }, this.applyCamera();
    else if (!fcam) this.fitAll(); // primeira visita a este projeto: enquadra tudo
  }

  /** Na barra: o projeto aberto e, havendo mais de uma, a frente. Só refaz o que mudou de verdade. */
  pintarLugar() {
    const w = this.doc, fs = w ? floorsOf(w) : [], cur = w && this.floorObj();
    const sig = w && JSON.stringify([w.id, w.name, this.floorPath(), cur, fs.length]);
    if (sig === this.sigLugar) return;
    this.sigLugar = sig;
    if (!w) { clear(this.lugar); return; }
    const estado = cur.status?.state ? `${STATE_LABEL[cur.status.state]}${cur.status.progress ? ` ${cur.status.progress}` : ""}` : seedText(cur);
    clear(this.lugar,
      h("button", { type: "button", title: this.floorPath() || w.name, "aria-haspopup": "menu", onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); this.workspaceMenu(this.state.workspaces.find((x) => x.id === w.id) || w, r.left, r.bottom + 2); } }, h("span", w.name)),
      fs.length > 1 ? [h("span.yg-barra-de", { "aria-hidden": "true" }, "/"),
        h("button", { type: "button", title: [cur.branch && `Branch ${cur.branch}`, cur.status?.text].filter(Boolean).join("\n") || "Trocar de frente", "aria-label": `Frente ${cur.name}`, "aria-haspopup": "menu", onclick: (e) => this.floorMenu(e.currentTarget) },
          h("span", cur.name), estado ? h("small", estado) : null)] : null);
  }

  floorMenu(anchor, cur = this.floorObj()) {
    const r = anchor.getBoundingClientRect();
    const items = [...floorsOf(this.doc).map((f) => ({
      label: f.name, atual: f.id === this.floor,
      hint: [f.branch, f.status?.state ? STATE_LABEL[f.status.state].toLowerCase() : "", seedText(f)].filter(Boolean).join(", "),
      onClick: () => this.setFloor(f.id) })),
    "-", { label: "Nova frente…", onClick: () => newFloorDialog(this) },
    { label: `Situação de "${cur.name}"…`, onClick: () => statusDialog(this, cur) }];
    if (cur.id !== "ground") {
      if (cur.kind !== "plain" && cur.kind !== "dir" || cur.branch) items.push({ label: "Trazer de volta à principal…", onClick: () => landingDialog(this, cur) });
      items.push({ label: "Abrir a pasta da frente", onClick: () => api.post("/api/ygg/open", { ws: this.doc.id, path: cur.path, ide: "explorer" }).catch(toastError) },
        "-", { label: "Excluir frente…", danger: true, onClick: () => deleteFloorDialog(this, cur) });
    }
    this.menu(items, r.left, r.bottom + 2);
  }

  clearCanvas() {
    for (const rec of this.recs.values()) rec.view?.dispose();
    this.recs.clear();
    this.sel.clear();
    this.selConn = null;
    for (const el of [...this.world.querySelectorAll(".yg-node, .yg-band")]) el.remove();
    this.ropes.replaceChildren();
    this.renderSelbar();
  }

  showNoWorkspace() {
    this.doc = null;
    this.clearCanvas();
    this.pintarLugar();
    this.emptyHint.hidden = false;
    clear(this.emptyHint, h("div.yg-empty-card",
      h("h2", "Crie o primeiro projeto"),
      h("p", "Um projeto liga uma pasta do computador aos agentes, terminais e notas que cuidam dela."),
      h("div.yg-empty-actions",
        h("button.yg-btn.primary", { type: "button", onclick: () => this.newWorkspaceDialog() }, "Novo projeto"),
        h("button.yg-btn", { type: "button", onclick: () => this.importDialog() }, "Importar projetos"))));
  }

  paintEmptyHint() {
    if (!this.doc) return;
    const empty = !this.vis().length;
    this.emptyHint.hidden = !empty;
    if (!empty) return;
    const quick = this.state.presets.filter((p) => p.available).slice(0, 4);
    clear(this.emptyHint, h("div.yg-empty-card",
      h("h2", "Quem começa?"),
      h("p", "Abra um agente ou um terminal na pasta do projeto, ou escreva uma nota."),
      h("div.yg-empty-actions",
        quick.map((p, i) => h(`button.yg-btn${i ? "" : ".primary"}`, { type: "button", onclick: () => this.addTerminal(p) }, p.name)),
        h("button.yg-btn", { type: "button", onclick: () => this.addNote() }, "Nota"))));
  }

  // -- persistência ----------------------------------------------------
  scheduleSave = debounce(() => this.saveNow(), 400);

  markDirty() {
    if (!this.doc) return;
    this.dirty = true;
    this.demora ||= setTimeout(() => { this.saveState.textContent = "Salvando…"; }, 2500);
    this.scheduleSave();
  }

  /** Salvar é automático: só aparece algo na barra quando demora ou falha. */
  avisoSalvar(texto) { clearTimeout(this.demora); this.demora = null; this.saveState.textContent = texto; }

  async saveNow() {
    if (!this.doc || !this.dirty) return;
    if (this.saving) { await this.saving; if (!this.dirty) return; }
    this.dirty = false;
    const doc = this.doc;
    let conflito = null;
    this.saving = (async () => {
      try {
        const r = await api.put(`/api/ygg/workspaces/${doc.id}`, { doc, rev: this.rev });
        if (this.doc?.id === doc.id) this.rev = r.rev;
        this.avisoSalvar("");
        this.updateSummary(doc);
      } catch (err) {
        this.avisoSalvar("Não foi possível salvar");
        if (err.status === 409) { toast(err.message, "err"); conflito = doc.id; }
        else { this.dirty = true; toastError(err); }
      }
    })();
    await this.saving;
    this.saving = null;
    // Conflito (um agente mudou o workspace ao mesmo tempo): recarrega só DEPOIS de liberar `saving`.
    // Antes recarregava dentro da própria promessa de salvamento; o openWorkspace -> flushSave esperava
    // essa mesma promessa e travava tudo (canvas sem doc, sem arrastar e sem trocar de workspace).
    if (conflito && (!this.doc || this.doc.id === conflito)) {
      this.doc = null;
      await this.openWorkspace(conflito);
    }
  }

  async flushSave() {
    this.scheduleSave.cancel?.();
    if (this.saving) await this.saving;
    if (this.dirty) await this.saveNow();
  }

  updateSummary(doc) {
    const w = this.state.workspaces.find((x) => x.id === doc.id);
    if (!w) return;
    Object.assign(w, { name: doc.name, color: doc.color, icon: doc.icon, isPinned: !!doc.isPinned, workingDirectory: doc.workingDirectory,
      floors: (doc.floors || []).map((f) => ({ id: f.id, name: f.name, kind: f.kind, branch: f.branch, status: f.status, seed: f.seed, path: f.path })),
      groundStatus: doc.groundStatus,
      terminals: doc.nodes.filter((n) => n.type === "terminal").map((n) => n.id), notes: doc.nodes.filter((n) => n.type === "note").length });
    this.pintarProjetos();
  }

  // -- desfazer/refazer --------------------------------------------------
  snapshot() { return JSON.stringify({ nodes: this.doc.nodes, connections: this.doc.connections }); }
  pushUndo(snap) {
    this.undoStack.push(snap);
    if (this.undoStack.length > 120) this.undoStack.shift();
    this.redoStack = [];
  }
  mutate(fn) {
    if (!this.doc) return;
    const before = this.snapshot();
    fn();
    this.pushUndo(before);
    this.syncNodes();
    this.markDirty();
  }
  restore(snap) {
    const s = JSON.parse(snap);
    this.doc.nodes = s.nodes;
    this.doc.connections = s.connections;
    for (const id of [...this.sel]) if (!s.nodes.some((n) => n.id === id)) this.sel.delete(id);
    this.syncNodes();
    this.markDirty();
  }
  undo() { if (this.doc && this.undoStack.length) { this.redoStack.push(this.snapshot()); this.restore(this.undoStack.pop()); } }
  redo() { if (this.doc && this.redoStack.length) { this.undoStack.push(this.snapshot()); this.restore(this.redoStack.pop()); } }

  // ===================================================================
  // Projetos
  // ===================================================================
  /** Resume o que um terminal está fazendo: off, on, busy, done (terminou) ou call (precisa de você). */
  sinal(i) {
    if (!i) return "off";
    if (i.attention) return i.hooks && !i.turn_busy ? "done" : "call";
    if (i.status !== "running") return "off";
    return i.busy ? "busy" : "on";
  }

  ordenados() { return [...this.state.workspaces].sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0)); }

  resumo(luzes) {
    const q = (k) => luzes.filter((l) => l === k).length, n = luzes.length;
    if (q("busy")) return `${q("busy")} trabalhando`;
    if (q("call")) return q("call") > 1 ? "Precisam de você" : "Precisa de você";
    if (q("done")) return `${q("done")} ${q("done") > 1 ? "terminaram" : "terminou"}`;
    if (q("on")) return `${q("on")} de ${n} ${n > 1 ? "ligados" : "ligado"}`;
    return n ? `${n} ${n > 1 ? "agentes" : "agente"}` : "Sem agentes";
  }

  /** Coluna de projetos. Roda a cada consulta, mas só mexe na tela quando algo mudou. */
  pintarProjetos() {
    if (this.renomeando) return;
    const st = this.state.terminals || {}, ids = this.state.workspaces.map((w) => w.id);
    if (ids.length > 8) this.filter.hidden = false;
    const q = this.filter.value.trim().toLowerCase();
    const dados = this.ordenados().filter((w) => !q || w.name.toLowerCase().includes(q) || (w.floors || []).some((f) => f.name.toLowerCase().includes(q)))
      .map((w) => { const luzes = w.terminals.map((t) => this.sinal(st[t])); return { w, texto: this.resumo(luzes), chamam: luzes.filter((l) => l === "call").length }; });
    const sig = JSON.stringify([this.doc?.id, ids, dados.map(({ w, texto, chamam }) => [w.id, w.name, w.isPinned, w.workingDirectory, texto, chamam])]);
    if (sig === this.sigProjetos) return;
    this.sigProjetos = sig;
    const lista = this.wsList, rolagem = lista.scrollTop, foco = lista.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const entra = dados.some(({ w }) => w.id === this.doc?.id) ? this.doc.id : dados[0]?.w.id; // por onde o Tab entra na lista
    clear(lista, dados.length ? dados.map(({ w, texto, chamam }) => {
      const on = this.doc?.id === w.id, pede = chamam ? `, ${chamam} ${chamam > 1 ? "precisam" : "precisa"} de você` : "";
      const el = h("div.yg-projeto", { role: "tab", tabindex: w.id === entra ? "0" : "-1", draggable: "true", "aria-selected": String(on), title: [w.name, w.workingDirectory].filter(Boolean).join("\n"), dataset: { id: w.id }, "aria-label": `${w.name}, ${texto}${pede}` },
        quadro("projeto", w.id, trama(w.id)),
        h("span.yg-projeto-txt", h("span.yg-ws-name", w.name), h("span.yg-projeto-sub", texto)),
        w.isPinned ? ic("pin") : null, chamam ? h("span.yg-precisa", String(chamam)) : null);
      el.addEventListener("click", () => this.abrirProjeto(w.id));
      el.addEventListener("keydown", (e) => {
        if (e.target !== el) return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); this.abrirProjeto(w.id); }
        if (e.key === "F2") { e.preventDefault(); e.stopPropagation(); this.renameWorkspaceInline(w); }
        if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); const r = el.getBoundingClientRect(); this.workspaceMenu(w, r.left + 20, r.bottom); }
      });
      el.addEventListener("dblclick", () => this.renameWorkspaceInline(w));
      el.addEventListener("contextmenu", (e) => { e.preventDefault(); this.workspaceMenu(w, e.clientX, e.clientY); });
      const soltar = (e) => e.dataTransfer.types.includes("text/yggdrasil-ws");
      el.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/yggdrasil-ws", w.id); e.dataTransfer.effectAllowed = "move"; this.levando = w.id; });
      el.addEventListener("dragover", (e) => { if (!soltar(e) || this.levando === w.id) return; e.preventDefault(); el.classList.add(ids.indexOf(this.levando) < ids.indexOf(w.id) ? "solta-depois" : "solta-antes"); });
      el.addEventListener("dragleave", () => el.classList.remove("solta-antes", "solta-depois"));
      el.addEventListener("drop", (e) => { e.preventDefault(); el.classList.remove("solta-antes", "solta-depois"); this.reorder(e.dataTransfer.getData("text/yggdrasil-ws"), w.id); });
      return el;
    }) : q ? h("p.yg-vazio", "Nenhum projeto com esse nome.") : null);
    lista.scrollTop = rolagem;
    if (this.projetoVisto !== this.doc?.id) { this.projetoVisto = this.doc?.id; lista.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }
    if (foco) lista.querySelector(`[data-id="${foco}"]`)?.focus();
  }

  async abrirProjeto(id) { this.limparBusca(); await this.openWorkspace(id); }

  limparBusca() {
    if (this.state.workspaces.length <= 8) this.filter.hidden = true;
    if (this.filter.value) { this.filter.value = ""; this.pintarProjetos(); }
  }

  buscarProjeto() { this.recolher(false); this.filter.hidden = false; this.filter.focus(); this.filter.select(); }

  async reorder(fromId, toId) {
    if (!fromId || fromId === toId) return;
    const ids = this.state.workspaces.map((w) => w.id);
    // Solta no lugar do alvo: arrastando para baixo, entra depois dele; para cima, antes.
    const de = ids.indexOf(fromId), para = ids.indexOf(toId);
    if (de < 0 || para < 0) return;
    ids.splice(de, 1);
    ids.splice(para, 0, fromId);
    this.state.workspaces.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    this.pintarProjetos();
    try { await api.put("/api/ygg/order", { ids }); } catch (err) { toastError(err); }
  }

  /** Altera um workspace (ativo ou não) e salva. */
  async patchWorkspace(id, fn) {
    if (this.doc?.id === id) { fn(this.doc); this.markDirty(); this.updateSummary(this.doc); this.pintarLugar(); return; }
    try {
      const d = await api.get(`/api/ygg/workspaces/${id}`);
      fn(d.doc);
      await api.put(`/api/ygg/workspaces/${id}`, { doc: d.doc, rev: d.rev });
      this.updateSummary(d.doc);
    } catch (err) { toastError(err); }
  }

  renameWorkspaceInline(w) {
    if (this.renomeando) return;
    this.recolher(false); this.limparBusca();
    const row = this.wsList.querySelector(`[data-id="${w.id}"]`);
    if (!row) return;
    this.renomeando = true; row.draggable = false;
    const input = h("input.yg-inline-input", { value: w.name, "aria-label": "Nome do projeto" });
    row.querySelector(".yg-ws-name").replaceWith(input);
    input.focus(); input.select();
    const done = (ok) => {
      if (!this.renomeando) return;
      this.renomeando = false; this.sigProjetos = null;
      const v = input.value.trim();
      if (ok && v && v !== w.name) this.patchWorkspace(w.id, (d) => { d.name = v.slice(0, 80); });
      else this.pintarProjetos();
    };
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") done(true); if (e.key === "Escape") done(false); });
    input.addEventListener("blur", () => done(true));
    for (const t of ["click", "dblclick"]) input.addEventListener(t, (e) => e.stopPropagation());
  }

  workspaceMenu(w, x, y) {
    const lista = this.ordenados(), i = lista.findIndex((v) => v.id === w.id);
    const vizinho = (d) => { const v = lista[i + d]; return v && !!v.isPinned === !!w.isPinned ? v : null; };
    const aberto = this.doc?.id === w.id;
    this.menu([
      aberto ? null : { label: "Abrir", onClick: () => this.abrirProjeto(w.id) },
      { label: "Renomear", hint: "F2", onClick: () => this.renameWorkspaceInline(w) },
      ...this.itensDeImagem("projeto", w.id),
      { label: "Pasta do projeto…", hint: w.workingDirectory ? shortPath(w.workingDirectory) : "", onClick: () => this.folderDialog(w.workingDirectory, (p) => this.patchWorkspace(w.id, (d) => { d.workingDirectory = p; })) },
      aberto ? { label: "Nova frente…", onClick: () => newFloorDialog(this) } : null, "-",
      { label: w.isPinned ? "Desafixar" : "Fixar no começo", onClick: () => this.patchWorkspace(w.id, (d) => { d.isPinned = !d.isPinned; }) },
      { label: "Mover para cima", disabled: !vizinho(-1), onClick: () => this.reorder(w.id, vizinho(-1).id) },
      { label: "Mover para baixo", disabled: !vizinho(1), onClick: () => this.reorder(w.id, vizinho(1).id) }, "-",
      { label: "Duplicar", onClick: async () => {
        try { const r = await api.post(`/api/ygg/workspaces/${w.id}/duplicate`); await this.refreshState(); this.openWorkspace(r.doc.id); } catch (err) { toastError(err); }
      } },
      { label: "Exportar para um arquivo…", onClick: () => exportWorkspace(w) }, "-",
      { label: "Excluir projeto…", danger: true, onClick: () => this.deleteWorkspace(w) },
    ], x, y);
  }

  itensDeImagem(tipo, id) {
    return [{ label: "Escolher imagem…", onClick: () => escolherImagem(tipo, id) }, imagemDe(tipo, id) ? { label: "Tirar imagem", onClick: () => tirarImagem(tipo, id) } : null];
  }

  async deleteWorkspace(w) {
    const live = w.terminals.filter((t) => this.state.terminals[t]?.status === "running").length;
    const ok = await confirmDialog({
      title: `Excluir "${w.name}"?`, risk: "high", confirmLabel: "Excluir projeto",
      message: `O canvas, as notas e os fios deste projeto serão apagados do Yggdrasil.${live ? ` ${live} terminal(is) em execução serão encerrados.` : ""} A pasta e os arquivos dele não são tocados.`,
    });
    if (!ok) return;
    try {
      const { nonce } = await api.post("/api/confirm", { action: "yggdrasil_delete_workspace", target: w.id });
      await api.post(`/api/ygg/workspaces/${w.id}/delete`, { nonce });
      if (this.doc?.id === w.id) { this.dirty = false; this.doc = null; this.clearCanvas(); }
      await this.refreshState();
      const next = this.state.workspaces[0];
      if (next) await this.openWorkspace(next.id); else this.showNoWorkspace();
      toast(`Projeto "${w.name}" excluído.`);
    } catch (err) { toastError(err); }
  }

  folderInput(value = "") {
    const listId = `yg-dirs-${Math.random().toString(36).slice(2)}`;
    const input = h("input.yg-input", { value, placeholder: "C:\\caminho\\da\\pasta", list: listId, spellcheck: "false" });
    const dl = h("datalist", { id: listId });
    const load = debounce(async () => {
      try {
        const r = await api.get(`/api/ygg/dirs?path=${encodeURIComponent(input.value)}`);
        clear(dl, r.items.map((p) => h("option", { value: p })));
        input.classList.toggle("bad", !!input.value && !r.exists);
      } catch { /* ignora */ }
    }, 180);
    input.addEventListener("input", load);
    input.addEventListener("focus", load);
    return { input, el: h("div", input, dl) };
  }

  folderDialog(current, onDone) {
    const f = this.folderInput(current || "");
    openModal({
      title: "Escolher pasta",
      body: [h("p.yg-dim", "Vale para o que for aberto a partir de agora."), f.el],
      actions: [{ label: "Cancelar", kind: "ghost" }, { label: "Salvar", kind: "primary", onClick: () => onDone(f.input.value.trim()) }],
    });
    setTimeout(() => f.input.focus(), 30);
  }

  newWorkspaceDialog() {
    const name = h("input.yg-input", { placeholder: "Ex.: Site da loja", maxlength: "80" });
    const f = this.folderInput(""), daPasta = () => f.input.value.split(/[\\/]/).filter(Boolean).pop() || "";
    f.input.addEventListener("change", () => { if (!name.value.trim()) name.value = daPasta(); });
    openModal({
      title: "Novo projeto",
      body: h("div.yg-form", h("label", "Nome", name), h("label", "Pasta no computador", f.el)),
      actions: [
        { label: "Cancelar", kind: "ghost" },
        { label: "Criar projeto", kind: "primary", onClick: async () => {
          try {
            const r = await api.post("/api/ygg/workspaces", { name: name.value.trim() || daPasta() || "Novo projeto", workingDirectory: f.input.value.trim() });
            this.emptyHint.hidden = true;
            await this.refreshState();
            await this.abrirProjeto(r.doc.id);
          } catch (err) { toastError(err); return false; }
        } },
      ],
    });
    setTimeout(() => name.focus(), 30);
  }

  async importDialog() {
    let d;
    try { d = await api.get("/api/ygg/importar"); } catch (err) { toastError(err); return; }
    if (!d.instalado) { toast("Não achei projetos de outra instalação neste computador.", "err"); return; }
    const checks = new Map();
    const rows = d.itens.map((it) => {
      const cb = h("input", { type: "checkbox", checked: !it.importado, disabled: it.importado });
      checks.set(it.id, cb);
      return h("label.yg-import-row", cb, h("span.yg-import-name", it.nome), h("span.yg-dim", `${it.terminais} terminais, ${it.notas} notas`),
        it.importado ? h("span.yg-dim", "já importado") : null);
    });
    openModal({
      title: "Importar projetos",
      body: [h("p.yg-dim", "Os dados de lá só são lidos. Vêm junto os papéis, as equipes salvas e o mundo; as rotinas chegam pausadas. Contas de IA e conversas em andamento ficam lá."),
        h("div.yg-import-list", rows)],
      actions: [{ label: "Cancelar", kind: "ghost" }, { label: "Importar selecionados", kind: "primary", onClick: async () => {
        const ids = [...checks].filter(([, cb]) => cb.checked && !cb.disabled).map(([id]) => id);
        if (!ids.length) return false;
        try {
          const r = await api.post("/api/ygg/importar", { ids });
          this.emptyHint.hidden = true;
          await this.refreshState(); await this.refreshRoles();
          if (r.criados[0]) await this.openWorkspace(r.criados[0]);
          toast(`${r.criados.length} projeto(s), ${r.papeis} papéis e ${r.rotinas} rotinas importados.`);
        } catch (err) { toastError(err); return false; }
      } }],
    });
  }

  // ===================================================================
  // Câmera
  // ===================================================================
  applyCamera(settle = true) {
    const { x, y, zoom } = this.cam;
    this.world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    this.world.classList.add("moving");
    clearTimeout(this.movingTimer);
    this.movingTimer = setTimeout(() => this.world.classList.remove("moving"), 180);
    // De longe, os cabeçalhos crescem em degraus para continuarem legíveis.
    const vis = zoom * aparencia().letra, perto = vis >= 0.8 ? 1 : vis >= 0.55 ? 1.25 : vis >= 0.4 ? 1.6 : 2.1;
    if (perto !== this.perto || zoom !== this.lastZoom) { this.perto = perto; this.world.style.setProperty("--zl", perto); }
    this.zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    this.root.style.setProperty("--z", zoom);
    if (zoom !== this.lastZoom) {
      this.lastZoom = zoom;
      for (const rec of this.recs.values()) rec.view?.setZoom?.(zoom, settle);
    }
    this.drawMinimap();
    this.saveCamera();
  }

  saveCamera = debounce(() => {
    if (!this.doc) return;
    const cams = LS.get(`cam.${this.doc.id}`, {});
    cams[this.floor] = { x: Math.round(this.cam.x), y: Math.round(this.cam.y), zoom: this.cam.zoom };
    LS.set(`cam.${this.doc.id}`, cams);
    if (this.floor !== "ground") return;
    this.doc.camera = { x: Math.round(this.cam.x), y: Math.round(this.cam.y), zoom: Math.round(this.cam.zoom * 1000) / 1000 };
    this.markDirty();
  }, 800);

  toWorld(cx, cy) {
    const r = this.viewport.getBoundingClientRect();
    return { x: (cx - r.left - this.cam.x) / this.cam.zoom, y: (cy - r.top - this.cam.y) / this.cam.zoom };
  }

  zoomAt(z, cx, cy) {
    const r = this.viewport.getBoundingClientRect();
    const px = cx - r.left, py = cy - r.top;
    const nz = clamp(z, ZMIN, ZMAX);
    this.cam.x = px - (px - this.cam.x) * (nz / this.cam.zoom);
    this.cam.y = py - (py - this.cam.y) * (nz / this.cam.zoom);
    this.cam.zoom = nz;
    this.applyCamera();
  }

  zoomBy(f) { const r = this.viewport.getBoundingClientRect(); this.zoomAt(this.cam.zoom * f, r.left + r.width / 2, r.top + r.height / 2); }
  zoomTo(z) { const r = this.viewport.getBoundingClientRect(); this.zoomAt(z, r.left + r.width / 2, r.top + r.height / 2); }

  bounds(nodes) {
    if (!nodes.length) return null;
    const x1 = Math.min(...nodes.map((n) => n.x)), y1 = Math.min(...nodes.map((n) => n.y));
    const x2 = Math.max(...nodes.map((n) => n.x + n.w)), y2 = Math.max(...nodes.map((n) => n.y + n.h));
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }

  fitTo(nodes, maxZoom = 1.25) {
    const b = this.bounds(nodes);
    if (!b) return;
    // Área livre: tudo menos a linha de ferramentas, embaixo.
    const e = 40, t = 28, vw = Math.max(200, this.viewport.clientWidth - e * 2), vh = Math.max(160, this.viewport.clientHeight - t - this.toolbar.offsetHeight - 44);
    const z = clamp(Math.min(vw / b.w, vh / b.h, maxZoom), ZMIN, ZMAX);
    this.cam = { zoom: z, x: e + vw / 2 - (b.x + b.w / 2) * z, y: t + vh / 2 - (b.y + b.h / 2) * z };
    this.world.classList.add("yg-anim");
    this.applyCamera();
    setTimeout(() => this.world.classList.remove("yg-anim"), 260);
  }
  fitAll() { if (this.doc) this.fitTo(this.vis().filter((n) => n.type !== "band")); }
  fitSelection() { this.fitTo(this.vis().filter((n) => this.sel.has(n.id)), 1.5); }

  viewCenter() {
    const r = this.viewport.getBoundingClientRect();
    return this.toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }

  // ===================================================================
  // Nós
  // ===================================================================
  nextZ() { return Math.max(0, ...this.doc.nodes.map((n) => n.z || 0)) + 1; }

  uniqueTitle(base) {
    const taken = new Set(this.doc.nodes.map((n) => n.title));
    if (!taken.has(base)) return base;
    for (let i = 2; ; i++) if (!taken.has(`${base} ${i}`)) return `${base} ${i}`;
  }

  /** Posição livre perto de (x, y) para um nó w×h. */
  freeSpot(x, y, w, hgt) {
    const hit = (px, py) => this.vis().some((n) => px < n.x + n.w + GRID && px + w + GRID > n.x && py < n.y + n.h + GRID && py + hgt + GRID > n.y);
    let px = snap(x - w / 2), py = snap(y - hgt / 2);
    for (let i = 0; i < 40 && hit(px, py); i++) { px += GRID * 2; py += GRID * 2; }
    return { x: px, y: py };
  }

  async addTerminal(preset, at) {
    if (!this.doc) return;
    if (!preset.available) { toast(`${preset.name} não está instalado nesta máquina.`, "err"); return; }
    const c = at || this.viewCenter();
    const w = 800, hgt = 500;
    const p = at ? { x: snap(c.x), y: snap(c.y) } : this.freeSpot(c.x, c.y, w, hgt);
    const node = { id: uid(), type: "terminal", kind: preset.id, command: preset.command || "", title: this.uniqueTitle(preset.name),
      cwd: this.floorPath(), floor: this.floor, x: p.x, y: p.y, w, h: hgt, z: this.nextZ(), fontSize: 15 };
    this.mutate(() => this.doc.nodes.push(node));
    this.select([node.id]);
    this.setTool("select");
    await this.flushSave();
    try { await this.recs.get(node.id)?.view.start(); } catch (err) { toastError(err); }
  }

  addNote(at, text = "") {
    if (!this.doc) return;
    const c = at || this.viewCenter();
    const w = 360, hgt = 300;
    const p = at ? { x: snap(c.x), y: snap(c.y) } : this.freeSpot(c.x, c.y, w, hgt);
    const node = { id: uid(), type: "note", title: this.uniqueTitle("Nota"), text, color: "yellow", preview: false, fontSize: 15, floor: this.floor,
      x: p.x, y: p.y, w, h: hgt, z: this.nextZ() };
    this.mutate(() => this.doc.nodes.push(node));
    this.select([node.id]);
    this.setTool("select");
    setTimeout(() => this.recs.get(node.id)?.view.focus(), 30);
  }

  addFiles(at, root) {
    if (!this.doc) return;
    const dir = root || this.floorPath();
    if (!dir) { this.folderDialog("", (p) => p && this.addFiles(at, p)); return; }
    const c = at || this.viewCenter();
    const w = 1040, hgt = 640;
    const p = at ? { x: snap(c.x), y: snap(c.y) } : this.freeSpot(c.x, c.y, w, hgt);
    const name = dir.split(/[\\/]/).filter(Boolean).pop() || "Arquivos";
    const node = { id: uid(), type: "files", title: name, root: dir, floor: this.floor, x: p.x, y: p.y, w, h: hgt, z: this.nextZ() };
    this.mutate(() => this.doc.nodes.push(node));
    this.select([node.id]);
    this.setTool("select");
  }

  addPortal(at, url = "") {
    if (!this.doc) return;
    const c = at || this.viewCenter();
    const w = 1100, hgt = 760;
    const p = at ? { x: snap(c.x), y: snap(c.y) } : this.freeSpot(c.x, c.y, w, hgt);
    const node = { id: uid(), type: "portal", title: "Navegador", url, floor: this.floor, x: p.x, y: p.y, w, h: hgt, z: this.nextZ() };
    this.mutate(() => this.doc.nodes.push(node));
    this.select([node.id]);
    this.setTool("select");
    setTimeout(() => this.recs.get(node.id)?.view.url.focus(), 60);
  }

  addDrawing(g) {
    const node = { id: uid(), type: "drawing", title: "", floor: this.floor, x: g.x, y: g.y, w: g.w, h: g.h, vw: g.vw, vh: g.vh,
      strokes: g.strokes, z: this.nextZ() };
    this.mutate(() => this.doc.nodes.push(node));
  }

  addStack(notes, title = "Fichário") {
    if (!notes.length) return;
    const first = notes[0];
    const stack = { id: uid(), type: "stack", title: this.uniqueTitle(title), members: notes.map((n) => n.id), front: notes[notes.length - 1].id,
      color: first.color || "yellow", floor: this.floor, x: first.x, y: first.y, w: Math.max(first.w, 420), h: Math.max(first.h, 360), z: this.nextZ() };
    this.mutate(() => {
      for (const st of this.doc.nodes.filter((n) => n.type === "stack")) st.members = (st.members || []).filter((m) => !stack.members.includes(m));
      this.doc.nodes = this.doc.nodes.filter((n) => n.type !== "stack" || n.members.length);
      this.doc.nodes.push(stack);
    });
    this.select([stack.id]);
  }

  stackAdd(stack, note) {
    this.mutate(() => {
      for (const st of this.doc.nodes.filter((n) => n.type === "stack")) st.members = (st.members || []).filter((m) => m !== note.id);
      stack.members = [...(stack.members || []), note.id];
      stack.front = note.id;
    });
    this.select([stack.id]);
  }

  stackNewPage(stack) {
    const note = { id: uid(), type: "note", title: this.uniqueTitle("Página"), text: "", color: stack.color || "yellow", preview: false, fontSize: 15,
      floor: stack.floor || "ground", x: stack.x, y: stack.y, w: stack.w, h: stack.h, z: 1 };
    this.mutate(() => { this.doc.nodes.push(note); stack.members = [...(stack.members || []), note.id]; stack.front = note.id; });
  }

  stackRelease(stack, ids, all = false) {
    const out = all ? [...(stack.members || [])] : ids;
    this.mutate(() => {
      let dx = 0;
      for (const id of out) {
        const n = this.doc.nodes.find((x) => x.id === id);
        if (n) { n.x = stack.x + stack.w + 40 + dx; n.y = stack.y; n.z = this.nextZ(); dx += 40; }
      }
      stack.members = (stack.members || []).filter((m) => !out.includes(m));
      if (!stack.members.length) this.doc.nodes = this.doc.nodes.filter((n) => n.id !== stack.id);
      else if (!stack.members.includes(stack.front)) stack.front = stack.members[stack.members.length - 1];
    });
  }

  addText(at) {
    if (!this.doc) return;
    const c = at || this.viewCenter();
    const node = { id: uid(), type: "text", title: "", text: "", fontSize: 28, floor: this.floor, x: snap(c.x), y: snap(c.y), w: 260, h: 48, z: this.nextZ() };
    this.mutate(() => this.doc.nodes.push(node));
    this.select([node.id]);
    this.setTool("select");
    setTimeout(() => this.recs.get(node.id)?.view.edit(), 30);
  }

  /** Reconciliação: cria, atualiza e remove elementos para refletir doc.nodes. */
  syncNodes() {
    if (!this.doc) return;
    const ids = new Set(this.vis().map((n) => n.id));
    for (const [id, rec] of this.recs) {
      if (!ids.has(id)) { rec.view?.dispose(); rec.el.remove(); this.recs.delete(id); this.sel.delete(id); }
    }
    for (const node of [...this.vis()].sort((a, b) => (a.type === "band") - (b.type === "band"))) {
      let rec = this.recs.get(node.id);
      if (!rec) { rec = this.createNodeEl(node); this.recs.set(node.id, rec); this.world.append(rec.el); }
      else if (rec.node !== node) {
        const textChanged = rec.node.text !== node.text;
        rec.node = node;
        if (rec.view) rec.view.node = node;
        if (node.type === "note" && textChanged && !rec.view.isEditing()) rec.view.render();
        if (node.type === "text" && textChanged && !rec.view.isEditing()) rec.view.el.textContent = node.text || "";
      }
      this.placeNode(rec);
      this.paintHeader(rec);
    }
    this.drawRopes();
    this.paintSelection();
    this.paintEmptyHint();
    this.drawMinimap();
  }

  placeNode(rec) {
    const n = rec.node;
    if (n.type === "band") { this.placeBand(rec); return; }
    Object.assign(rec.el.style, { transform: `translate(${n.x}px, ${n.y}px)`, width: `${n.w}px`, height: `${n.h}px`, zIndex: String(n.z || 1) });
    rec.el.classList.toggle("locked", !!n.locked);
  }

  createNodeEl(node) {
    if (node.type === "band") return this.createBandEl(node);
    const el = h(`div.yg-node.yg-node--${node.type}`, { dataset: { id: node.id } });
    const rec = { node, el };
    if (node.type !== "text" && node.type !== "drawing") {
      rec.titleEl = h("span.yg-nh-title");
      rec.metaEl = h("span.yg-nh-meta");
      rec.stateEl = h("span.yg-nh-estado");
      rec.head = h("div.yg-nh", h("span.yg-nh-nomes", rec.titleEl, rec.metaEl), rec.stateEl);
      rec.titleEl.addEventListener("dblclick", (e) => { e.stopPropagation(); this.renameNodeInline(rec); });
      el.append(rec.head);
    }
    rec.body = h("div.yg-nb");
    el.append(rec.body);
    if (node.type === "terminal") {
      rec.repouso = h("div.yg-repouso", { hidden: true });
      el.append(rec.repouso);
      rec.view = new TermView(rec.body, node, {
        onStatus: (status, info) => { rec.status = status; rec.info = info; this.paintTermHeader(rec); if (this.sel.has(node.id)) this.renderSelbar(); },
        onFocus: () => { if (!this.sel.has(node.id) || this.sel.size > 1) this.select([node.id]); },
        onSearch: () => this.termSearch(rec),
      });
      rec.view.setZoom(this.cam?.zoom || 1);
    } else if (node.type === "note") {
      el.style.setProperty("--note", NOTE_COLORS[node.color] || NOTE_COLORS.yellow);
      rec.view = new NoteView(rec.body, node, {
        onChange: () => this.markDirty(),
        onFocus: () => { if (!this.sel.has(node.id)) this.select([node.id]); },
      });
      rec.body.addEventListener("dblclick", (e) => { if (rec.view.preview) { e.stopPropagation(); rec.view.setPreview(false); this.markDirty(); this.renderSelbar(); } });
    } else if (node.type === "portal") {
      rec.view = new PortalView(rec.body, node, this);
    } else if (node.type === "drawing") {
      rec.view = new DrawingView(rec.body, node);
    } else if (node.type === "stack") {
      rec.tabs = h("div.yg-stack-tabs");
      rec.content = h("div.yg-stack-content");
      rec.body.append(rec.tabs, rec.content);
    } else if (node.type === "files") {
      rec.view = new FilesView(rec.body, node, this);
      rec.body.addEventListener("pointerdown", () => { if (!this.sel.has(node.id)) this.select([node.id]); });
    } else if (node.type === "text") {
      rec.view = new TextView(rec.body, node, { onChange: () => this.markDirty(), onBlur: () => this.cleanupEmptyText(node.id) });
      el.addEventListener("dblclick", (e) => { e.stopPropagation(); rec.view.edit(); });
    }
    for (const dir of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) el.append(h(`div.yg-rh.yg-rh-${dir}`, { dataset: { dir } }));
    el.append(h("div.yg-port", { title: "Arraste até outro item para ligar" }, ic("link")));
    return rec;
  }

  createBandEl(node) {
    const title = h("span.yg-band-title");
    const head = h("div.yg-band-head", title);
    const el = h("div.yg-band", { dataset: { id: node.id } }, head);
    title.addEventListener("dblclick", (e) => { e.stopPropagation(); this.renameNodeInline({ node, titleEl: title, el, band: true }); });
    return { node, el, head, titleEl: title };
  }

  /** A moldura do grupo acompanha os membros. */
  placeBand(rec) {
    const n = rec.node;
    const members = this.doc.nodes.filter((m) => (n.members || []).includes(m.id));
    if (!members.length) return;
    const b = this.bounds(members);
    n.x = b.x - BAND_PAD; n.y = b.y - BAND_PAD - BAND_HEAD; n.w = b.w + BAND_PAD * 2; n.h = b.h + BAND_PAD * 2 + BAND_HEAD;
    Object.assign(rec.el.style, { transform: `translate(${n.x}px, ${n.y}px)`, width: `${n.w}px`, height: `${n.h}px` });
    rec.el.style.setProperty("--band", n.color || CORES_GRUPO[0]);
    rec.titleEl.textContent = n.title || "Grupo";
  }

  placeBands() { for (const rec of this.recs.values()) if (rec.node.type === "band") this.placeBand(rec); }

  paintStack(rec) {
    const n = rec.node;
    rec.el.style.setProperty("--note", NOTE_COLORS[n.color] || NOTE_COLORS.yellow);
    rec.titleEl.textContent = n.title || "Fichário";
    rec.metaEl.textContent = `${(n.members || []).length} páginas`;
    const pages = (n.members || []).map((id) => this.doc.nodes.find((x) => x.id === id)).filter(Boolean);
    clear(rec.tabs, pages.map((p) => {
      const t = h(`button.yg-stack-tab${p.id === n.front ? ".active" : ""}`, { type: "button", title: p.title }, p.title || "Página");
      t.addEventListener("pointerdown", (e) => e.stopPropagation());
      t.addEventListener("click", (e) => { e.stopPropagation(); n.front = p.id; this.markDirty(); this.paintStack(rec); });
      t.addEventListener("dblclick", (e) => { e.stopPropagation(); this.stackRelease(n, [p.id]); });
      return t;
    }), this.headBtn("plus", "Nova página", () => this.stackNewPage(n)));
    const front = pages.find((p) => p.id === n.front) || pages[pages.length - 1];
    if (!front) { rec.noteView?.dispose(); rec.noteView = null; clear(rec.content); return; }
    if (rec.noteView && rec.noteView.node.id === front.id) {
      if (rec.noteView.node !== front) { const changed = rec.noteView.node.text !== front.text; rec.noteView.node = front; if (changed && !rec.noteView.isEditing()) rec.noteView.render(); }
      return;
    }
    rec.noteView?.dispose();
    clear(rec.content);
    rec.noteView = new NoteView(rec.content, front, { onChange: () => this.markDirty(), onFocus: () => { if (!this.sel.has(n.id)) this.select([n.id]); } });
    rec.content.ondblclick = (e) => { if (rec.noteView?.preview) { e.stopPropagation(); rec.noteView.setPreview(false); this.markDirty(); } };
  }

  cleanupEmptyText(id) {
    const n = this.doc?.nodes.find((x) => x.id === id);
    if (n && n.type === "text" && !n.text?.trim()) this.mutate(() => { this.doc.nodes = this.doc.nodes.filter((x) => x.id !== id); });
  }

  paintHeader(rec) {
    const n = rec.node;
    if (n.type === "band") return;
    if (n.type === "drawing") { if (rec.view.node !== n) { rec.view.node = n; } rec.view.render(); return; }
    if (n.type === "stack") { this.paintStack(rec); return; }
    if (n.type === "terminal") { this.paintTermHeader(rec); return; }
    if (rec.view && rec.view.node !== n) rec.view.node = n;
    if (n.type === "portal") {
      let host = "";
      try { host = n.url ? new URL(n.url).host : ""; } catch { host = n.url; }
      rec.titleEl.textContent = n.title || "Navegador"; rec.metaEl.textContent = host; rec.metaEl.title = n.url || "";
    } else if (n.type === "files") {
      rec.titleEl.textContent = n.title || "Arquivos"; rec.metaEl.textContent = shortPath(n.root); rec.metaEl.title = n.root;
    } else if (n.type === "note") {
      rec.el.style.setProperty("--note", NOTE_COLORS[n.color] || NOTE_COLORS.yellow);
      rec.titleEl.textContent = n.title || "Nota";
      const b = h("button.yg-nh-bt", { type: "button", onclick: (e) => { e.stopPropagation(); this.alternarLeitura(rec); } }, rec.view.preview ? "Editar" : "Ler");
      b.addEventListener("pointerdown", (e) => e.stopPropagation());
      clear(rec.stateEl, b);
    }
  }

  /** Nota: troca entre ler e editar. */
  alternarLeitura(rec) { rec.view.setPreview(!rec.view.preview); this.paintHeader(rec); this.renderSelbar(); this.markDirty(); }

  headBtn(iconName, title, fn) {
    const b = h("button.yg-hbtn", { type: "button", title, "aria-label": title }, ic(iconName));
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => { e.stopPropagation(); fn(e); });
    return b;
  }

  estado(status, info) {
    if (status === "disconnected") return ["off", "Reconectando"];
    if (status === "exited") return ["off", "Encerrado"];
    if (status === "stopped") return ["off", "Parado"];
    const s = this.sinal({ ...info, status });
    return [s, { call: "Precisa de você", done: "Terminou", busy: "Trabalhando", on: "Pronto", off: "Parado" }[s]];
  }

  paintTermHeader(rec) {
    if (rec.editando) return;
    const n = rec.node;
    const info = { ...(rec.info || {}), ...(this.state.terminals?.[n.id] || {}) };
    // O estado do WebSocket é imediato; o da consulta periódica pode estar até 1,5 s atrasado.
    const status = rec.status && rec.status !== "connecting" ? rec.status : (this.state.terminals?.[n.id]?.status || "stopped");
    const preset = this.preset(n.kind), roleName = this.roleName(n.roleId), running = status === "running";
    const [tom, texto] = this.estado(status, info), cwd = info.cwd || n.cwd || this.doc?.workingDirectory, pid = running ? info.pid : null;
    const nome = n.title || preset.name, foto = !!imagemDe("agente", n.id), repouso = status === "stopped" || status === "exited";
    // Chamado a cada consulta para todos os terminais: se nada mudou, não toca na tela.
    const sig = JSON.stringify([nome, foto, n.isManager, roleName, preset.name, status, tom, texto, cwd, pid, n.resumeCommand, n.command]);
    if (rec.sig === sig && rec.sigNode === n) return;
    rec.sig = sig; rec.sigNode = n;
    rec.head.querySelector(".quadro")?.remove();
    if (foto) rec.head.prepend(quadro("agente", n.id));
    rec.titleEl.textContent = nome;
    let papel = null;
    if (roleName) {
      papel = h("button.yg-papel", { type: "button", title: "Trocar o papel" }, n.isManager ? `${roleName}, gestor` : roleName);
      papel.addEventListener("pointerdown", (e) => e.stopPropagation());
      papel.addEventListener("click", (e) => { e.stopPropagation(); this.roleMenu(n, e.currentTarget); });
    }
    clear(rec.metaEl, papel || [nome.startsWith(preset.name) ? "" : preset.name, n.isManager ? "gestor" : ""].filter(Boolean).join(", "));
    rec.stateEl.textContent = texto;
    rec.head.title = [`${nome}, ${preset.name}`, cwd, pid && `Processo ${pid}`, status === "exited" && info?.exit_code ? `Saiu com o código ${info.exit_code}` : ""].filter(Boolean).join("\n");
    rec.el.classList.toggle("attention", tom === "call");
    // parado: a conversa anterior continua à vista e uma linha embaixo oferece recomeçar
    rec.repouso.hidden = !repouso;
    if (repouso) {
      const resume = preset.agent && (n.resumeCommand || preset.resume), bt = (nomeBt, comando, extra, title) => h(`button.yg-btn${extra}`, { type: "button", title, onclick: (e) => { e.stopPropagation(); rec.view.start({ restart: true, command: comando }).catch(toastError); } }, nomeBt);
      clear(rec.repouso, bt(status === "exited" ? "Começar de novo" : "Iniciar", n.command || "", ".primary"), resume ? bt("Retomar conversa", resume, "", resume) : null);
    }
  }

  roleName(id) { return id ? (this.rolesCache || []).find((r) => r.id === id)?.name || "papel" : ""; }

  async refreshRoles() {
    try { this.rolesCache = await loadItems("role"); } catch { this.rolesCache = this.rolesCache || []; }
    for (const rec of this.recs.values()) if (rec.node.type === "terminal") this.paintTermHeader(rec);
  }

  async roleMenu(node, anchor) {
    await this.refreshRoles();
    const roles = (this.rolesCache || []).filter((r) => !r.workspaceId || r.workspaceId === this.doc.id);
    const r = anchor.getBoundingClientRect();
    const assign = async (rid) => {
      const running = this.state.terminals?.[node.id]?.status === "running";
      if (running && !await confirmDialog({ title: "Trocar o papel?", message: `"${node.title}" vai reiniciar para carregar o novo papel. A conversa atual continua salva pelo agente (use "Retomar conversa" se precisar).` })) return;
      try { await this.flushSave(); await api.post(`/api/ygg/terminals/${node.id}/role`, { roleId: rid }); } catch (err) { toastError(err); }
    };
    this.menu([{ header: `Papel de ${node.title}` },
      { label: "Sem papel", atual: !node.roleId, onClick: () => assign(null) },
      ...roles.map((x) => ({ label: x.name, atual: x.id === node.roleId, hint: x.workspaceId ? "deste projeto" : "", onClick: () => assign(x.id) })),
      "-", { label: "Gerenciar papéis…", onClick: () => libraryDialog(this, "role") }], r.left, r.bottom + 4, anchor.closest(".yg-rodape") ? anchor : null);
  }

  async partituraMenu() {
    let parts = [];
    try { parts = await loadItems("partitura"); } catch (err) { toastError(err); }
    const sel = this.selectedNodes();
    this.menu([{ header: "Equipes salvas" },
      ...(parts.length ? parts.map((p) => ({ label: p.name, hint: `${p.nodes.filter((n) => n.type === "terminal").length} agentes`, onClick: () => this.insertPartitura(p) }))
        : [{ label: "Nenhuma ainda", disabled: true }]),
      "-",
      { label: "Salvar a seleção como equipe…", disabled: !sel.length, onClick: () => this.savePartituraDialog() },
      { label: "Gerenciar equipes…", onClick: () => libraryDialog(this, "partitura") }], 0, 0, this.toolBtns.mais);
  }

  async insertPartitura(p) {
    if (!this.doc) return;
    await this.flushSave();
    const c = this.viewCenter();
    try {
      const r = await api.post(`/api/ygg/partituras/${p.id}/insert`, { workspaceId: this.doc.id, x: Math.round(c.x / 20) * 20, y: Math.round(c.y / 20) * 20 });
      await this.reloadDoc();
      this.select(r.created);
      toast(`Equipe "${p.name}" no canvas. Os agentes estão iniciando.`);
    } catch (err) { toastError(err); }
  }

  savePartituraDialog() {
    const sel = this.selectedNodes();
    if (!sel.length) return;
    const name = h("input.yg-input", { placeholder: "Ex.: Time de revisão", maxlength: "80" });
    openModal({
      title: "Salvar como equipe",
      body: h("div.yg-form", h("p.yg-dim", `${sel.filter((n) => n.type === "terminal").length} agentes, ${sel.filter((n) => n.type === "note").length} notas e os fios entre eles. Papéis e comandos vão junto.`), h("label", "Nome", name)),
      actions: [{ label: "Cancelar", kind: "ghost" }, { label: "Salvar", kind: "primary", onClick: async () => {
        if (!name.value.trim()) return false;
        try { await this.flushSave(); await api.post("/api/ygg/partituras/capture", { workspaceId: this.doc.id, nodeIds: sel.map((n) => n.id), name: name.value.trim() }); toast("Equipe salva."); }
        catch (err) { toastError(err); return false; }
      } }],
    });
    setTimeout(() => name.focus(), 30);
  }

  createBand() {
    const terms = this.selectedNodes().filter((n) => n.type === "terminal");
    const taken = new Set(this.doc.nodes.filter((n) => n.type === "band").flatMap((b) => b.members || []));
    const free = terms.filter((t) => !taken.has(t.id));
    if (free.length < 2) { toast("Selecione pelo menos dois terminais que ainda não estejam num grupo.", "err"); return; }
    const name = h("input.yg-input", { value: this.uniqueTitle("Grupo"), maxlength: "60" });
    openModal({
      title: "Criar grupo",
      body: h("div.yg-form", h("p.yg-dim", `${free.map((t) => t.title).join(", ")} poderão conversar entre si, e quem entrar depois também.`), h("label", "Nome", name)),
      actions: [{ label: "Cancelar", kind: "ghost" }, { label: "Criar", kind: "primary", onClick: () => {
        const ids = new Set(free.map((t) => t.id));
        const band = { id: uid(), type: "band", title: name.value.trim() || "Grupo", members: [...ids], color: CORES_GRUPO[0], x: 0, y: 0, w: 100, h: 100, z: 0, floor: this.floor };
        this.mutate(() => {
          this.doc.nodes.push(band);
          this.doc.connections = this.doc.connections.filter((c) => !(ids.has(c.a) && ids.has(c.b)));
        });
        this.select([band.id]);
      } }],
    });
  }

  async restartTerminal(rec) {
    try { await rec.view.start({ restart: true, command: rec.node.command || "" }); } catch (err) { toastError(err); }
  }

  async killTerminal(rec) {
    try { await api.post(`/api/ygg/terminals/${rec.node.id}/kill`); } catch (err) { toastError(err); }
  }

  /** Encerrar e reiniciar cortam o que o agente está fazendo: só perguntam se ele estiver trabalhando. */
  async parar(rec, reiniciar = false) {
    const i = this.state.terminals?.[rec.node.id];
    if ((i?.busy || i?.turn_busy) && !await confirmDialog({ title: `${rec.node.title} está trabalhando`, risk: "high", confirmLabel: reiniciar ? "Reiniciar assim mesmo" : "Encerrar assim mesmo",
      message: `Se ${reiniciar ? "reiniciar" : "encerrar"} agora, a tarefa atual para no meio. A conversa continua salva pelo próprio agente.` })) return;
    if (reiniciar) await this.restartTerminal(rec); else await this.killTerminal(rec);
  }

  termSearch(rec) {
    const input = h("input.yg-input", { placeholder: "Buscar no terminal", "aria-label": "Buscar no terminal" });
    const bar = h("div.yg-term-search", input,
      this.headBtn("chevronDown", "Próximo", () => rec.view.find(input.value)),
      this.headBtn("x", "Fechar", () => { bar.remove(); rec.view.focus(); }));
    rec.el.querySelector(".yg-term-search")?.remove();
    rec.body.append(bar);
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") rec.view.find(input.value, e.shiftKey); if (e.key === "Escape") { bar.remove(); rec.view.focus(); } });
    input.focus();
  }

  renameNodeInline(rec) {
    if (rec.node.type === "band") rec = { ...this.recs.get(rec.node.id), band: true };
    const input = h("input.yg-inline-input", { value: rec.node.title || "", "aria-label": "Nome" });
    rec.titleEl.replaceChildren(input);
    input.focus(); input.select();
    let finished = false;
    rec.editando = true;
    const done = (ok) => {
      if (finished) return; finished = true;
      rec.editando = false; rec.sig = null;
      const v = input.value.trim();
      if (ok && v && v !== rec.node.title) this.mutate(() => { rec.node.title = v.slice(0, 120); });
      else if (rec.band) this.placeBand(rec);
      else this.paintHeader(rec);
    };
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") done(true); if (e.key === "Escape") done(false); });
    input.addEventListener("pointerdown", (e) => e.stopPropagation());
    input.addEventListener("blur", () => done(true));
  }

  // -- seleção ---------------------------------------------------------
  select(ids, additive = false) {
    if (!additive) this.sel.clear();
    for (const id of ids) this.sel.add(id);
    this.selConn = null;
    this.paintSelection();
  }
  toggleSelect(id) { if (this.sel.has(id)) this.sel.delete(id); else this.sel.add(id); this.selConn = null; this.paintSelection(); }
  clearSelection() { this.sel.clear(); this.selConn = null; this.paintSelection(); }

  paintSelection() {
    for (const [id, rec] of this.recs) rec.el.classList.toggle("selected", this.sel.has(id));
    this.ropes.querySelectorAll(".yg-rope").forEach((g) => g.classList.toggle("selected", g.dataset.id === this.selConn));
    this.renderSelbar();
  }

  selectedNodes() { return this.doc ? this.doc.nodes.filter((n) => this.sel.has(n.id)) : []; }

  /** Só o que mais se usa. O resto está em "Mais", que é o mesmo menu do botão direito. */
  renderSelbar() {
    const nodes = this.selectedNodes(), um = nodes.length === 1 ? nodes[0] : null, rec = um && this.recs.get(um.id);
    const b = (nome, title, fn, classe = "") => h(`button${classe}`, { type: "button", title, onclick: fn }, nome);
    const cor = (c, nome, on, fn) => h("button.yg-swatch", { type: "button", title: nome, "aria-label": nome, "aria-pressed": String(on), style: { background: c }, onclick: fn });
    const notas = () => Object.entries(NOTE_COLORS).map(([k, c]) => cor(c, NOTE_NAMES[k], um.color === k, () => this.mutate(() => { um.color = k; })));
    const mostrar = (...itens) => { this.selbar.hidden = false; clear(this.selbar, itens); };
    if (this.selConn) return mostrar(b("Cortar fio", "Cortar este fio (Delete)", () => this.deleteSelection()));
    if (!nodes.length && this.tool === "draw" && this.pen) {
      const pen = this.pen, muda = (k, v) => () => { pen[k] = v; this.renderSelbar(); };
      return mostrar(PEN_COLORS.map(([c, nome]) => cor(c, nome, pen.color === c, muda("color", c))),
        [2, 3, 6, 10].map((w) => h("button", { type: "button", title: `Traço de ${w}`, "aria-label": `Traço de ${w}`, "aria-pressed": String(pen.width === w), onclick: muda("width", w) }, h("span.yg-pen-dot", { style: { width: `${w + 2}px`, height: `${w + 2}px` } }))),
        h("button", { type: "button", "aria-pressed": String(pen.shapes), title: "Transformar rabiscos em linhas, retângulos e elipses", onclick: muda("shapes", !pen.shapes) }, "Endireitar"),
        b("Pronto", "Sair do desenho (Esc)", () => this.setTool("select")));
    }
    if (!nodes.length) { this.selbar.hidden = true; return undefined; }
    const itens = [];
    if (um?.type === "terminal") {
      if (this.rodando(rec)) itens.push(b("Reiniciar", "Fechar e abrir de novo", () => this.parar(rec, true)), b("Encerrar", "Encerrar o processo", () => this.parar(rec)));
      else itens.push(b("Iniciar", "Iniciar", () => rec.view.start({ restart: true, command: um.command || "" }).catch(toastError)));
      itens.push(b("Mensagem", "Enviar mensagem ou prompt salvo", () => composeDialog(this, [um])), b("Papel", "Papel do agente", (e) => this.roleMenu(um, e.currentTarget)));
    } else if (um?.type === "note") itens.push(b(rec?.view.preview ? "Editar" : "Ler", "Trocar entre ler e editar", () => this.alternarLeitura(rec)), notas());
    else if (um?.type === "text") itens.push(b("Editar", "Editar texto (Enter)", () => rec.view.edit()));
    else if (um?.type === "stack") itens.push(b("Nova página", "Nova página no fichário", () => this.stackNewPage(um)), notas());
    else if (um?.type === "portal") itens.push(b("Recarregar", "Recarregar a página", () => rec.view.send({ t: "nav", op: "reload" })));
    else if (um?.type === "drawing") itens.push(PEN_COLORS.map(([c, nome]) => cor(c, nome, false, () => this.mutate(() => { um.strokes = (um.strokes || []).map((st) => ({ ...st, color: c })); }))));
    else if (um?.type === "files") itens.push(b("Atualizar", "Ler a pasta e o git de novo", () => rec.view.refreshAll()));
    else if (um?.type === "band") itens.push(b("Mensagem", "Enviar mensagem a todos do grupo", () => composeDialog(this, this.membros(um))), CORES_GRUPO.map((c, i) => cor(c, `Cor ${i + 1}`, um.color === c, () => this.mutate(() => { um.color = c; }))));
    else {
      const terms = nodes.filter((n) => n.type === "terminal");
      itens.push(b("Organizar", "Organizar em grade", () => this.tidy()));
      if (nodes.length === 2) itens.push(b("Ligar", "Ligar os dois com um fio", () => this.connect(nodes[0].id, nodes[1].id)));
      if (terms.length >= 2) itens.push(b("Agrupar", "Criar um grupo com os terminais selecionados", () => this.createBand()), b("Mensagem", "Enviar mensagem a todos", () => composeDialog(this, terms)));
    }
    itens.push(h("button", { type: "button", title: "Todas as ações", "aria-haspopup": "menu", onclick: (e) => this.menu(this.acoes(nodes), 0, 0, e.currentTarget) }, "Mais"));
    return mostrar(itens);
  }

  rodando(rec) { return (rec.status && rec.status !== "connecting" ? rec.status : this.state.terminals?.[rec.node.id]?.status) === "running"; }
  membros(banda) { return this.doc.nodes.filter((n) => (banda.members || []).includes(n.id)); }

  /** Tudo o que dá para fazer com os itens dados. */
  acoes(nodes, x, y) {
    const um = nodes.length === 1 ? nodes[0] : null, rec = um && this.recs.get(um.id), t = um?.type, itens = [];
    const letra = (padrao, min, max, passo = 1) => ({ label: "Letra", valor: () => um.fontSize || padrao, passo: (d) => { rec.view.setFontSize(clamp((um.fontSize || padrao) + d * passo, min, max)); this.markDirty(); } });
    const cores = { label: "Cor", swatches: Object.entries(NOTE_COLORS).map(([k, c]) => [c, NOTE_NAMES[k], k]), current: um?.color, onPick: (k) => this.mutate(() => { um.color = k; }) };
    if (um && t !== "text" && t !== "drawing") itens.push({ label: "Renomear", hint: "F2", onClick: () => this.renameNodeInline(rec) });
    if (t === "terminal") {
      const anda = this.rodando(rec);
      itens.push(...this.itensDeImagem("agente", um.id), { label: "Papel…", onClick: () => this.roleMenu(um, rec.head) },
        ["claude", "codex"].includes(um.kind) ? { label: "Conta…", onClick: () => { const r = rec.head.getBoundingClientRect(); accountMenu(this, um, x ?? r.left, y ?? r.bottom); } } : null,
        { label: um.isManager ? "Deixar de ser gestor" : "Marcar como gestor", onClick: () => this.mutate(() => { um.isManager = !um.isManager; }) },
        { label: "Pasta do terminal…", hint: um.cwd ? shortPath(um.cwd) : "", onClick: () => this.folderDialog(um.cwd, (p) => { this.mutate(() => { um.cwd = p; }); toast("A nova pasta vale a partir do próximo início."); }) }, letra(15, 8, 32), "-",
        { label: "Enviar mensagem…", onClick: () => composeDialog(this, [um]) },
        { label: "Buscar no terminal", hint: "Ctrl+Shift+F", onClick: () => this.termSearch(rec) },
        { label: "Processos…", onClick: () => this.processesDialog(um) },
        anda ? { label: "Reiniciar", onClick: () => this.parar(rec, true) } : { label: "Iniciar", onClick: () => rec.view.start({ restart: true, command: um.command || "" }).catch(toastError) },
        anda ? { label: "Encerrar", onClick: () => this.parar(rec) } : null);
    } else if (t === "note") itens.push({ label: rec.view.preview ? "Editar" : "Ler", onClick: () => this.alternarLeitura(rec) }, cores, letra(15, 9, 40));
    else if (t === "text") itens.push({ label: "Editar texto", hint: "Enter", onClick: () => rec.view.edit() }, letra(28, 10, 160, 4));
    else if (t === "stack") itens.push({ label: "Nova página", onClick: () => this.stackNewPage(um) },
      { label: "Tirar a página da frente", onClick: () => this.stackRelease(um, [um.front]) }, { label: "Espalhar todas as páginas", onClick: () => this.stackRelease(um, [], true) }, cores);
    else if (t === "portal") itens.push({ label: "Recarregar", onClick: () => rec.view.send({ t: "nav", op: "reload" }) },
      { label: "Abrir no navegador do Windows", disabled: !um.url, onClick: () => window.open(um.url, "_blank", "noopener,noreferrer") });
    else if (t === "files") itens.push({ label: "Atualizar", onClick: () => rec.view.refreshAll() }, { label: "Abrir no VS Code", onClick: () => rec.view.openIn(um.root, "code") },
      { label: "Trocar a pasta…", hint: shortPath(um.root), onClick: () => this.folderDialog(um.root, (p) => p && this.mutate(() => { um.root = p; um.title = p.split(/[\\/]/).filter(Boolean).pop(); })) });
    else if (t === "band") itens.push({ label: "Enviar mensagem a todos…", onClick: () => composeDialog(this, this.membros(um)) });
    else if (!um) {
      const terms = nodes.filter((n) => n.type === "terminal"), notas = nodes.filter((n) => n.type === "note");
      itens.push({ label: "Organizar em grade", onClick: () => this.tidy() },
        nodes.length === 2 ? { label: "Ligar os dois", onClick: () => this.connect(nodes[0].id, nodes[1].id) } : null,
        notas.length > 1 ? { label: "Juntar as notas num fichário", onClick: () => this.addStack(notas) } : null,
        ...(terms.length > 1 ? [{ label: "Criar grupo…", onClick: () => this.createBand() }, { label: "Enviar mensagem a todos…", onClick: () => composeDialog(this, terms) }] : []));
    }
    if (t === "band") return [...itens, "-", { label: "Desfazer grupo", danger: true, hint: "Delete", onClick: () => this.deleteSelection() }];
    const preso = nodes.every((n) => n.locked);
    return [...itens, itens.length ? "-" : null, { label: "Duplicar", hint: "Ctrl+D", onClick: () => this.duplicateSelection() },
      { label: "Trazer para a frente", onClick: () => this.bringToFront(nodes) },
      { label: preso ? "Soltar posição" : "Travar posição", onClick: () => this.mutate(() => nodes.forEach((n) => { n.locked = !preso; })) },
      { label: "Ver de perto", hint: "Shift+2", onClick: () => this.fitSelection() },
      { label: "Salvar como equipe…", onClick: () => this.savePartituraDialog() },
      "-", { label: "Excluir", danger: true, hint: "Delete", onClick: () => this.deleteSelection() }];
  }

  async processesDialog(node) {
    let r;
    try { r = await api.get(`/api/ygg/terminals/${node.id}/processes`); } catch (err) { toastError(err); return; }
    openModal({
      title: `Processos de ${node.title}`,
      body: r.items.length ? h("table.yg-table", h("thead", h("tr", h("th", "Número"), h("th", "Nome"), h("th", "Memória"), h("th", "Comando"))),
        h("tbody", r.items.map((p) => h("tr", h("td", String(p.pid)), h("td", p.name), h("td", `${(p.rss / 1048576).toFixed(0)} MB`), h("td.yg-mono", p.cmdline))))) : h("p.yg-dim", "Nenhum processo em execução."),
      actions: [{ label: "Fechar", kind: "ghost" }],
      wide: true,
    });
  }

  bringToFront(nodes) {
    let z = this.nextZ();
    this.mutate(() => nodes.sort((a, b) => (a.z || 0) - (b.z || 0)).forEach((n) => { n.z = z++; }));
  }

  tidy() {
    const nodes = this.selectedNodes().sort((a, b) => a.y - b.y || a.x - b.x);
    if (nodes.length < 2) return;
    const b = this.bounds(nodes);
    const cols = Math.ceil(Math.sqrt(nodes.length));
    this.mutate(() => {
      let x = b.x, y = b.y, rowH = 0;
      nodes.forEach((n, i) => {
        if (i && i % cols === 0) { x = b.x; y += rowH + GRID * 2; rowH = 0; }
        n.x = snap(x); n.y = snap(y);
        x += n.w + GRID * 2; rowH = Math.max(rowH, n.h);
      });
    });
  }

  async deleteSelection() {
    if (!this.doc) return;
    if (this.selConn) {
      const id = this.selConn;
      this.mutate(() => { this.doc.connections = this.doc.connections.filter((c) => c.id !== id); });
      this.selConn = null; this.renderSelbar();
      return;
    }
    const nodes = this.selectedNodes();
    if (!nodes.length) return;
    const unsaved = nodes.filter((n) => n.type === "files" && this.recs.get(n.id)?.view?.hasUnsaved());
    if (unsaved.length && !await confirmDialog({ title: "Arquivos com alterações não salvas", message: "Fechar o nó descarta as edições não salvas no editor.", risk: "high", confirmLabel: "Fechar mesmo assim" })) return;
    const terms = nodes.filter((n) => n.type === "terminal");
    const live = terms.filter((n) => this.state.terminals?.[n.id]?.status === "running");
    if (live.length) {
      const ok = await confirmDialog({ title: live.length > 1 ? `Excluir ${live.length} terminais?` : `Excluir "${live[0].title}"?`, risk: "high", confirmLabel: "Excluir e encerrar",
        message: "O processo em execução (e qualquer agente rodando nele) será encerrado. A conversa do agente continua salva pelo próprio agente." });
      if (!ok) return;
    }
    for (const p of nodes.filter((n) => n.type === "portal")) api.post(`/api/ygg/portals/${p.id}/close`).catch(() => {});
    const ids = new Set(nodes.map((n) => n.id));
    for (const st of nodes.filter((n) => n.type === "stack")) {
      // excluir o fichário devolve as páginas ao canvas (para apagar as notas, abra o fichário e exclua cada uma)
      let dx = 0;
      for (const m of st.members || []) { const nn = this.doc.nodes.find((x) => x.id === m); if (nn) { nn.x = st.x + dx; nn.y = st.y; dx += 40; } }
    }
    this.mutate(() => {
      // membro removido sai do grupo; grupo que fica com menos de dois membros é dissolvida
      for (const b of this.doc.nodes.filter((n) => n.type === "band")) {
        if (!ids.has(b.id)) b.members = (b.members || []).filter((m) => !ids.has(m));
        if ((b.members || []).length < 2) ids.add(b.id);
      }
      this.doc.nodes = this.doc.nodes.filter((n) => !ids.has(n.id));
      this.doc.connections = this.doc.connections.filter((c) => !ids.has(c.a) && !ids.has(c.b));
    });
    this.sel.clear();
    this.renderSelbar();
    for (const t of terms) api.post(`/api/ygg/terminals/${t.id}/forget`).catch(() => {});
  }

  duplicateSelection() {
    const nodes = this.selectedNodes();
    if (!nodes.length) return;
    const copies = nodes.map((n) => {
      const c = JSON.parse(JSON.stringify(n));
      c.id = uid(); c.x += GRID * 2; c.y += GRID * 2; c.z = 0;
      if (c.title) c.title = this.uniqueTitle(c.title.replace(/ \d+$/, ""));
      delete c.resumeCommand;
      return c;
    });
    let z = this.nextZ();
    copies.forEach((c) => { c.z = z++; });
    this.mutate(() => this.doc.nodes.push(...copies));
    this.select(copies.map((c) => c.id));
    const terms = copies.filter((c) => c.type === "terminal");
    if (terms.length) this.flushSave().then(() => terms.forEach((t) => this.recs.get(t.id)?.view.start().catch(toastError)));
  }

  // -- fios -----------------------------------------------------------
  connect(a, b) {
    if (a === b || this.doc.connections.some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a))) return;
    this.mutate(() => this.doc.connections.push({ id: uid(), a, b }));
  }

  anchor(n, tx, ty) {
    const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
    const dx = tx - cx, dy = ty - cy;
    if (!dx && !dy) return { x: cx, y: cy };
    const sx = (n.w / 2) / Math.abs(dx || 1e-9), sy = (n.h / 2) / Math.abs(dy || 1e-9);
    const s = Math.min(sx, sy);
    return { x: cx + dx * s, y: cy + dy * s };
  }

  /** Fio entre dois itens: reto quando um está de frente para o outro; senão, sai pelo lado e dobra no meio do caminho. */
  traco(a, b) {
    const comum = (p, t, q, u) => { const i = Math.max(p, q), f = Math.min(p + t, q + u); return f - i >= GRID ? (i + f) / 2 : null; };
    const x = comum(a.x, a.w, b.x, b.w), y = comum(a.y, a.h, b.y, b.h);
    if (x !== null) { const [c, d] = a.y <= b.y ? [a, b] : [b, a]; return `M${x},${c.y + c.h}V${d.y}`; }
    const [e, d] = a.x <= b.x ? [a, b] : [b, a], x1 = e.x + e.w;
    if (y !== null) return `M${x1},${y}H${d.x}`;
    return `M${x1},${e.y + e.h / 2}H${(x1 + d.x) / 2}V${d.y + d.h / 2}H${d.x}`;
  }

  drawRopes() {
    if (!this.doc) return;
    const ns = "http://www.w3.org/2000/svg";
    const byId = new Map(this.vis().map((n) => [n.id, n]));
    const frag = document.createDocumentFragment();
    for (const c of this.doc.connections) {
      const a = byId.get(c.a), b = byId.get(c.b);
      if (!a || !b) continue;
      const d = this.traco(a, b);
      const g = document.createElementNS(ns, "g");
      g.classList.add("yg-rope");
      g.dataset.id = c.id;
      if (c.id === this.selConn) g.classList.add("selected");
      for (const cls of ["hit", "line"]) {
        const p = document.createElementNS(ns, "path");
        p.setAttribute("d", d); p.classList.add(`yg-rope-${cls}`);
        g.append(p);
      }
      frag.append(g);
    }
    if (this.tempRope) frag.append(this.tempRope);
    this.ropes.replaceChildren(frag);
    if (this.pulsos?.size) this.marcarFios();
  }

  // ===================================================================
  // Interação no canvas
  // ===================================================================
  bindCanvas() {
    const vp = this.viewport;
    vp.addEventListener("wheel", (e) => this.onWheel(e), { passive: false });
    vp.addEventListener("pointerdown", (e) => this.onPointerDown(e));
    vp.addEventListener("contextmenu", (e) => this.onContextMenu(e));
    vp.addEventListener("dblclick", (e) => {
      if (e.target === vp || e.target === this.world) { const p = this.toWorld(e.clientX, e.clientY); this.addNote({ x: p.x, y: p.y }); }
    });
    const ro = new ResizeObserver(() => this.drawMinimap());
    ro.observe(vp);
    this.disposers.push(() => ro.disconnect());
  }

  onWheel(e) {
    if (!this.doc) return;
    const nodeEl = e.target.closest?.(".yg-node");
    if (!e.ctrlKey && !e.metaKey && nodeEl) {
      const id = nodeEl.dataset.id;
      const rec = this.recs.get(id);
      // Terminal ou nota selecionados recebem a rolagem; os demais deixam o canvas rolar.
      if (this.sel.has(id) && rec && e.target.closest(".yg-nb")) return;
    }
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022));
      this.zoomAt(this.cam.zoom * f, e.clientX, e.clientY);
    } else {
      const k = e.deltaMode === 1 ? 32 : 1;
      this.cam.x -= (e.shiftKey ? e.deltaY : e.deltaX) * k;
      this.cam.y -= (e.shiftKey ? 0 : e.deltaY) * k;
      this.applyCamera(false);
    }
  }

  onPointerDown(e) {
    if (!this.doc) return;
    this.closeMenu();
    const t = e.target;
    if (this.tool === "draw" && e.button === 0 && !this.spaceDown) { e.preventDefault(); this.blurAll(); this.pen.begin(e); return; }
    const nodeEl = t.closest(".yg-node");
    const rec = nodeEl && this.recs.get(nodeEl.dataset.id);
    // Pan: botão do meio, espaço+arrastar.
    if (e.button === 1 || (e.button === 0 && this.spaceDown)) { e.preventDefault(); this.dragPan(e); return; }
    if (e.button !== 0) return;
    if (t.closest(".yg-rh") && rec) { e.preventDefault(); this.dragResize(e, rec, t.closest(".yg-rh").dataset.dir); return; }
    if (t.closest(".yg-port") && rec) { e.preventDefault(); this.dragConnect(e, rec); return; }
    const rope = t.closest(".yg-rope");
    if (rope) { this.sel.clear(); this.selConn = rope.dataset.id; this.paintSelection(); return; }
    const bandEl = t.closest(".yg-band");
    if (bandEl && t.closest(".yg-band-head") && !t.closest("input")) {
      const id = bandEl.dataset.id;
      if (e.shiftKey) this.toggleSelect(id); else if (!this.sel.has(id)) this.select([id]);
      e.preventDefault(); this.blurAll(); this.dragMove(e);
      return;
    }
    if (rec) {
      const n = rec.node;
      const onHead = t.closest(".yg-nh") && !t.closest("button, input");
      const textHandle = (n.type === "text" && !rec.view.isEditing()) || n.type === "drawing";
      if (e.shiftKey) { this.toggleSelect(n.id); if (!onHead && !textHandle) return; }
      else if (!this.sel.has(n.id)) this.select([n.id]);
      if (onHead || textHandle) { e.preventDefault(); this.blurAll(); this.dragMove(e); }
      return;
    }
    // Fundo do canvas
    this.blurAll();
    this.viewport.focus({ preventScroll: true });
    if (this.tool === "note" || this.tool === "text") {
      const p = this.toWorld(e.clientX, e.clientY);
      if (this.tool === "note") this.addNote({ x: p.x, y: p.y }); else this.addText({ x: p.x, y: p.y });
      return;
    }
    this.dragMarquee(e);
  }

  blurAll() {
    const a = document.activeElement;
    if (a && this.root.contains(a) && a !== this.viewport) a.blur?.();
  }

  track(e, onMove, onUp) {
    const id = e.pointerId;
    const move = (ev) => { if (ev.pointerId === id) onMove(ev); };
    const up = (ev) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      this.root.classList.remove("yg-dragging");
      onUp?.(ev);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    this.root.classList.add("yg-dragging");
  }

  dragPan(e) {
    const sx = e.clientX, sy = e.clientY, cx = this.cam.x, cy = this.cam.y;
    this.viewport.classList.add("panning");
    this.track(e, (ev) => { this.cam.x = cx + ev.clientX - sx; this.cam.y = cy + ev.clientY - sy; this.applyCamera(false); },
      () => this.viewport.classList.remove("panning"));
  }

  dragMove(e) {
    const ids = new Set(this.sel);
    for (const n of this.selectedNodes()) if (n.type === "band") (n.members || []).forEach((m) => ids.add(m));
    const nodes = this.doc.nodes.filter((n) => ids.has(n.id) && !n.locked && n.type !== "band");
    if (!nodes.length) return;
    const before = this.snapshot();
    const start = nodes.map((n) => ({ n, x: n.x, y: n.y }));
    const sx = e.clientX, sy = e.clientY;
    let moved = false;
    this.track(e, (ev) => {
      const dx = (ev.clientX - sx) / this.cam.zoom, dy = (ev.clientY - sy) / this.cam.zoom;
      if (!moved && Math.hypot(dx, dy) * this.cam.zoom < 3) return;
      moved = true;
      for (const s of start) {
        s.n.x = snap(s.x + dx, !ev.altKey); s.n.y = snap(s.y + dy, !ev.altKey);
        this.placeNode(this.recs.get(s.n.id));
      }
      this.placeBands();
      this.drawRopes();
    }, (ev) => {
      if (!moved) return;
      this.pushUndo(before);
      this.drawMinimap();
      this.markDirty();
      if (nodes.length === 1 && nodes[0].type === "note") {
        const el = document.elementsFromPoint(ev.clientX, ev.clientY).find((x) => x.classList?.contains("yg-node--stack"));
        const stack = el && this.doc.nodes.find((x) => x.id === el.dataset.id);
        if (stack) this.stackAdd(stack, nodes[0]);
      }
    });
  }

  dragResize(e, rec, dir) {
    const n = rec.node;
    if (n.locked) return;
    if (!this.sel.has(n.id)) this.select([n.id]);
    const before = this.snapshot();
    const s = { x: n.x, y: n.y, w: n.w, h: n.h };
    const [mw, mh] = MIN[n.type] || [80, 60];
    const sx = e.clientX, sy = e.clientY;
    this.track(e, (ev) => {
      const dx = (ev.clientX - sx) / this.cam.zoom, dy = (ev.clientY - sy) / this.cam.zoom;
      const sn = !ev.altKey;
      if (dir.includes("e")) n.w = Math.max(mw, snap(s.w + dx, sn));
      if (dir.includes("s")) n.h = Math.max(mh, snap(s.h + dy, sn));
      if (dir.includes("w")) { const w = Math.max(mw, snap(s.w - dx, sn)); n.x = s.x + s.w - w; n.w = w; }
      if (dir.includes("n")) { const hh = Math.max(mh, snap(s.h - dy, sn)); n.y = s.y + s.h - hh; n.h = hh; }
      this.placeNode(rec);
      this.placeBands();
      this.drawRopes();
    }, () => { this.pushUndo(before); this.drawMinimap(); this.markDirty(); });
  }

  dragConnect(e, rec) {
    const ns = "http://www.w3.org/2000/svg";
    const n = rec.node;
    this.tempRope = document.createElementNS(ns, "path");
    this.tempRope.classList.add("yg-rope-temp");
    let target = null;
    this.track(e, (ev) => {
      const p = this.toWorld(ev.clientX, ev.clientY);
      const el = document.elementsFromPoint(ev.clientX, ev.clientY).find((x) => x.classList?.contains("yg-node") && x.dataset.id !== n.id);
      for (const r of this.recs.values()) r.el.classList.toggle("drop-target", r.el === el);
      target = el ? this.recs.get(el.dataset.id) : null;
      const end = target ? { x: target.node.x + target.node.w / 2, y: target.node.y + target.node.h / 2 } : p;
      const a = this.anchor(n, end.x, end.y);
      const b = target ? this.anchor(target.node, a.x, a.y) : p;
      this.tempRope.setAttribute("d", `M${a.x},${a.y}L${b.x},${b.y}`);
      this.drawRopes();
    }, () => {
      for (const r of this.recs.values()) r.el.classList.remove("drop-target");
      this.tempRope = null;
      if (target) this.connect(n.id, target.node.id); else this.drawRopes();
    });
  }

  dragMarquee(e) {
    const r = this.viewport.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    const base = e.shiftKey ? new Set(this.sel) : new Set();
    if (!e.shiftKey) this.clearSelection();
    let active = false;
    this.track(e, (ev) => {
      const x1 = Math.min(sx, ev.clientX), y1 = Math.min(sy, ev.clientY), x2 = Math.max(sx, ev.clientX), y2 = Math.max(sy, ev.clientY);
      if (!active && x2 - x1 + y2 - y1 < 4) return;
      active = true;
      Object.assign(this.marquee.style, { left: `${x1 - r.left}px`, top: `${y1 - r.top}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px` });
      this.marquee.hidden = false;
      const a = this.toWorld(x1, y1), b = this.toWorld(x2, y2);
      this.sel = new Set(base);
      for (const n of this.vis()) if (n.type !== "band" && n.x < b.x && n.x + n.w > a.x && n.y < b.y && n.y + n.h > a.y) this.sel.add(n.id);
      this.paintSelection();
    }, () => { this.marquee.hidden = true; });
  }

  // -- menus -----------------------------------------------------------
  terminalMenu() {
    const agents = this.state.presets.filter((p) => p.agent);
    const shells = this.state.presets.filter((p) => !p.agent);
    const item = (p) => ({ label: p.name, disabled: !p.available, hint: p.available ? "" : "não instalado", onClick: () => this.addTerminal(p) });
    this.menu([{ header: "Agentes" }, ...agents.map(item), "-", { header: "Terminais" }, ...shells.map(item),
      { label: "Com um comando…", onClick: () => this.customTerminalDialog() }], 0, 0, this.toolBtns.terminal);
  }

  customTerminalDialog() {
    const cmd = h("input.yg-input", { placeholder: "Ex.: npm run dev", spellcheck: "false" });
    const name = h("input.yg-input", { placeholder: "Nome (opcional)" });
    openModal({
      title: "Terminal com comando",
      body: h("div.yg-form", h("label", "Comando (roda num PowerShell que continua aberto)", cmd), h("label", "Nome", name)),
      actions: [{ label: "Cancelar", kind: "ghost" }, { label: "Abrir", kind: "primary", onClick: () => {
        if (!cmd.value.trim()) return false;
        this.addTerminal({ id: "powershell", name: name.value.trim() || cmd.value.trim().split(" ")[0], icon: "terminal", command: cmd.value.trim(), available: true });
      } }],
    });
    setTimeout(() => cmd.focus(), 30);
  }

  onContextMenu(e) {
    if (!this.doc) return;
    if (e.target.closest(".xterm") || e.target.closest(".cm-editor")) return; // menu nativo de copiar/colar
    e.preventDefault();
    const nodeEl = e.target.closest(".yg-node");
    const rope = e.target.closest(".yg-rope");
    const bandEl = !nodeEl && e.target.closest(".yg-band-head") ? e.target.closest(".yg-band") : null;
    if (bandEl) {
      const id = bandEl.dataset.id;
      this.select([id]);
      this.menu(this.acoes(this.selectedNodes()), e.clientX, e.clientY);
      return;
    }
    if (rope) {
      this.selConn = rope.dataset.id; this.sel.clear(); this.paintSelection();
      this.menu([{ label: "Cortar fio", danger: true, hint: "Delete", onClick: () => this.deleteSelection() }], e.clientX, e.clientY);
      return;
    }
    if (nodeEl) {
      const rec = this.recs.get(nodeEl.dataset.id);
      if (!this.sel.has(rec.node.id)) this.select([rec.node.id]);
      this.menu(this.acoes(this.selectedNodes(), e.clientX, e.clientY), e.clientX, e.clientY);
      return;
    }
    const p = this.toWorld(e.clientX, e.clientY);
    const avail = this.state.presets.filter((x) => x.available);
    this.menu([
      { header: "Novo aqui" },
      ...avail.map((x) => ({ label: x.name, onClick: () => this.addTerminal(x, p) })),
      "-",
      { label: "Nota", hint: "N", onClick: () => this.addNote(p) },
      { label: "Texto", hint: "A", onClick: () => this.addText(p) },
      { label: "Arquivos", hint: "F", onClick: () => this.addFiles(p) },
      { label: "Navegador", hint: "P", onClick: () => this.addPortal(p) },
      { label: "Desenho", hint: "D", onClick: () => this.setTool("draw") },
      { label: "Nova frente…", onClick: () => newFloorDialog(this) },
      "-",
      { label: "Selecionar tudo", hint: "Ctrl+A", onClick: () => this.select(this.vis().map((n) => n.id)) },
      { label: "Ver tudo", hint: "Shift+1", onClick: () => this.fitAll() },
      { label: "Desfazer", hint: "Ctrl+Z", disabled: !this.undoStack.length, onClick: () => this.undo() },
    ], e.clientX, e.clientY);
  }

  /** Menu em (x, y), ou logo acima de `sobre` (um botão da linha de baixo). */
  menu(items, x, y, sobre) {
    this.closeMenu();
    items = items.filter(Boolean);
    const marcas = items.some((it) => it.atual);
    const m = h(`div.yg-menu${marcas ? ".com-marca" : ""}`, { role: "menu", tabindex: "-1" });
    for (const it of items) {
      if (it === "-") { m.append(h("div.yg-menu-sep")); continue; }
      if (it.header) { m.append(h("div.yg-menu-head", it.header)); continue; }
      if (it.swatches) {
        m.append(h("div.yg-menu-row", h("span", it.label), h("span.yg-menu-swatches", it.swatches.map(([c, nome, k]) => h("button.yg-swatch", { type: "button", style: { background: c }, "aria-pressed": String(k === it.current), title: nome, "aria-label": nome, onclick: () => { this.closeMenu(); it.onPick(k); } })))));
        continue;
      }
      if (it.passo) {
        const v = h("output", String(it.valor())), bt = (sinal, nome, d) => h("button", { type: "button", "aria-label": nome, title: nome, onclick: () => { it.passo(d); v.textContent = it.valor(); } }, sinal);
        m.append(h("div.yg-menu-row", h("span", it.label), h("span.yg-menu-passo", bt("−", "Diminuir a letra", -1), v, bt("+", "Aumentar a letra", 1))));
        continue;
      }
      m.append(h(`button.yg-menu-item${it.danger ? ".danger" : ""}`, { type: "button", role: "menuitem", disabled: it.disabled, "aria-current": it.atual ? "true" : null, onclick: () => { this.closeMenu(); it.onClick?.(); } },
        h("span", it.label), it.hint ? h("span.yg-menu-hint", it.hint) : null));
    }
    document.body.append(m);
    const mr = m.getBoundingClientRect(), r = sobre?.getBoundingClientRect();
    if (r) { x = r.left; y = r.top - mr.height - 10; }
    m.style.left = `${Math.max(8, Math.min(x, innerWidth - mr.width - 8))}px`;
    m.style.top = `${Math.max(8, Math.min(y, innerHeight - mr.height - 8))}px`;
    this.menuEl = m;
    const away = (ev) => { if (!m.contains(ev.target)) this.closeMenu(); };
    setTimeout(() => document.addEventListener("pointerdown", away, true), 0);
    this.menuAway = away;
    // O foco fica no menu, não no primeiro item: um Enter perdido nunca executa uma ação (como iniciar um agente).
    m.focus({ preventScroll: true });
    m.addEventListener("keydown", (ev) => {
      const btns = [...m.querySelectorAll("button:not([disabled])")];
      const i = btns.indexOf(document.activeElement);
      ev.stopPropagation();
      if (ev.key === "Escape" || (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey)) { this.closeMenu(); return; }
      if (ev.key === "Enter" && i < 0) { ev.preventDefault(); return; }
      if (ev.key === "ArrowDown") { ev.preventDefault(); btns[(i + 1) % btns.length]?.focus(); }
      if (ev.key === "ArrowUp") { ev.preventDefault(); btns[(i - 1 + btns.length) % btns.length]?.focus(); }
    });
  }

  closeMenu() {
    this.menuEl?.remove();
    this.menuEl = null;
    if (this.menuAway) document.removeEventListener("pointerdown", this.menuAway, true);
    this.menuAway = null;
  }

  // -- teclado ---------------------------------------------------------
  bindKeys() {
    const down = (e) => {
      if (document.querySelector("dialog[open]")) return;
      const mod = e.ctrlKey || e.metaKey;
      // Zoom vale até com o terminal focado (o terminal repassa esses atalhos).
      if (mod && (e.key === "=" || e.key === "+")) { e.preventDefault(); this.zoomBy(1.2); return; }
      if (mod && e.key === "-") { e.preventDefault(); this.zoomBy(1 / 1.2); return; }
      if (mod && e.key === "0") { e.preventDefault(); this.zoomTo(1); return; }
      if (mod && e.shiftKey && (e.key === "P" || e.key === "p")) { e.preventDefault(); commandPalette(this); return; }
      if (isTyping(e.target)) return;
      if (mod && (e.key === "k" || e.key === "K")) { e.preventDefault(); commandPalette(this); return; }
      if ([" ", "Enter"].includes(e.key) && e.target.closest?.("button, [role=tab]")) return; // quem está com o foco responde
      if (e.key === " ") { this.spaceDown = true; this.viewport.classList.add("space"); e.preventDefault(); return; }
      const k = e.key.toLowerCase();
      if (!mod && k === "r") { e.preventDefault(); this.buscarProjeto(); return; }
      if (!this.doc) return;
      if (mod && k === "z" && !e.shiftKey) { e.preventDefault(); this.undo(); return; }
      if ((mod && k === "z" && e.shiftKey) || (mod && k === "y")) { e.preventDefault(); this.redo(); return; }
      if (mod && k === "a") { e.preventDefault(); this.select(this.vis().map((n) => n.id)); return; }
      if (mod && k === "d") { e.preventDefault(); this.duplicateSelection(); return; }
      if (mod) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); this.deleteSelection(); return; }
      if (e.key === "Escape") { this.closeMenu(); this.pen?.commit(); this.setTool("select"); this.clearSelection(); return; }
      if (e.key === "F2") { const n = this.selectedNodes()[0]; const rec = n && this.recs.get(n.id); if (rec?.titleEl) { e.preventDefault(); this.renameNodeInline(rec); } return; }
      if (e.key === "Enter") {
        const n = this.selectedNodes()[0]; const rec = n && this.recs.get(n.id);
        if (!rec) return;
        e.preventDefault();
        if (n.type === "note") { rec.view.setPreview(false); this.paintHeader(rec); } else rec.view?.focus();
        return;
      }
      if (e.shiftKey && e.code === "Digit1") { e.preventDefault(); this.fitAll(); return; }
      if (e.shiftKey && e.code === "Digit2") { e.preventDefault(); this.fitSelection(); return; }
      if (e.key.startsWith("Arrow") && this.sel.size) {
        e.preventDefault();
        const step = e.shiftKey ? GRID : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        this.mutate(() => this.selectedNodes().filter((n) => !n.locked).forEach((n) => { n.x += dx; n.y += dy; }));
        return;
      }
      if (k === "v") this.setTool("select");
      else if (k === "n") this.setTool("note");
      else if (k === "a") this.setTool("text");
      else if (k === "t") this.terminalMenu();
      else if (k === "f") this.addFiles();
      else if (k === "p") this.addPortal();
      else if (k === "d") this.setTool("draw");
    };
    const up = (e) => { if (e.key === " ") { this.spaceDown = false; this.viewport.classList.remove("space"); } };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    this.disposers.push(() => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); });
  }

  // -- minimapa --------------------------------------------------------
  bindMinimap() {
    const go = (e) => {
      if (!this.mm) return;
      const r = this.minimap.getBoundingClientRect();
      const wx = this.mm.x + (e.clientX - r.left) / this.mm.s, wy = this.mm.y + (e.clientY - r.top) / this.mm.s;
      this.cam.x = this.viewport.clientWidth / 2 - wx * this.cam.zoom;
      this.cam.y = this.viewport.clientHeight / 2 - wy * this.cam.zoom;
      this.applyCamera();
    };
    this.minimap.addEventListener("pointerdown", (e) => { e.preventDefault(); go(e); this.track(e, go); });
  }

  drawMinimap() {
    const cv = this.minimap;
    if (cv.hidden || !this.doc) return;
    const ctx = cv.getContext("2d");
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    const vw = this.viewport.clientWidth / this.cam.zoom, vh = this.viewport.clientHeight / this.cam.zoom;
    const view = { x: -this.cam.x / this.cam.zoom, y: -this.cam.y / this.cam.zoom, w: vw, h: vh };
    const b = this.bounds([...this.vis().filter((x) => x.type !== "band"), view]);
    const pad = 40;
    const s = Math.min(W / (b.w + pad * 2), H / (b.h + pad * 2));
    const ox = b.x - pad - (W / s - b.w - pad * 2) / 2, oy = b.y - pad - (H / s - b.h - pad * 2) / 2;
    this.mm = { x: ox, y: oy, s };
    const css = getComputedStyle(this.root), cor = (v) => css.getPropertyValue(v).trim(), meu = tinta(this.doc.id);
    for (const n of this.vis().filter((x) => x.type !== "band")) {
      ctx.fillStyle = n.type === "terminal" ? (this.recs.get(n.id)?.el.classList.contains("attention") ? cor("--chama") : meu) : n.type === "note" || n.type === "stack" ? NOTE_COLORS[n.color] || NOTE_COLORS.yellow : cor("--line-strong");
      ctx.fillRect((n.x - ox) * s, (n.y - oy) * s, Math.max(3, n.w * s), Math.max(3, n.h * s));
    }
    ctx.strokeStyle = cor("--text");
    ctx.lineWidth = 1.5;
    ctx.strokeRect((view.x - ox) * s + 0.5, (view.y - oy) * s + 0.5, view.w * s, view.h * s);
  }

  // ===================================================================
  async refreshPlan(force = false) {
    try { this.plan = await api.get(`/api/ygg/usage/plan${force ? "?refresh=true" : ""}`); } catch { this.plan = null; }
    this.pintarUso();
  }

  /** O número só aparece quando o plano está perto do fim. */
  pintarUso() {
    const acc = this.plan?.items?.find((a) => a.available), pct = Math.max(0, ...(acc?.windows || []).filter((w) => ["five_hour", "seven_day"].includes(w.id)).map((w) => w.usedPercent || 0));
    this.btUso.textContent = pct > 80 ? `Uso ${Math.round(pct)}%` : "Uso";
    this.btUso.title = acc ? `Plano do Claude: ${Math.round(pct)}% usado` : "Uso e contas de IA";
  }

  usagePopover(x, y) {
    const items = [{ header: "Plano do Claude" }];
    const when = (iso) => { try { return new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
    const contas = this.plan?.items || [], de = (a, t) => (contas.length > 1 ? `${a.account}: ${t}` : t);
    for (const a of contas) {
      if (!a.available) { items.push({ label: de(a, a.error || "indisponível"), disabled: true }); continue; }
      for (const w of [...a.windows, ...(a.models || [])]) items.push({ label: de(a, `${w.label}, ${w.usedPercent}%`), hint: `renova ${when(w.resetsAt)}`, disabled: true });
    }
    if (!contas.length) items.push({ label: "Sem informação do plano", disabled: true });
    items.push("-", { label: "Atualizar agora", onClick: () => this.refreshPlan(true) },
      { label: "Uso detalhado e contas…", onClick: () => usageDialog(this) });
    this.menu(items, x, y);
  }

  destroy() {
    this.fechado = true;
    clearInterval(this.planTimer);
    clearTimeout(this.pollTimer);
    this.pen?.commit();
    this.flushSave();
    this.closeMenu();
    for (const d of this.disposers) d();
    for (const rec of this.recs.values()) rec.view?.dispose();
    this.recs.clear();
    document.body.classList.remove("yg-on");
  }
}
