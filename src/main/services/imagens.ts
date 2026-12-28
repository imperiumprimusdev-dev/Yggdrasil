/**
 * Imagens próprias de agentes e projetos, e fotos de fundo, em <DATA_DIR>/imagens: um arquivo por dono, `<tipo>-<id>.<extensão>`.
 * O formato é conferido pelos primeiros bytes, nunca pelo nome enviado. SVG não entra porque pode levar script.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { BadRequest, HttpError, NotFound } from "../core/errors";
import { checkId } from "../core/ids";
import { DATA_DIR } from "../core/paths";
import { writeFileAtomic, type Doc, type WorkspaceStore } from "./workspaces";

export const IMAGENS_DIR = path.join(DATA_DIR, "imagens");
export const MAX_IMAGEM = 512 * 1024, MAX_FUNDO = 3 * 1024 * 1024;
/** Telas que aceitam foto de fundo. O tipo "fundo" só existe para elas. */
export const FUNDOS: readonly string[] = ["tela-oficina", "vista-jarvis"];
const TIPOS = ["agente", "projeto", "fundo"] as const;
export type TipoImagem = (typeof TIPOS)[number];
type Ext = "png" | "jpg" | "webp";
const MIME: Record<Ext, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const ARQUIVO = /^(agente|projeto|fundo)-([A-Za-z0-9-]{8,64})\.(png|jpg|webp)$/;

export interface Imagem { tipo: TipoImagem; id: string; versao: string }

/** Tamanho máximo de uma imagem desse tipo, em bytes. */
export const maximoDe = (tipo: string): number => (tipo === "fundo" ? MAX_FUNDO : MAX_IMAGEM);

export function formatoDe(b: Buffer): Ext | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  return null;
}

/** Arquivos de imagem de uma pasta (nome -> conteúdo), para o backup. */
export function lerImagens(dir = IMAGENS_DIR): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let nomes: string[]; try { nomes = fs.readdirSync(dir); } catch { return out; }
  for (const n of nomes) if (ARQUIVO.test(n)) try { out.set(n, fs.readFileSync(path.join(dir, n))); } catch { /* removida agora */ }
  return out;
}

export class Imagens {
  private itens = new Map<string, Imagem & { ext: Ext }>();

  constructor(private store: WorkspaceStore, public dir = IMAGENS_DIR) {
    const quando = new Map<string, number>();
    for (const [nome, dados] of lerImagens(dir)) {
      const [, tipo, id, ext] = ARQUIVO.exec(nome)!, chave = `${tipo}-${id}`, em = fs.statSync(path.join(dir, nome)).mtimeMs;
      // Dois formatos do mesmo dono só existem se o app fechou no meio de uma troca: vale o mais novo.
      if (formatoDe(dados) === ext && em >= (quando.get(chave) ?? 0)) { quando.set(chave, em); this.anotar(tipo as TipoImagem, id, ext as Ext, dados); }
    }
  }

  private anotar(tipo: TipoImagem, id: string, ext: Ext, dados: Buffer): Imagem {
    const versao = crypto.createHash("sha256").update(dados).digest("hex").slice(0, 16);
    this.itens.set(`${tipo}-${id}`, { tipo, id, ext, versao });
    return { tipo, id, versao };
  }
  private existe(tipo: TipoImagem, id: string): boolean { return tipo === "fundo" ? FUNDOS.includes(id) : tipo === "projeto" ? this.store.docs.has(id) : !!this.store.findTerminal(id); }
  /** Tipo e id válidos, de alguém que existe: só isso entra no nome do arquivo. */
  private dono(tipo: string, id: string): TipoImagem {
    if (!(TIPOS as readonly string[]).includes(tipo)) throw new BadRequest("Tipo inválido: use agente, projeto ou fundo.");
    checkId(id);
    if (!this.existe(tipo as TipoImagem, id)) throw new NotFound(tipo === "fundo" ? "Essa tela não tem foto de fundo." : tipo === "projeto" ? "Projeto não encontrado." : "Agente não encontrado.");
    return tipo as TipoImagem;
  }

