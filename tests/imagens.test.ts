/** Imagens próprias de agentes e projetos: formato, dono, gravação, rotas, exclusão e backup. */
import { tmpDir, writeFile } from "./helpers"; // precisa vir primeiro (YGG_DATA_DIR)
import { randomUUID as uuid } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BadRequest, HttpError, NotFound } from "../src/main/core/errors";
import { CONFIRMATIONS, SESSION_TOKEN } from "../src/main/core/security";
import * as data from "../src/main/services/data";
import { formatoDe, FUNDOS, Imagens, IMAGENS_DIR, MAX_FUNDO, MAX_IMAGEM } from "../src/main/services/imagens";
import { agentPresets, clearPresetsCache, WorkspaceStore } from "../src/main/services/workspaces";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("png")]), JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([4, 0, 0, 0]), Buffer.from("WEBPVP8 ")]), SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const agente = (id: string) => ({ id, type: "terminal", kind: "claude", title: "Ana", x: 0, y: 0, w: 400, h: 300 });

function casa() {
  const raiz = tmpDir("img"), store = new WorkspaceStore(path.join(raiz, "ws")), dir = path.join(raiz, "imagens"), wid = store.create("Projeto").doc.id, tid = uuid();
  store.mutate(wid, (d) => { d.nodes.push(agente(tid)); }); return { store, dir, wid, tid, im: new Imagens(store, dir) };
}

it("reconhece o formato pelos bytes, nunca SVG", () => {
  expect([PNG, JPG, WEBP].map(formatoDe)).toEqual(["png", "jpg", "webp"]);
  for (const b of [SVG, Buffer.alloc(0), Buffer.from("GIF89a"), Buffer.from("RIFF1234WAVE"), PNG.subarray(0, 7), Buffer.from("<!doctype html>")]) expect(formatoDe(b)).toBeNull();
});

it("guarda, troca de formato sem deixar sobra, relê do disco e apaga", () => {
  const { store, dir, wid, tid, im } = casa(), a = im.guardar("agente", tid, PNG);
  expect(im.guardar("agente", tid, PNG).versao).toBe(a.versao); expect(im.guardar("agente", tid, WEBP).versao).not.toBe(a.versao); im.guardar("projeto", wid, JPG);
  expect(fs.readdirSync(dir).sort()).toEqual([`agente-${tid}.webp`, `projeto-${wid}.jpg`]);
  const outra = new Imagens(store, dir); expect(outra.listar()).toEqual(expect.arrayContaining(im.listar())); expect(outra.ler("agente", tid)).toEqual({ dados: WEBP, mime: "image/webp" });
  im.apagar("agente", tid); im.apagar("agente", tid); expect(fs.readdirSync(dir)).toEqual([`projeto-${wid}.jpg`]); expect(() => im.ler("agente", tid)).toThrow(NotFound);
});

it("recusa tipo, id, dono, formato e tamanho errados, sem gravar nada", () => {
  const { dir, wid, tid, im } = casa();
  expect(() => im.guardar("outro", tid, PNG)).toThrow(BadRequest); expect(() => im.guardar("__proto__", tid, PNG)).toThrow(BadRequest);
  for (const id of ["../../fora", "..\\fora-daqui", "C:\\Windows\\x", "", "a/b/c/d/e/f"]) expect(() => im.guardar("agente", id, PNG), id).toThrow(BadRequest);
  expect(() => im.guardar("agente", uuid(), PNG)).toThrow(NotFound); expect(() => im.guardar("agente", wid, PNG)).toThrow(NotFound); expect(() => im.guardar("projeto", tid, PNG)).toThrow(NotFound);
  expect(() => im.guardar("agente", tid, SVG)).toThrow(BadRequest); expect(() => im.guardar("agente", tid, Buffer.concat([PNG, Buffer.alloc(MAX_IMAGEM)]))).toThrow(HttpError);
  expect(fs.existsSync(dir)).toBe(false);
});

