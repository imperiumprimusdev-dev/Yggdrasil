// Vista "Jarvis": cada agente é uma bolinha de luz e todos se ligam a todos, em volta de um núcleo. Fundo sempre preto.
// É a exceção à regra de não usar neon: aqui o brilho é a linguagem da vista e diz o estado de cada agente.
import * as THREE from "../../vendor/three.module.min.js";
import { aparencia, semMovimento } from "../aparencia.js";
import { camadaFundo, controleFundo, JARVIS } from "../fundo.js";
import { contraste, mistura } from "../paleta.js";
import { h } from "../ui.js";

let imagemDe = () => null; import("../imagens.js").then((m) => { imagemDe = m.imagemDe; window.dispatchEvent(new Event("yggdrasil-imagens")); }).catch(() => {});

const V3 = THREE.Vector3, V = (x, y, z) => new V3(x, y, z), lim = (v, a, b) => Math.max(a, Math.min(b, v));
const NOMES = { trabalhando: "Trabalhando", conversando: "Conversando", reuniao: "Em reunião", precisa: "Precisa de você", concluiu: "Terminou", papo: "De papo", comprando: "Na loja", livre: "Livre", dormindo: "Dormindo" };
/** Tamanho e força da luz em cada estado. */
const JEITO = { trabalhando: [1.15, 1], conversando: [1.1, 1], reuniao: [1.1, 0.95], precisa: [1.45, 1], concluiu: [1, 0.9], papo: [0.85, 0.62], comprando: [0.85, 0.62], livre: [0.85, 0.62], dormindo: [0.6, 0.3] };
const ATIVO = new Set(["trabalhando", "conversando", "reuniao"]);
const AZUL = "#35C8FF", AMBAR = "#FFB02E", NEONS = ["#35C8FF", "#4DFFB8", "#B58CFF", "#FF6FB5", "#7C9BFF", "#C6FF5E", "#E6F1FF", "#5CF2F2"];
const CORES = [[AZUL, "Azul"], ["#4DFFB8", "Verde"], ["#B58CFF", "Violeta"], ["#FF6FB5", "Rosa"], ["#E6F1FF", "Branco"]], CHAVE = "yggdrasil.jarvis.cor";
/** Cor guardada: um #RRGGBB ou "projeto". Qualquer outra coisa vira o azul. */
const corValida = (c) => (c === "projeto" || /^#[0-9a-f]{6}$/i.test(c || "") ? c : AZUL), corGuardada = () => { try { return corValida(localStorage.getItem(CHAVE)); } catch { return AZUL; } };
/** Clareia uma cor escura demais até ela aparecer no preto. */
const visivel = (c) => { for (let k = 0; k < 1; k += 0.05) { const m = mistura(c, "#FFFFFF", k); if (contraste(m, "#000000") >= 5) return m; } return "#FFFFFF"; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const sorteio = (txt) => { let s = 2166136261; for (const c of String(txt)) s = Math.imul(s ^ c.codePointAt(0), 16777619); return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const espiral = (i, n) => { const y = n < 2 ? 0 : 1 - 2 * (i + 0.5) / n, a = i * 2.39996323, r = Math.sqrt(1 - y * y); return V(Math.cos(a) * r, y, Math.sin(a) * r); };

const LONGE = "float longe(float z) { return mix(1.0, 0.3, smoothstep(uDist - 1.1, uDist + 1.1, z)); }";
const opcoes = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending };

/** Lugar de cada agente: um grupo por projeto na superfície de uma esfera, do tamanho da equipe. */
function arrumar(grupos) {
  const pos = new Map(), total = grupos.reduce((s, g) => s + g.length, 0), n = grupos.length;
  const raio = grupos.map((g) => lim(2.1 * Math.sqrt(g.length / Math.max(6, total)), 0.2, 0.95)), c = grupos.map((_, i) => espiral(i, n));
  // Afasta grupos vizinhos na proporção do tamanho, sempre na esfera.
  for (let v = 0; v < 160; v++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = c[i].clone().sub(c[j]), l = d.length() || 0.01, falta = (raio[i] + raio[j]) * 0.95 - l; if (falta > 0) { d.multiplyScalar(falta * 0.18 / l); c[i].add(d).normalize(); c[j].sub(d).normalize(); } }
  grupos.forEach((g, k) => {
    const o = c[k], u = Math.abs(o.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), a = V(0, 0, 0).crossVectors(u, o).normalize(), b = V(0, 0, 0).crossVectors(o, a), r = sorteio(`grupo${g[0]}`);
    g.forEach((id, i) => { const t = g.length < 2 ? 0 : raio[k] * 0.82 * Math.sqrt((i + 0.35) / g.length), q = i * 2.39996323 + r() * 0.35; pos.set(id, o.clone().addScaledVector(a, Math.cos(q) * t).addScaledVector(b, Math.sin(q) * t).normalize().multiplyScalar(0.93 + r() * 0.2)); });
  });
  return { pos, centros: c };
}

export class Vista {
  constructor(el, op) {
    this.el = el; this.op = op; this.ag = []; this.por = new Map(); this.proj = []; this.ids = []; this.pares = []; this.falas = new Map(); this.festas = new Map(); this.sobre = null; this.escolhido = null; this.raf = 0; this.ultimo = 0; this.tempo = 0; this.cor = corGuardada(); this.fim = new AbortController();
    this.caixa = document.createElement("div"); this.caixa.className = "vt-jarvis"; el.append(this.caixa);
    try { this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); } catch { this.caixa.innerHTML = '<p class="vt-jarvis-aviso">Este computador não conseguiu abrir o desenho em 3D. Escolha outra vista.</p>'; return; }
    this.r.setClearColor(0x000000, 1); this.r.domElement.setAttribute("role", "img"); this.r.domElement.setAttribute("aria-label", "Rede de pontos de luz em que cada ponto é um agente");
    this.nomes = document.createElement("div"); this.nomes.className = "vt-jarvis-nomes"; this.placar = document.createElement("div"); this.placar.className = "vt-jarvis-placar"; this.caixa.append(this.r.domElement, this.nomes, this.placar);
    this.cena = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(34, 1, 0.1, 40); this.v = { yaw: 0.5, inc: 0.24, dist: 5, alvo: V(0, 0, 0) }; this.q = { yaw: 0.5, inc: 0.24, dist: 5, alvo: V(0, 0, 0) }; this.solta = true;
    this.u = { uT: { value: 0 }, uDist: { value: 5 }, uEsc: { value: 1 }, uAtivo: { value: 0 }, uCor: { value: new V3(...rgb(AZUL)) } };
    this.foto = camadaFundo(JARVIS, (tem) => this.caixa.classList.toggle("com-foto", tem)); this.caixa.prepend(this.foto.el);
    this.montar(); this.ouvir(); this.medir(); this.pousar();
  }

  /* ---------- desenho ---------- */
  montar() {
    const u = this.u, S = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ ...opcoes, uniforms: u, vertexShader, fragmentShader });
    this.matNo = S(`attribute vec3 cor; attribute vec4 dado; attribute float fase; uniform float uT, uDist, uEsc; varying vec3 vCor; varying vec4 vDado; varying float vF, vPx; ${LONGE}
      void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vCor = cor; vDado = dado; float r = dado.z > 0.5 && dado.z < 1.5 ? 1.0 + 0.1 * sin(uT * 2.4 + fase) : 1.0; vF = longe(-p.z); vPx = max(16.0, dado.x * r * uEsc / -p.z); gl_PointSize = vPx; gl_Position = projectionMatrix * p; }`,
    `uniform float uT; varying vec3 vCor; varying vec4 vDado; varying float vF, vPx;
      float aro(float d, float r, float l) { float a = 1.5 / vPx; return smoothstep(l + a, l, abs(d - r)); }
      void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; q.y = -q.y; float d = length(q), a = atan(q.y, q.x); if (d > 1.0) discard;
        float bola = smoothstep(0.2 + 3.0 / vPx, 0.2 - 1.0 / vPx, d), miolo = exp(-pow(length(q - vec2(-0.045, 0.055)) / 0.1, 2.0));
        vec3 c = vCor * bola * 0.85 + vec3(1.0) * miolo * 0.75 * bola + vCor * (pow(1.0 - d, 3.2) * 0.62 + exp(-d * d * 22.0) * 0.35);
        if (vDado.z > 0.5 && vDado.z < 1.5) { float g = step(0.35, fract((a / 6.28318 + uT * 0.22) * 3.0)); c += vCor * aro(d, 0.4, 0.012) * g; }
        if (vDado.z > 1.5) { float k = fract(uT * 0.55); c += vCor * (aro(d, 0.42, 0.018) + aro(d, 0.42 + k * 0.5, 0.012) * (1.0 - k)); }
        if (vDado.w > 0.5) c += vec3(0.9) * aro(d, 0.56, 0.01);
        gl_FragColor = vec4(c * vDado.y * vF, 1.0); }`);
    this.matFio = S(`attribute vec4 cor; uniform float uDist; varying vec3 vC; ${LONGE} void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vC = cor.rgb * cor.a * longe(-p.z); gl_Position = projectionMatrix * p; }`, "varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }");
    // Conversa: um arco feito de pontos, com um clarão que vai de quem fala a quem ouve.
    this.matArco = S(`attribute vec3 cor; attribute vec3 onda; uniform float uT, uDist, uEsc; varying vec3 vC; ${LONGE}
      void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); float t = fract(uT * 0.42 + onda.y), d = abs(onda.x - t); d = min(d, 1.0 - d); float k = onda.z * exp(-d * d * 900.0); vC = cor * (0.42 + 0.75 * k) * longe(-p.z); gl_PointSize = max(2.0, (0.015 + 0.03 * k) * uEsc / -p.z); gl_Position = projectionMatrix * p; }`,
    "varying vec3 vC; void main() { float d = length(gl_PointCoord * 2.0 - 1.0); if (d > 1.0) discard; gl_FragColor = vec4(vC * (1.0 - d * d), 1.0); }");
    this.matNucleo = S(`attribute float brilho; uniform float uDist, uEsc, uAtivo; varying float vK; ${LONGE} void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vK = brilho * (0.4 + 0.6 * uAtivo) * mix(1.0, 0.35, smoothstep(uDist - 0.3, uDist + 0.3, -p.z)); gl_PointSize = max(1.6, 0.013 * uEsc / -p.z); gl_Position = projectionMatrix * p; }`,
    "uniform vec3 uCor; varying float vK; void main() { float d = length(gl_PointCoord * 2.0 - 1.0); if (d > 1.0) discard; gl_FragColor = vec4(uCor * vK * (1.0 - d * d), 1.0); }");
    const G = (o) => { const g = new THREE.BufferGeometry(); for (const [k, [a, n]] of Object.entries(o)) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); return g; }; this.G = G;
    const p = [], b = [], r = sorteio("nucleo"); for (let i = 0; i < 1500; i++) { const e = espiral(i, 1500).multiplyScalar(0.25 + (r() < 0.12 ? r() * 0.05 : 0)); p.push(e.x, e.y, e.z); b.push(0.25 + r() ** 3 * 0.75); }
    this.nucleo = new THREE.Points(G({ position: [p, 3], brilho: [b, 1] }), this.matNucleo);
    // Aros do núcleo, com marcas de medida e falhas.
    const aro = (raio, passos, falhas, marca) => { const q = [], c = [], cor = [...rgb(AZUL), 0.85]; for (let i = 0; i < passos; i++) { const a = i / passos * 6.28318, z = (i + 1) / passos * 6.28318; if ((i / passos * falhas) % 1 < 0.8) { q.push(Math.cos(a) * raio, 0, Math.sin(a) * raio, Math.cos(z) * raio, 0, Math.sin(z) * raio); c.push(...cor, ...cor); } if (marca && i % marca === 0) { const m = raio * (i % (marca * 5) ? 1.035 : 1.07); q.push(Math.cos(a) * raio, 0, Math.sin(a) * raio, Math.cos(a) * m, 0, Math.sin(a) * m); c.push(...cor, ...cor); } } return new THREE.LineSegments(G({ position: [q, 3], cor: [c, 4] }), this.matFio); };
    this.aros = [aro(0.36, 240, 3, 4), aro(0.43, 160, 5, 0), aro(0.5, 240, 2, 8)]; this.aros[0].rotation.set(0.25, 0, 0.1); this.aros[1].rotation.set(1.15, 0, 0.5); this.aros[2].rotation.set(-0.5, 0, -0.35);
    this.todos = new THREE.LineSegments(new THREE.BufferGeometry(), this.matFio); this.meus = new THREE.LineSegments(new THREE.BufferGeometry(), this.matFio); this.arcos = new THREE.Points(new THREE.BufferGeometry(), this.matArco); this.nos = new THREE.Points(new THREE.BufferGeometry(), this.matNo);
    for (const o of [this.todos, this.meus, this.nucleo, ...this.aros, this.arcos, this.nos]) { o.frustumCulled = false; this.cena.add(o); } this.meus.visible = false; this.pintarNucleo();
  }
  trocar(o, dados) { o.geometry.dispose(); o.geometry = this.G(dados); o.visible = dados.position[0].length > 0; }
  corDe(a) { return a.estado === "precisa" ? AMBAR : this.corProjeto(a.espaco.id); }
  get base() { return this.cor === "projeto" ? AZUL : visivel(this.cor); }
  corProjeto(id) { return this.cor === "projeto" ? NEONS[Math.max(0, this.ids.indexOf(id)) % NEONS.length] : this.base; }
  pintarNucleo() { const c = rgb(this.base); this.u.uCor.value.set(...c); for (const o of this.aros) { const a = o.geometry.attributes.cor; for (let i = 0; i < a.count; i++) a.setXYZ(i, ...c); a.needsUpdate = true; } this.caixa.style.setProperty("--cor", this.base); }
  mudarCor(c) { this.cor = corValida(c); try { localStorage.setItem(CHAVE, this.cor); } catch { /* vale só agora */ } if (!this.r) return; this.pintarNucleo(); this.tecer(); this.acender(); this.conversas(true); this.ligarSobre(); this.etiquetas(); }
  /** Todos com todos, bem de leve; dentro do projeto a ligação é mais forte. */
  tecer() {
    const p = [], c = [], n = this.ag.length, fraco = lim(4.2 / Math.max(1, n), 0.045, 0.22);
    for (let i = 0; i < n; i++) { const a = this.ag[i], ca = rgb(this.corProjeto(a.espaco.id)); p.push(0, 0, 0, a.p.x, a.p.y, a.p.z); c.push(...ca, 0, ...ca, 0.13);
      for (let j = i + 1; j < n; j++) { const b = this.ag[j], cb = rgb(this.corProjeto(b.espaco.id)), f = a.espaco.id === b.espaco.id ? 0.32 : fraco; p.push(a.p.x, a.p.y, a.p.z, b.p.x, b.p.y, b.p.z); c.push(...ca, f, ...cb, f); } }
    this.trocar(this.todos, { position: [p, 3], cor: [c, 4] });
  }
  /** Quem está sob o mouse ou escolhido mostra as próprias ligações com todos. */
  ligarSobre() {
    const a = this.sobre || this.por.get(this.escolhido), p = [], c = []; if (a) for (const b of this.ag) if (b !== a) { const k = rgb(this.corProjeto(a.espaco.id)); p.push(a.p.x, a.p.y, a.p.z, b.p.x, b.p.y, b.p.z); c.push(...k, 0.6, ...k, 0.22); }
    this.trocar(this.meus, { position: [p, 3], cor: [c, 4] });
  }
  acender() {
    const p = [], c = [], d = [], f = []; for (const a of this.ag) { const [t, k] = JEITO[a.estado] || JEITO.livre; p.push(a.p.x, a.p.y, a.p.z); c.push(...rgb(this.corDe(a))); d.push(this.tam * t * (this.festas.has(a.id) ? 1.5 : 1), k, ATIVO.has(a.estado) ? 1 : a.estado === "precisa" ? 2 : 0, a.id === this.escolhido ? 1 : 0); f.push(a.fase); a.t = this.tam * t; }
    this.trocar(this.nos, { position: [p, 3], cor: [c, 3], dado: [d, 4], fase: [f, 1] }); this.ativos = this.ag.filter((a) => ATIVO.has(a.estado)).length;
  }
  conversas(forcar) {
    const pares = new Map(); for (const a of this.ag) { const b = this.por.get(a.com); if (!b || b === a || !["conversando", "papo"].includes(a.estado)) continue; const k = [a.id, b.id].sort().join("|"), x = pares.get(k); if (x) x.fala ||= a.estado === "conversando"; else pares.set(k, { k, a, b, fala: a.estado === "conversando" }); }
    const ass = JSON.stringify([...pares.values()].map((x) => [x.k, x.fala])); if (!forcar && ass === this.vivas) return; this.vivas = ass; this.pares = [...pares.values()];
    const p = [], c = [], o = [], q = V(); for (const x of this.pares) { const meio = x.a.p.clone().add(x.b.p), l = x.a.p.distanceTo(x.b.p); if (meio.length() < 0.2) meio.set(0, 1, 0); meio.normalize().multiplyScalar(1.06 + l * 0.27); const curva = new THREE.QuadraticBezierCurve3(x.a.p, meio, x.b.p), n = Math.round(30 + l * 60), cor = rgb(this.corProjeto(x.a.espaco.id)).map((k) => (x.fala ? 0.35 + k * 0.65 : k * 0.5)), fase = sorteio(x.k)(); for (let i = 1; i < n; i++) { curva.getPoint(i / n, q); p.push(q.x, q.y, q.z); c.push(...cor); o.push(i / n, fase, x.fala ? 1 : 0); } }
    this.trocar(this.arcos, { position: [p, 3], cor: [c, 3], onda: [o, 3] });
  }

  /** Escolhas desta vista, mostradas no menu Vista. */
  opcoes() {
    const livre = h("input", { type: "color", "aria-label": "Escolher outra cor" }), g = h("div.ap-cores", { role: "group", "aria-label": "Cor das luzes" });
    const marca = () => { for (const b of g.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.c === this.cor)); livre.value = (this.cor === "projeto" ? AZUL : this.cor).toLowerCase(); }, botao = (c, n, i) => h("button", { type: "button", dataset: { c }, onclick: () => { this.mudarCor(c); marca(); } }, i, n);
    g.append(...CORES.map(([c, n]) => botao(c, n, h("i", { style: { background: c } }))), botao("projeto", "Uma por projeto"), h("label", livre, "Outra cor")); livre.addEventListener("input", () => { this.mudarCor(livre.value); marca(); }); marca();
    return [h("div", h("b", "Cor das luzes"), g), h("div", h("b", "Foto de fundo"), controleFundo(JARVIS))];
  }

  /* ---------- dados ---------- */
  carregar(d) {
    if (!this.r) return; const lista = d.agentes || [], velho = this.por; this.ids = [...new Set(lista.map((a) => a.espaco?.id ?? ""))]; const grupos = this.ids.map((p) => lista.filter((a) => (a.espaco?.id ?? "") === p).map((a) => a.id)), ass = JSON.stringify(grupos);
    if (ass !== this.ass) { this.ass = ass; const x = arrumar(grupos); this.pos = x.pos; this.centros = x.centros; this.tam = lim(1.35 / Math.sqrt(Math.max(6, lista.length)), 0.15, 0.34) * 1.35; }
    this.ag = lista.map((a) => { const o = velho.get(a.id); return { id: a.id, nome: a.nome, papel: a.papel, espaco: a.espaco || { id: "", nome: "" }, p: this.pos.get(a.id), fase: sorteio(a.id)() * 6.28, estado: o?.estado || "dormindo", com: o?.com ?? null }; });
    this.por = new Map(this.ag.map((a) => [a.id, a])); this.proj = this.ids.map((id, i) => { const g = this.ag.filter((a) => (a.espaco.id ?? "") === id); return { id, nome: g[0]?.espaco.nome || "", n: g.length, p: this.centros[i].clone().multiplyScalar(1.24) }; }); if (this.sobre) this.sobre = this.por.get(this.sobre.id) || null;
    this.tecer(); this.acender(); this.conversas(true); this.ligarSobre(); this.etiquetas(); this.enquadrar();
  }
  pulso(p) {
    if (!this.r) return; let mudou = false; for (const x of p.agentes || []) { const a = this.por.get(x.id), com = x.com ?? null; if (a && (a.estado !== x.estado || a.com !== com)) { a.estado = x.estado; a.com = com; mudou = true; } }
    if (mudou) { this.acender(); this.conversas(); this.etiquetas(); } if (this.cobre !== this.tapado()) this.enquadrar();
  }
  falar(de, texto) { const a = this.por.get(de); if (!a || !texto) return; clearTimeout(this.falas.get(de)?.fim); this.falas.set(de, { texto: String(texto).slice(0, 180), fim: setTimeout(() => { this.falas.delete(de); this.etiquetas(); }, 6500) }); this.etiquetas(); }
  festejar(id) { if (!this.por.has(id)) return; clearTimeout(this.festas.get(id)); this.festas.set(id, setTimeout(() => { this.festas.delete(id); this.acender(); this.pedir(); }, 1200)); this.acender(); this.falar(id, "Terminou"); }
  focar(id) { const a = this.por.get(id); if (!a) return; this.solta = false; this.perto = true; this.q.alvo.copy(a.p).multiplyScalar(0.55); this.q.dist = Math.min(this.q.dist, this.longe * 0.62); const y = Math.atan2(a.p.x, a.p.z); this.q.yaw += Math.atan2(Math.sin(y - this.q.yaw), Math.cos(y - this.q.yaw)); this.q.inc = lim(Math.asin(lim(a.p.y / a.p.length(), -1, 1)) * 0.7, -1, 1); this.pedir(); }
  marcar(id) { this.escolhido = id; if (!this.r) return; this.acender(); this.ligarSobre(); this.etiquetas(); }
  tudo() { if (!this.r) return; this.solta = true; this.perto = false; this.q.alvo.set(0, 0, 0); this.q.inc = 0.24; this.enquadrar(); }
  fechar() { if (this.fechada) return; this.fechada = true; cancelAnimationFrame(this.raf); this.fim.abort(); this.foto?.soltar(); this.ro?.disconnect(); for (const f of this.falas.values()) clearTimeout(f.fim); for (const f of this.festas.values()) clearTimeout(f); if (this.r) { this.cena.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.r.dispose(); this.r.forceContextLoss(); } this.caixa.remove(); }

  /* ---------- câmera e laço ---------- */
  tapado() { return lim(this.op.coberto?.() || 0, 0, this.w * 0.7); }
  medir() { const w = this.caixa.clientWidth, a = this.caixa.clientHeight; if (!w || !a) return; this.r.setPixelRatio(aparencia().qualidade === "leve" ? 1 : Math.min(2, devicePixelRatio)); this.r.setSize(w, a); this.w = w; this.a = a; this.enquadrar(); }
  enquadrar() { this.cobre = this.tapado(); this.cam.aspect = this.w / this.a; this.cam.setViewOffset(this.w, this.a, this.cobre / 2, 0, this.w, this.a); const t = Math.tan(this.cam.fov * Math.PI / 360); this.longe = Math.max(1.42 / t, 1.5 / (t * (this.w - this.cobre) / this.a)); if (this.solta) this.q.dist = this.longe; this.pedir(); }
  pousar() { for (const k of ["yaw", "inc", "dist"]) this.v[k] = this.q[k]; this.v.alvo.copy(this.q.alvo); }
  pedir() { if (!this.raf && !this.fechada && this.r && !document.hidden) this.raf = requestAnimationFrame((t) => this.quadro(t)); }
  quadro(t) {
    this.raf = 0; const { v, q } = this, longe = Math.abs(v.yaw - q.yaw) + Math.abs(v.inc - q.inc) + Math.abs(v.dist - q.dist) + v.alvo.distanceTo(q.alvo) > 0.002, parado = semMovimento(); if (!this.arrasta && !longe && t - this.ultimo < 31) { this.pedir(); return; }
    const dt = Math.min(0.1, (t - this.ultimo) / 1000); this.ultimo = t;
    if (parado) this.pousar(); else { this.tempo += dt; if (!this.arrasta && !this.sobre && !this.perto) { q.yaw += 0.05 * dt; v.yaw += 0.05 * dt; } const k = 1 - Math.exp(-dt * (this.arrasta ? 22 : 6)); for (const c of ["yaw", "inc", "dist"]) v[c] += (q[c] - v[c]) * k; v.alvo.lerp(q.alvo, k); this.nucleo.rotation.y += dt * 0.12; this.aros.forEach((x, i) => { x.rotateY(dt * [0.16, -0.24, 0.09][i]); }); }
    this.desenhar(); if (!parado) this.pedir();
  }
  desenhar() {
    const { v, cam, u } = this, cy = Math.cos(v.inc); cam.position.set(Math.sin(v.yaw) * cy, Math.sin(v.inc), Math.cos(v.yaw) * cy).multiplyScalar(v.dist).add(v.alvo); cam.lookAt(v.alvo); cam.updateMatrixWorld();
    u.uT.value = this.tempo; u.uDist.value = cam.position.length(); u.uEsc.value = this.a * this.r.getPixelRatio() / (2 * Math.tan(cam.fov * Math.PI / 360)); u.uAtivo.value = this.ag.length ? Math.min(1, 2 * this.ativos / this.ag.length) : 0; this.r.render(this.cena, cam); this.porNomes();
  }

  /* ---------- mouse e nomes ---------- */
  ouvir() {
    const o = { signal: this.fim.signal }, c = this.r.domElement; let ini = null;
    c.addEventListener("pointerdown", (e) => { if (e.button) return; ini = { x: e.clientX, y: e.clientY, yaw: this.q.yaw, inc: this.q.inc }; c.setPointerCapture(e.pointerId); }, o);
    c.addEventListener("pointermove", (e) => { if (!ini) { this.passar(this.achar(e)); return; } const dx = e.clientX - ini.x, dy = e.clientY - ini.y; if (!this.arrasta && Math.hypot(dx, dy) < 5) return; if (!this.arrasta) { this.arrasta = true; this.passar(null); c.classList.add("pegando"); } this.q.yaw = ini.yaw - dx * 0.006; this.q.inc = lim(ini.inc + dy * 0.005, -1.3, 1.3); this.pedir(); }, o);
    const solta = (e) => { if (!ini) return; const foi = this.arrasta; ini = null; this.arrasta = false; c.classList.remove("pegando"); if (!foi && e.type === "pointerup") { const a = this.achar(e); if (a) this.op.escolher(a.id); } };
    c.addEventListener("pointerup", solta, o); c.addEventListener("pointercancel", solta, o); c.addEventListener("pointerleave", () => this.passar(null), o);
    c.addEventListener("wheel", (e) => { e.preventDefault(); this.q.dist = lim(this.q.dist * Math.exp(lim(e.deltaY, -240, 240) * 0.0011), 1.7, this.longe * 1.6); this.solta = false; this.pedir(); }, { ...o, passive: false });
    c.addEventListener("webglcontextlost", (e) => e.preventDefault(), o); c.addEventListener("webglcontextrestored", () => this.pedir(), o);
    document.addEventListener("visibilitychange", () => { if (document.hidden) { cancelAnimationFrame(this.raf); this.raf = 0; } else this.pedir(); }, o); window.addEventListener("yggdrasil-aparencia", () => this.medir(), o); window.addEventListener("yggdrasil-imagens", () => this.etiquetas(), o); this.ro = new ResizeObserver(() => this.medir()); this.ro.observe(this.caixa);
  }
  tela(p, o = {}) { const q = this._q ||= V(0, 0, 0); q.copy(p).applyMatrix4(this.cam.matrixWorldInverse); o.z = -q.z; q.applyMatrix4(this.cam.projectionMatrix); o.x = (q.x + 1) / 2 * this.w; o.y = (1 - q.y) / 2 * this.a; o.e = this.a / (2 * Math.tan(this.cam.fov * Math.PI / 360) * Math.max(0.1, o.z)); return o; }
  achar(ev) { const c = this.r.domElement.getBoundingClientRect(), x = ev.clientX - c.left, y = ev.clientY - c.top; let m = null, mv = Infinity; for (const a of this.ag) { const o = this.tela(a.p, a.o ||= {}), d = Math.hypot(o.x - x, o.y - y), r = Math.max(13, a.t * o.e * 0.2); if (o.z > 0.2 && d < r) { const n = d / r + o.z * 0.4; if (n < mv) { mv = n; m = a; } } } return m; }
  passar(a) { if (a === this.sobre) return; this.sobre = a; this.r.domElement.classList.toggle("aponta", !!a); this.ligarSobre(); this.etiquetas(); }
  etiquetas() {
    if (!this.r || this.fechada) return; const usa = new Set(), por = (k, classe, partes, extra) => { usa.add(k); let e = this.nomes.querySelector(`[data-k="${CSS.escape(k)}"]`); if (!e) { e = document.createElement("div"); e.dataset.k = k; this.nomes.append(e); } const s = JSON.stringify([classe, partes]); if (e._s !== s) { e._s = s; e._w = 0; e.className = classe; e.replaceChildren(...partes.filter(Boolean).map(([t, x]) => { const n = document.createElement(t); if (t === "img") { n.src = x; n.alt = ""; } else n.textContent = x; return n; })); } Object.assign(e, extra); return e; };
    let pede = 0; for (const a of this.ag) { const fala = this.falas.get(a.id), forte = a === this.sobre || a.id === this.escolhido; if (!forte && !fala && !(a.estado === "precisa" && pede++ < 14)) continue; const outro = this.por.get(a.com)?.nome, img = imagemDe("agente", a.id), est = outro && a.estado === "conversando" ? `Conversando com ${outro}` : outro && a.estado === "papo" ? `De papo com ${outro}` : NOMES[a.estado] || "";
      por(`a:${a.id}`, `vt-jarvis-nome${a.estado === "precisa" ? " precisa" : ""}${a.id === this.escolhido ? " escolhido" : ""}`, [img && ["img", img], ["b", a.nome], (forte || fala || a.estado === "precisa") && ["span", fala ? fala.texto : est], forte && ["small", [a.papel, a.espaco.nome].filter(Boolean).join(", ")]], { _p: a.p, _a: a, _n: a === this.sobre ? 0 : a.id === this.escolhido ? 1 : fala ? 2 : 3 }); }
    for (const p of this.proj) if (p.nome) por(`p:${p.id}`, "vt-jarvis-projeto", [["span", p.nome]], { _p: p.p, _n: 4 }).style.setProperty("--c", this.corProjeto(p.id));
    for (const e of [...this.nomes.children]) if (!usa.has(e.dataset.k)) e.remove(); this.ordem = [...this.nomes.children].sort((x, y) => x._n - y._n);
    const n = (f) => this.ag.filter(f).length, linhas = [[n((a) => ATIVO.has(a.estado)), "em atividade", ""], [n((a) => a.estado === "precisa"), n((a) => a.estado === "precisa") === 1 ? "precisa de você" : "precisam de você", "precisa"], [this.ag.length, this.ag.length === 1 ? "agente" : "agentes", ""]].filter(([q, , c]) => q || !c);
    this.placar.replaceChildren(...linhas.map(([q, t, c]) => { const d = document.createElement("div"), b = document.createElement("b"); d.className = c; b.textContent = q; d.append(b, ` ${t}`); return d; })); this.pedir();
  }
  porNomes() {
    const postos = [], livre = this.w - this.cobre, bate = (x, y, w, a) => postos.some((r) => x < r[0] + r[2] + 6 && r[0] < x + w + 6 && y < r[1] + r[3] + 4 && r[1] < y + a + 4);
    for (const e of this.ordem || []) {
      if (!e._w) { e._w = e.offsetWidth; e._h = e.offsetHeight; } const w = e._w, a = e._h, o = this.tela(e._p, e._o ||= {}), perto = e._a ? 1 : lim((this.u.uDist.value + 0.55 - o.z) / 0.7, 0, 1); let x, y, some = o.z < 0.2 || perto < 0.3;
      if (e._a) { const r = Math.max(12, e._a.t * o.e * 0.24); [x, y] = [o.x + r + 8, o.y - a / 2]; if (x + w > livre - 6) x = o.x - r - 8 - w; for (let i = 0; i < 12 && e._n && bate(x, y, w, a); i++) y += 9; x = lim(x, 6, Math.max(6, livre - w - 6)); y = lim(y, 6, this.a - a - 6); }
      else { x = o.x - w / 2; y = o.y - a / 2; some ||= bate(x, y, w, a) || x < 4 || y < 4 || x + w > livre - 4 || y + a > this.a - 4; }
      const op = some ? 0 : e._a ? 1 : 0.55 + 0.45 * perto; if (e._op !== op) { e.style.opacity = op.toFixed(2); e.style.visibility = op ? "" : "hidden"; e._op = op; } if (!some) { postos.push([x, y, w, a]); e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; }
    }
  }
}
