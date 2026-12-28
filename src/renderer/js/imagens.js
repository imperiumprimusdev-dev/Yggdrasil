// Imagem própria de cada agente e de cada projeto, e as fotos de fundo. O endereço é um blob: (serve em <img>, <image>, canvas e textura do three).
import { api, authFetch } from "./api.js";
import { h, toast, toastError } from "./ui.js";

const LADO = 256, ACEITOS = ["image/png", "image/jpeg", "image/webp"], MAIOR = 40 * 1024 * 1024;
const LADO_FUNDO = 2560, MAX_FUNDO = 3 * 1024 * 1024; // o servidor recusa fundo maior que isso
const itens = new Map(), chave = (tipo, id) => `${tipo}/${id}`; // chave -> { versao, url }
let vez = 0, andamento = null; // vez: conta as trocas feitas aqui, para uma lista pedida antes não desfazê-las

/** Endereço da imagem, ou null. Muda a cada troca. */
export const imagemDe = (tipo, id) => itens.get(chave(tipo, id))?.url ?? null;

function por(k, novo) {
  const velho = itens.get(k); if (novo) itens.set(k, novo); else itens.delete(k);
  if (velho) setTimeout(() => URL.revokeObjectURL(velho.url), 15000); // dá tempo de quem ainda está lendo a antiga
}
const avisar = () => window.dispatchEvent(new CustomEvent("yggdrasil-imagens"));

async function buscar() {
  for (;;) {
    const inicio = vez, lista = (await api.get("/api/ygg/imagens")).itens, novos = new Map();
    await Promise.all(lista.map(async ({ tipo, id, versao }) => {
      const k = chave(tipo, id); if (itens.get(k)?.versao === versao) return;
      const r = await authFetch(`/api/ygg/imagens/${k}`); if (r.ok) novos.set(k, { versao, blob: await r.blob() });
    }));
    if (inicio !== vez) continue;
    const vivas = new Set(lista.map((i) => chave(i.tipo, i.id))), foram = [...itens.keys()].filter((k) => !vivas.has(k));
    for (const k of foram) por(k, null);
    for (const [k, { versao, blob }] of novos) por(k, { versao, url: URL.createObjectURL(blob) });
    if (foram.length || novos.size) avisar();
    return;
  }
}
/** Traz do servidor o que mudou. Chame na abertura e depois de restaurar um backup. */
export function carregarImagens() { return (andamento ||= buscar().finally(() => { andamento = null; })); }

/** Agente e projeto: recorta no centro e reduz para 256 x 256. Fundo: mantém o formato, com até 2560 pixels no maior lado. */
async function preparar(tipo, arquivo) {
  if (!ACEITOS.includes(arquivo.type)) throw new Error("Escolha uma imagem PNG, JPEG ou WebP.");
  if (arquivo.size > MAIOR) throw new Error("Essa imagem é grande demais. Escolha uma de até 40 MB.");
  let bmp; try { bmp = await createImageBitmap(arquivo); } catch { throw new Error("Não consegui abrir essa imagem."); }
  const c = document.createElement("canvas"), x = c.getContext("2d");
  if (tipo === "fundo") {
    const k = Math.min(1, LADO_FUNDO / Math.max(bmp.width, bmp.height)); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k)); x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    for (const q of [0.86, 0.7, 0.5]) { const blob = await new Promise((ok) => c.toBlob(ok, "image/webp", q)); if (blob && blob.size <= MAX_FUNDO) return blob; }
    throw new Error("Não consegui preparar essa imagem.");
  }
  const l = Math.min(bmp.width, bmp.height); c.width = c.height = LADO;
  x.imageSmoothingQuality = "high"; x.drawImage(bmp, (bmp.width - l) / 2, (bmp.height - l) / 2, l, l, 0, 0, LADO, LADO); bmp.close();
  const blob = await new Promise((ok) => c.toBlob(ok, "image/webp", 0.9)); if (!blob) throw new Error("Não consegui preparar essa imagem.");
  return blob;
}
const base64 = (blob) => new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(",") + 1)); r.onerror = () => falha(r.error); r.readAsDataURL(blob); });

/** Prepara e envia um arquivo já escolhido (também serve para arrastar e soltar). */
export async function enviarImagem(tipo, id, arquivo) {
  const blob = await preparar(tipo, arquivo), k = chave(tipo, id), { versao } = await api.put(`/api/ygg/imagens/${k}`, { dados: await base64(blob) });
  vez++; por(k, { versao, url: URL.createObjectURL(blob) }); avisar();
}
/** Abre o seletor de arquivo. Resolve true se a imagem foi trocada. */
export function escolherImagem(tipo, id) {
  return new Promise((ok) => {
    const campo = h("input", { type: "file", accept: ACEITOS.join(",") });
    campo.addEventListener("cancel", () => ok(false));
    campo.addEventListener("change", async () => {
      if (!campo.files[0]) return ok(false);
      try { await enviarImagem(tipo, id, campo.files[0]); ok(true); toast("Imagem trocada."); } catch (e) { ok(false); toastError(e); }
    });
    campo.click();
  });
}
export async function tirarImagem(tipo, id) {
  try { await api.del(`/api/ygg/imagens/${chave(tipo, id)}`); } catch (e) { toastError(e); return false; }
  vez++; por(chave(tipo, id), null); avisar(); return true;
}

// ---------------------------------------------------------------- quadradinho que se atualiza sozinho
let quadros = [], limite = 200; // referências fracas: quadro que saiu da tela não fica preso na memória
function pintar(el) {
  const { tipo, id, reserva } = el.quadro, url = imagemDe(tipo, id); if (el.quadro.url === url) return; el.quadro.url = url;
  if (!url) return el.replaceChildren(...(reserva ? [reserva] : []));
  const img = h("img", { src: url, alt: "", draggable: "false", style: { width: "100%", height: "100%", objectFit: "cover", display: "block" } });
  img.addEventListener("error", () => { if (img.isConnected && reserva) el.replaceChildren(reserva); }); el.replaceChildren(img);
}
/** Quadrado com a imagem de alguém ou, sem imagem, a `reserva` (um elemento, por exemplo a trama do projeto). */
export function quadro(tipo, id, reserva) {
  const lado = "calc(26px * var(--letra))", el = h("span.quadro", { "aria-hidden": "true", style: { display: "inline-grid", placeItems: "center", flex: "none", width: lado, height: lado, borderRadius: "3px", overflow: "hidden" } });
  el.quadro = { tipo, id, reserva, url: undefined }; pintar(el); quadros.push(new WeakRef(el));
  if (quadros.length > limite) { quadros = quadros.filter((r) => r.deref()); limite = Math.max(200, quadros.length * 2); }
  return el;
}
window.addEventListener("yggdrasil-imagens", () => { quadros = quadros.filter((r) => { const el = r.deref(); if (el) pintar(el); return el; }); });