it("limpa as órfãs só na abertura, e nada quando um projeto não pôde ser lido", () => {
  const { store, dir, wid, tid, im } = casa(); im.guardar("agente", tid, PNG); im.guardar("projeto", wid, PNG); const no = agente(tid);
  store.mutate(wid, (d) => { d.nodes = []; }); expect(im.listar().map((i) => i.tipo)).toEqual(["projeto"]);
  store.mutate(wid, (d) => { d.nodes.push(no); }); expect(im.ler("agente", tid).dados).toEqual(PNG); // desfez a exclusão: a imagem volta
  store.mutate(wid, (d) => { d.nodes = []; }); const ruim = writeFile(path.join(store.dir, "ruim.json"), "{"); expect(im.limparOrfas()).toBe(0);
  fs.unlinkSync(ruim); expect(im.limparOrfas()).toBe(1); expect(fs.readdirSync(dir)).toEqual([`projeto-${wid}.png`]);
});

it("restaura só imagem válida de quem existe e respeita a que já está lá", () => {
  const { wid, tid, im } = casa(); im.guardar("projeto", wid, PNG);
  const m = new Map([[`projeto-${wid}.webp`, WEBP], [`agente-${tid}.jpg`, JPG], [`agente-${uuid()}.png`, PNG], ["../fora.png", PNG], [`agente-${tid}.svg`, SVG], [`projeto-${wid}.png`, SVG]]);
  expect(im.restaurar(m, false)).toBe(1); expect(im.ler("projeto", wid).mime).toBe("image/png"); expect(im.ler("agente", tid).mime).toBe("image/jpeg");
  expect(im.restaurar(m, true)).toBe(2); expect(im.ler("projeto", wid).mime).toBe("image/webp");
});

it("foto de fundo: só das telas conhecidas, com limite próprio, e não é apagada como órfã nem com o projeto", () => {
  const { store, dir, wid, im } = casa(), [oficina, jarvis] = FUNDOS, grande = Buffer.concat([JPG, Buffer.alloc(MAX_IMAGEM)]);
  expect(im.guardar("fundo", oficina, grande)).toMatchObject({ tipo: "fundo", id: oficina }); im.guardar("fundo", jarvis, WEBP);
  expect(() => im.guardar("fundo", "outra-tela", PNG)).toThrow(NotFound); expect(() => im.guardar("fundo", wid, PNG)).toThrow(NotFound); expect(() => im.guardar("agente", oficina, PNG)).toThrow(NotFound); expect(() => im.guardar("fundo", jarvis, SVG)).toThrow(BadRequest);
  expect(() => im.guardar("fundo", jarvis, Buffer.concat([PNG, Buffer.alloc(MAX_FUNDO)]))).toThrow(HttpError); expect(im.ler("fundo", jarvis).dados).toEqual(WEBP);
  im.projetoExcluido(store.docs.get(wid)!); expect(im.limparOrfas()).toBe(0); expect(new Imagens(store, dir).listar()).toHaveLength(2);
  expect(im.restaurar(new Map([[`fundo-${jarvis}.png`, PNG], ["fundo-outra-tela.png", PNG]]), true)).toBe(1); im.apagar("fundo", jarvis); expect(fs.readdirSync(dir)).toEqual([`fundo-${oficina}.jpg`]);
});

it("nenhum tipo de terminal traz nome particular", () => { clearPresetsCache(); for (const p of agentPresets()) expect(["claude", "codex", "gemini", "opencode", "powershell", "pwsh", "cmd", "wsl", "gitbash"]).toContain(p.id); });

