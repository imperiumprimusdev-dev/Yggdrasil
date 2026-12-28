/**
 * Monta o servidor HTTP/WS e os serviços (sem depender do Electron: usado também por server-only.ts e pelos testes).
 */
import os from "node:os";
import { AppServer } from "./core/http";
import { BadRequest } from "./core/errors";
import { CONFIRMATIONS, ConfirmationStore } from "./core/security";
import { HOST, PORT, RENDERER_DIR, DATA_DIR } from "./core/paths";
import { AppContext } from "./context";
import { registerCoreRoutes } from "./routes/core";
import { registerAgentRoutes } from "./routes/agents";
import { registerCodeRoutes } from "./routes/code";
import { registerExtraRoutes } from "./routes/extras";
import { registerMundoRoutes } from "./routes/mundo";
import { registerImagensRoutes } from "./routes/imagens";

export const APP_NAME = "Yggdrasil";
export const VERSION = "1.1.0";

/** Ações que exigem nonce de confirmação (emitido por /api/confirm). */
const CONFIRM_ACTIONS = new Set(["yggdrasil_delete_workspace", "yggdrasil_floor", "yggdrasil_git", "yggdrasil_restore", "yggdrasil_skills"]);

export interface YggdrasilApp { server: AppServer; ctx: AppContext; url: string }

export function createApp(opts: { port?: number; startBackground?: boolean } = {}): YggdrasilApp {
  const port = opts.port ?? PORT;
  const server = new AppServer(port, RENDERER_DIR);
  const ctx = new AppContext({ port, startBackground: opts.startBackground ?? true });

  server.get("/api/status", () => ({
    app: APP_NAME, version: VERSION, pid: process.pid, data_dir: DATA_DIR, home: os.homedir(),
  }));

  server.post("/api/confirm", ({ body }) => {
    const action = String(body?.action || "");
    const target = String(body?.target || "");
    if (!CONFIRM_ACTIONS.has(action)) throw new BadRequest("Ação desconhecida.");
    return { nonce: CONFIRMATIONS.issue(action, target), expires_in: ConfirmationStore.TTL };
  });

  registerCoreRoutes(server, ctx);
  registerAgentRoutes(server, ctx as any);
  registerCodeRoutes(server, ctx as any);
  registerExtraRoutes(server, ctx as any);
  registerMundoRoutes(server, ctx);
  registerImagensRoutes(server, ctx);

  return { server, ctx, url: `http://${HOST}:${port}/` };
}

export async function startApp(opts: { port?: number } = {}): Promise<YggdrasilApp> {
  const app = createApp(opts);
  await app.server.listen(HOST);
  app.ctx.start();
  return app;
}

export async function stopApp(app: YggdrasilApp): Promise<void> {
  try { app.ctx.shutdown(); } finally { await app.server.close(); }
}