  /** Só de quem existe agora: a de um agente apagado espera a próxima abertura, porque apagar pode ser desfeito. */
  listar(): Imagem[] { return [...this.itens.values()].filter((i) => this.existe(i.tipo, i.id)).map(({ tipo, id, versao }) => ({ tipo, id, versao })); }

  ler(tipo: string, id: string): { dados: Buffer; mime: string } {
    const i = this.itens.get(`${this.dono(tipo, id)}-${id}`);
    if (!i) throw new NotFound("Sem imagem.");
    return { dados: fs.readFileSync(path.join(this.dir, `${tipo}-${id}.${i.ext}`)), mime: MIME[i.ext] };
  }

  guardar(tipo: string, id: string, dados: Buffer): Imagem {
    const t = this.dono(tipo, id);
    if (dados.length > maximoDe(t)) throw new HttpError(413, t === "fundo" ? "A foto passa de 3 MB." : "A imagem passa de 512 KB.");
    const ext = formatoDe(dados);
    if (!ext) throw new BadRequest("Use uma imagem PNG, JPEG ou WebP.");
    fs.mkdirSync(this.dir, { recursive: true });
    writeFileAtomic(path.join(this.dir, `${t}-${id}.${ext}`), dados);
    this.apagarArquivos(t, id, ext);
    return this.anotar(t, id, ext, dados);
  }

  apagar(tipo: string, id: string): void { this.descartar(this.dono(tipo, id), id); }

  private apagarArquivos(tipo: TipoImagem, id: string, menos?: Ext): void {
    for (const e of Object.keys(MIME) as Ext[]) if (e !== menos) fs.rmSync(path.join(this.dir, `${tipo}-${id}.${e}`), { force: true });
  }
  private descartar(tipo: TipoImagem, id: string): void { this.apagarArquivos(tipo, id); this.itens.delete(`${tipo}-${id}`); }

  /** Projeto excluído: saem a imagem dele e as dos agentes. Uma falha aqui não impede a exclusão. */
  projetoExcluido(doc: Doc): void {
    const alvos: [TipoImagem, string][] = [["projeto", doc.id], ...(doc.nodes || []).filter((n: Doc) => n?.type === "terminal").map((n: Doc) => ["agente", n.id] as [TipoImagem, string])];
    for (const [t, id] of alvos) if (this.itens.has(`${t}-${id}`)) try { this.descartar(t, id); } catch (e) { console.warn("[yggdrasil] imagem não removida:", (e as Error).message); }
  }

  /**
   * Na abertura do app: tira imagens de agentes que já não existem. Não é feito na hora porque apagar um agente no canvas
   * pode ser desfeito. Se algum projeto não pôde ser lido, nada é apagado: os agentes dele só parecem não existir.
   */
  limparOrfas(): number {
    let n = 0;
    try {
      if (fs.readdirSync(this.store.dir).filter((x) => x.toLowerCase().endsWith(".json")).length !== this.store.docs.size) return 0;
      for (const { tipo, id } of [...this.itens.values()]) if (!this.existe(tipo, id)) { this.descartar(tipo, id); n++; }
    } catch (e) { console.warn("[yggdrasil] limpeza de imagens:", (e as Error).message); }
    return n;
  }

  /** Imagens de um backup. Chame depois de restaurar os projetos: só entra a de quem existe. */
  restaurar(arquivos: Map<string, Buffer>, substituir: boolean): number {
    let n = 0;
    for (const [nome, dados] of arquivos) {
      const m = ARQUIVO.exec(nome);
      if (!m || (this.itens.has(`${m[1]}-${m[2]}`) && !substituir)) continue;
      try { this.guardar(m[1], m[2], dados); n++; } catch (e) { if (!(e instanceof HttpError)) throw e; /* dono ausente ou arquivo inválido */ }
    }
    return n;
  }
}