describe("rotas", () => {
  const port = 20000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  let app: import("../src/main/app").YggdrasilApp, wid: string, tid: string;
  const pedir = (m: string, p: string, body?: unknown, h: Record<string, string> = { "X-Ygg-Token": SESSION_TOKEN }) => fetch(base + p, { method: m, headers: { "Content-Type": "application/json", ...h }, body: body === undefined ? undefined : JSON.stringify(body) });
  const enviar = (tipo: string, id: string, b: Buffer) => pedir("PUT", `/api/ygg/imagens/${tipo}/${id}`, { dados: b.toString("base64") }), lista = async () => (await (await pedir("GET", "/api/ygg/imagens")).json() as any).itens;
  beforeAll(async () => {
    const { createApp } = await import("../src/main/app"); app = createApp({ port, startBackground: false }); await app.server.listen("127.0.0.1");
    wid = app.ctx.workspaces.create("Rotas").doc.id; tid = uuid(); app.ctx.workspaces.mutate(wid, (d) => { d.nodes.push(agente(tid)); });
  });
  afterAll(async () => { app.ctx.shutdown(); await app.server.close(); });

  it("exigem token e a própria origem", async () => {
    for (const [m, p] of [["GET", ""], ["GET", `/agente/${tid}`], ["PUT", `/agente/${tid}`], ["DELETE", `/agente/${tid}`]]) expect((await pedir(m, `/api/ygg/imagens${p}`, m === "PUT" ? {} : undefined, {})).status, m).toBe(401);
    expect((await pedir("PUT", `/api/ygg/imagens/agente/${tid}`, { dados: PNG.toString("base64") }, { "X-Ygg-Token": SESSION_TOKEN, Origin: "https://site.example" })).status).toBe(403); expect(await lista()).toEqual([]);
  });
  it("enviam, listam, leem com o tipo certo e apagam", async () => {
    const r = await enviar("agente", tid, WEBP), i = await r.json(); expect(r.status).toBe(200); expect(i).toMatchObject({ tipo: "agente", id: tid }); expect(await lista()).toEqual([i]);
    const l = await pedir("GET", `/api/ygg/imagens/agente/${tid}`); expect(l.headers.get("content-type")).toBe("image/webp"); expect(l.headers.get("x-content-type-options")).toBe("nosniff"); expect(Buffer.from(await l.arrayBuffer())).toEqual(WEBP);
    expect((await pedir("DELETE", `/api/ygg/imagens/agente/${tid}`)).status).toBe(200); expect(await lista()).toEqual([]); expect((await pedir("GET", `/api/ygg/imagens/agente/${tid}`)).status).toBe(404);
  });
  it("aceitam foto de fundo maior que uma imagem comum, até 3 MB", async () => {
    const cheia = (n: number) => Buffer.concat([JPG, Buffer.alloc(n - JPG.length)]); expect((await enviar("fundo", "tela-oficina", cheia(MAX_FUNDO))).status).toBe(200); expect((await enviar("fundo", "tela-oficina", cheia(MAX_FUNDO + 3))).status).toBe(413);
    expect((await enviar("fundo", "outra-tela", JPG)).status).toBe(404); expect((await pedir("DELETE", "/api/ygg/imagens/fundo/tela-oficina")).status).toBe(200); expect(await lista()).toEqual([]);
  });
  it("recusam SVG, corpo vazio, excesso, caminho no id e tipo desconhecido", async () => {
    expect((await enviar("agente", tid, SVG)).status).toBe(400); expect((await pedir("PUT", `/api/ygg/imagens/agente/${tid}`, {})).status).toBe(400); expect((await enviar("agente", tid, Buffer.concat([PNG, Buffer.alloc(MAX_IMAGEM)]))).status).toBe(413);
    expect((await enviar("agente", "..%2F..%2Fworkspaces", PNG)).status).toBe(400); expect((await enviar("nota", tid, PNG)).status).toBe(400); expect((await enviar("projeto", uuid(), PNG)).status).toBe(404); expect(await lista()).toEqual([]);
    const justa = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGEM - PNG.length)]); expect((await enviar("agente", tid, justa)).status).toBe(200);
  });
  it("excluir o projeto leva as imagens; restaurar o backup traz de volta", async () => {
    await enviar("agente", tid, PNG); await enviar("projeto", wid, JPG); const antes = await lista(), b = data.backup(app.ctx.workspaces, app.ctx.items);
    expect((await pedir("POST", `/api/ygg/workspaces/${wid}/delete`, { nonce: CONFIRMATIONS.issue("yggdrasil_delete_workspace", wid) })).status).toBe(200); expect(fs.readdirSync(IMAGENS_DIR)).toEqual([]);
    expect((await pedir("POST", `/api/ygg/backups/${b.name}/restore`, { nonce: CONFIRMATIONS.issue("yggdrasil_restore", b.name) })).status).toBe(200);
    const depois = await lista(); expect(depois).toHaveLength(2); expect(depois).toEqual(expect.arrayContaining(antes)); expect(app.ctx.imagens.ler("agente", tid).dados).toEqual(PNG);
  });
});
