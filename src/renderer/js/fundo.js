// Foto de fundo da Oficina e da vista Jarvis. A foto fica com as outras imagens próprias; o quanto ela é esmaecida, nesta janela.
import { btn, clear, h } from "./ui.js";
import { escolherImagem, imagemDe, tirarImagem } from "./imagens.js";

export const OFICINA = "tela-oficina", JARVIS = "vista-jarvis";
const CHAVE = "yggdrasil.fundos", PADRAO = { [OFICINA]: 0.65, [JARVIS]: 0.55 }, MAX = 0.95;
const ler = () => { try { const d = JSON.parse(localStorage.getItem(CHAVE)); return d && typeof d === "object" ? d : {}; } catch { return {}; } };
let guardado = ler();
/** Quanto a foto some atrás da cor da tela, de 0 a 0,95. */
export const veu = (id) => { const n = guardado[id]; return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(MAX, n)) : PADRAO[id]; };
function mudarVeu(id, v) { guardado = { ...ler(), [id]: v }; try { localStorage.setItem(CHAVE, JSON.stringify(guardado)); } catch { /* vale só agora */ } window.dispatchEvent(new Event("yggdrasil-fundos")); }

/** Camada com a foto, para ficar atrás de tudo. `aoMudar(tem)` avisa quando ela entra ou sai. Chame `soltar` ao fechar a tela. */
export function camadaFundo(id, aoMudar) {
  const el = h("div.fundo", { "aria-hidden": "true" }), fim = new AbortController(); let atual;
  const pintar = () => { el.style.setProperty("--veu", veu(id)); const url = imagemDe("fundo", id); if (url === atual) return; atual = url; el.hidden = !url; el.style.backgroundImage = url ? `url("${url}")` : ""; aoMudar?.(!!url); };
  for (const e of ["yggdrasil-imagens", "yggdrasil-fundos"]) window.addEventListener(e, pintar, { signal: fim.signal });
  pintar(); return { el, soltar: () => fim.abort() };
}

/** Botões de escolher e remover, com a régua que esmaece a foto. */
export function controleFundo(id) {
  const el = h("div.fundo-controle");
  const pintar = () => {
    const tem = !!imagemDe("fundo", id), trocar = async (f) => { if (await f("fundo", id)) pintar(); }, out = h("output", `${Math.round(veu(id) * 100)}%`), r = h("input", { type: "range", min: 0, max: MAX, step: 0.05, value: veu(id), "aria-label": "Esmaecer a foto" });
    r.addEventListener("input", () => { mudarVeu(id, Number(r.value)); out.textContent = `${Math.round(veu(id) * 100)}%`; });
    clear(el, h("div.fundo-botoes", btn(tem ? "Trocar foto" : "Escolher foto", { sm: true, onClick: () => trocar(escolherImagem) }), tem ? btn("Remover foto", { sm: true, onClick: () => trocar(tirarImagem) }) : null), tem ? h("label", h("span", "Esmaecer a foto", out), r) : null);
  };
  pintar(); return el;
}
