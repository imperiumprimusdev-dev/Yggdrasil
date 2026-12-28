// Aparência escolhida pela pessoa: tamanho das letras, fonte, contraste, movimento e qualidade do 3D. Fica neste computador.
import { btn, h, openModal } from "./ui.js";
import { FUNDOS, paleta } from "./paleta.js";
import { controleFundo, OFICINA } from "./fundo.js";

const CHAVE = "yggdrasil.aparencia", BASE = 1.15;
export const PADRAO = Object.freeze({ letra: 1, terminal: 1, etiquetas: 1, fundo: "#DDE1DC", fonte: "yggdrasil", contraste: "normal", movimento: "auto", qualidade: "auto" });
export const LIMITES = { letra: [0.8, 1.8], terminal: [0.7, 2], etiquetas: [0.7, 2] };
const OPCOES = { fonte: ["yggdrasil", "sistema", "legivel"], contraste: ["normal", "alto"], movimento: ["auto", "reduzido"], qualidade: ["auto", "leve", "media", "alta"] };

/** Só aceita valores conhecidos: um dado estragado volta ao padrão em vez de quebrar a tela. */
export function normalizar(d) {
  const o = { ...PADRAO };
  for (const [k, [a, b]] of Object.entries(LIMITES)) { const n = Number(d?.[k]); if (d?.[k] != null && Number.isFinite(n)) o[k] = Math.round(Math.max(a, Math.min(b, n)) * 100) / 100; }
  for (const [k, l] of Object.entries(OPCOES)) if (l.includes(d?.[k])) o[k] = d[k];
  if (/^#[0-9a-f]{6}$/i.test(d?.fundo || "")) o.fundo = d.fundo.toUpperCase();
  return o;
}
let atual = (() => { try { return normalizar(JSON.parse(localStorage.getItem(CHAVE))); } catch { return { ...PADRAO }; } })();
export const aparencia = () => atual;
export const semMovimento = () => atual.movimento === "reduzido" || matchMedia("(prefers-reduced-motion: reduce)").matches;

export function aplicar() {
  const r = document.documentElement; r.style.setProperty("--letra", (BASE * atual.letra).toFixed(3)); r.style.setProperty("--etiquetas", (BASE * atual.etiquetas).toFixed(3));
  for (const k of ["fonte", "contraste", "movimento"]) r.dataset[k] = atual[k];
  const { tema, cores } = paleta(atual.fundo); r.dataset.tema = tema; for (const [k, v] of Object.entries(cores)) r.style.setProperty(`--${k}`, v);
}
export function mudarAparencia(d) {
  atual = normalizar({ ...atual, ...d }); aplicar();
  try { localStorage.setItem(CHAVE, JSON.stringify(atual)); } catch { /* armazenamento indisponível: vale até fechar */ }
  window.dispatchEvent(new CustomEvent("yggdrasil-aparencia", { detail: atual }));
}

const pct = (v) => `${Math.round(v * 100)}%`;
export function painelAparencia() {
  const regua = (k, titulo, dica) => {
    const [min, max] = LIMITES[k], out = h("output", pct(atual[k])), r = h("input", { type: "range", min, max, step: 0.05, value: atual[k], "aria-label": titulo });
    r.addEventListener("input", () => { mudarAparencia({ [k]: Number(r.value) }); out.textContent = pct(atual[k]); amostra(); });
    return h("div.ap-linha", h("span", titulo, out), r, h("small", dica));
  };
  const escolha = (k, titulo, itens, dica) => {
    const g = h("div.ap-op", { role: "group", "aria-label": titulo }, itens.map(([v, r]) => h("button", { type: "button", "aria-pressed": String(atual[k] === v), onclick: (e) => { mudarAparencia({ [k]: v }); for (const b of g.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); } }, r)));
    return h("div.ap-linha", h("span", titulo), g, dica ? h("small", dica) : null);
  };
  const cores = () => {
    const livre = h("input", { type: "color", value: atual.fundo.toLowerCase(), "aria-label": "Escolher outra cor" }), g = h("div.ap-cores", { role: "group", "aria-label": "Cor do aplicativo" });
    const marca = () => { for (const b of g.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.c === atual.fundo)); livre.value = atual.fundo.toLowerCase(); };
    g.append(...FUNDOS.map(([c, n]) => h("button", { type: "button", dataset: { c }, onclick: () => { mudarAparencia({ fundo: c }); marca(); } }, h("i", { style: { background: c } }), n)), h("label", livre, "Outra cor")); livre.addEventListener("input", () => { mudarAparencia({ fundo: livre.value }); marca(); }); marca();
    return h("div.ap-linha", h("span", "Cor do aplicativo"), g, h("small", "Os textos e botões se ajustam sozinhos para continuar fáceis de ler."));
  };
  const pre = h("pre", "ygg ask \"Freyr\" \"terminou?\""), amostra = () => { pre.style.fontSize = `${13 * atual.terminal}px`; }; amostra();
  const corpo = h("div.ap",
    h("div.ap-amostra", h("b", "Nove mundos, uma árvore"), "É assim que os textos do aplicativo vão aparecer.", pre),
    regua("letra", "Letras do aplicativo", "Menus, painéis, conversas e notas. Atalhos: Ctrl+Shift+> aumenta e Ctrl+Shift+< diminui."),
    regua("terminal", "Letras dos terminais", "Vale para todos. Cada terminal ainda pode ter um tamanho próprio."),
    regua("etiquetas", "Nomes no mundo", "Etiquetas de agentes, salões e projetos."),
    cores(),
    h("div.ap-linha", h("span", "Foto de fundo da Oficina"), controleFundo(OFICINA), h("small", "Fica atrás dos terminais e das notas. Esmaecer deixa os textos mais fáceis de ler.")),
    escolha("fonte", "Tipo de letra", [["yggdrasil", "Yggdrasil"], ["sistema", "Do Windows"], ["legivel", "Bem legível"]]),
    escolha("contraste", "Contraste", [["normal", "Normal"], ["alto", "Alto"]]),
    escolha("movimento", "Animações da tela", [["auto", "Como no Windows"], ["reduzido", "Reduzidas"]]),
    escolha("qualidade", "Qualidade do mundo 3D", [["auto", "Automática"], ["leve", "Leve"], ["media", "Média"], ["alta", "Alta"]], "A automática se ajusta sozinha para manter a imagem fluida."));
  openModal({ title: "Aparência", body: corpo, actions: [btn("Voltar ao padrão", { kind: "ghost", onClick: () => { mudarAparencia(PADRAO); painelAparencia(); } }), { label: "Pronto", kind: "primary" }] });
}

window.addEventListener("keydown", (e) => {
  if (!e.ctrlKey || !e.shiftKey || e.altKey || (e.code !== "Period" && e.code !== "Comma")) return;
  e.preventDefault(); e.stopPropagation(); mudarAparencia({ letra: atual.letra + (e.code === "Period" ? 0.05 : -0.05) });
}, true);
window.addEventListener("storage", (e) => { if (e.key === CHAVE) { try { atual = normalizar(JSON.parse(e.newValue)); } catch { return; } aplicar(); window.dispatchEvent(new CustomEvent("yggdrasil-aparencia", { detail: atual })); } });
aplicar();
