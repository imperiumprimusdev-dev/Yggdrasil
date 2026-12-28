// Painéis laterais do mundo. Cada função recebe a tela (m) e devolve { titulo, corpo, largo }.
import { btn, clear, confirmDialog, fmtAgo, fmtDate, fmtInt, h, markdown, toast, toastError } from "../ui.js";
import { api, confirmNonce } from "../api.js";
import { desenharMedalha } from "./personagem.js";
import { escolherImagem, imagemDe, tirarImagem } from "../imagens.js";
import { painelAparencia } from "../aparencia.js";

const nome = (m, id) => (id === "voce" ? m.d.config.nome || "Você" : m.ag(id)?.nome || "Agente removido");
export const moeda = (v) => h("span.mu-moeda", h("i"), fmtInt(v));
export function medalha(skill, cat, t = 34) { const c = h("canvas.mu-medalha", { width: 68, height: 68, title: `${skill} (${cat.nome})`, role: "img", "aria-label": `Medalha da skill ${skill}`, style: { width: `${t}px`, height: `${t}px` } }); desenharMedalha(c.getContext("2d"), 0, 0, 68, skill, cat); return c; }
const catDe = (m, id) => m.d.categorias.find((c) => c.id === id) || m.d.categorias.at(-1);
const secao = (t, ...f) => h("section.mu-sec", h("h3", t), f);
const relogio = (h) => `${Math.floor(h)}h${h % 1 ? String(Math.round((h % 1) * 60)).padStart(2, "0") : ""}`;
const vazio = (t) => h("p.mu-vazio", t);
const pontinhos = (n, t) => h("span.mu-pontos", { title: `${t}: ${n} de 5`, "aria-label": `${t}: ${n} de 5` }, [1, 2, 3, 4, 5].map((i) => h(i <= n ? "i.on" : "i")));

export function falaEl(m, f) {
  const meu = f.de === "voce", para = f.para.split(",").filter((x) => x && x !== "voce").map((x) => nome(m, x)).join(", ");
  return h(`div.mu-msg${meu ? ".eu" : ""}`, h("div.mu-msg-de", nome(m, f.de), !meu && para ? h("span", ` para ${para}`) : null, h("time", fmtAgo(f.em))), meu ? h("p", f.texto) : markdown(f.texto));
}

// ------------------------------------------------------------------ ficha do agente
export async function agente(m, id, aba = "conversa") {
  const a = m.ag(id), e = m.est(id), det = await api.get(`/api/mundo/agentes/${id}`);
  const foto = h("canvas.mu-foto", { width: 216, height: 264 }); m.cena.foto(id, foto);
  const corpo = h("div.mu-aba"), abas = h("div.mu-abas", { role: "tablist" });
  const A = {
    conversa: ["Conversa", () => {
      const lista = h("div.mu-lista-falas"); const pinta = () => { const l = m.conversa(id, det.falas); clear(lista, l.length ? l.map((f) => falaEl(m, f)) : vazio(`Nenhuma conversa ainda. Escreva embaixo para falar com ${a.nome}.`), m.pensando.has(id) ? h("div.mu-pensando", h("i"), `${a.nome} está respondendo`) : null); queueMicrotask(() => { const p = lista.closest(".mu-painel-corpo"); if (p) p.scrollTop = p.scrollHeight; }); }; pinta(); m.aoFalar = pinta; return lista; }],
    perfil: ["Perfil", () => perfil(m, a, det)],
    skills: [`Skills ${a.skills.length || ""}`, () => skillsDoAgente(m, a)],
    quarto: ["Compras", () => [secao("Vestindo", itens(m, a.roupa)), secao("No quarto", itens(m, a.quarto)),
      secao("Decisões de compra", det.inventario.length ? [...det.inventario].reverse().map((c) => h("div.mu-linha", h("div", h("b", m.item(c.item)?.nome || c.item), c.motivo ? h("p", `“${c.motivo}”`) : null, h("time", fmtDate(c.em))), moeda(c.preco))) : vazio("Ainda não comprou nada. As compras seguem o gosto de cada agente, com as moedas que ganhou.")),
      btn("Convidar para ir à loja", { sm: true, onClick: async () => { const r = await api.post(`/api/mundo/agentes/${id}/loja`); toast(r.comprou ? `${a.nome} comprou: ${r.comprou}.` : `${a.nome} preferiu não comprar. ${r.motivo || ""}`); await m.recarregar(); m.abrir("agente", id, "quarto"); } }), btn("Ver o quarto", { sm: true, kind: "ghost", onClick: async () => { await m.verComo("yggdrasil"); m.cena.verQuarto(id); } })]],
    trabalho: ["Trabalho", () => [secao("Tarefas concluídas", det.tarefas.length ? det.tarefas.map((t) => tarefaEl(m, t)) : vazio("Nenhuma tarefa concluída desde que o mundo começou a contar.")),
      secao("Moedas", h("p", moeda(a.saldo), ` e ${fmtInt(a.pontos)} pontos`), det.transacoes.length ? det.transacoes.map(transEl) : vazio("Sem movimentações."))]],
  };
  const ir = (k) => { aba = k; m.aoFalar = null; clear(abas, Object.entries(A).map(([q, [t]]) => h("button", { type: "button", role: "tab", "aria-selected": String(q === k), onclick: () => ir(q) }, t))); clear(corpo, A[k][1]()); };
  ir(A[aba] ? aba : "conversa");
  const dorme = e && !e.ligado;
  return { titulo: a.nome, corpo: [
    h("header.mu-ficha", foto, h("div", h("p", a.papel), h("p", `Projeto ${a.espaco.nome}`), h(`p.mu-estado${e?.estado === "precisa" ? ".precisa" : ""}`, e?.estado === "precisa" ? "Precisa de você" : `${e?.texto || ""}${e && !e.ligado ? ", terminal desligado" : ""}`))),
    h("div.mu-acoes", dorme ? btn("Ligar", { sm: true, kind: "primary", title: "Liga o terminal de verdade", onClick: () => m.acordar(id) }) : null, btn("Abrir terminal", { sm: true, kind: e?.estado === "precisa" ? "primary" : null, onClick: () => m.classico(a) }), btn(m.cena.modo === "visao" ? "Mostrar" : "Ir até lá", { sm: true, onClick: () => m.verAgente(id) }), btn("Reunião", { sm: true, onClick: () => m.abrir("reunioes", [id]) })), abas, corpo] };
}
const itens = (m, mapa) => { const l = Object.values(mapa).map((i) => m.item(i)).filter(Boolean); return l.length ? h("div.mu-chips", l.map((i) => h("span", h("i", { style: { background: i.cor } }), i.nome))) : vazio("Só o básico por enquanto."); };
const transEl = (t) => h("div.mu-linha", h("div", h("b", t.descricao), h("time", fmtDate(t.em))), h(`span.mu-valor.${t.valor < 0 ? "menos" : "mais"}`, `${t.valor > 0 ? "+" : ""}${fmtInt(t.valor)}`));
const tarefaEl = (m, t) => h("div.mu-linha", h("div", h("b", t.titulo), h("p.mu-meta", "Importância ", pontinhos(t.importancia, "Importância"), " Complexidade ", pontinhos(t.complexidade, "Complexidade")), h("p.mu-meta", t.equipe.length > 1 ? t.equipe.map((q) => `${nome(m, q.agente)} ${Math.round(q.peso * 100)}%`).join(", ") : nome(m, t.agente), `, ${t.minutos} min, ${t.arquivos} ${t.arquivos === 1 ? "arquivo" : "arquivos"}`), h("time", fmtDate(t.em))), moeda(t.equipe.reduce((s, q) => s + q.moedas, 0)));

function perfil(m, a, det) {
  const p = a.persona, campo = (r, k, max = 160) => { const i = h("textarea", { rows: 2, maxlength: max, "aria-label": r }); i.value = Array.isArray(p[k]) ? p[k].join(", ") : p[k] || ""; i.dataset.k = k; return h("label.mu-campo", h("span", r), i); };
  const campos = [campo("Traços", "tracos"), campo("Jeito de falar", "estilo"), campo("Gosta de", "gostos"), campo("Evita", "evita"), campo("Moda", "moda"), campo("Decoração", "decoracao")];
  const soc = h("input", { type: "range", min: 0, max: 100, value: Math.round((p.social ?? 0.5) * 100), "aria-label": "Sociabilidade" });
  const dep = h("select", { "aria-label": "Departamento" }, m.d.departamentos.map((d) => h("option", { value: d.id, selected: d.id === a.depto }, d.nome)));
  const imagens = h("div"), pintaImagens = () => clear(imagens, [["agente", a.id, `Imagem de ${a.nome}`], ["projeto", a.espaco.id, `Imagem do projeto ${a.espaco.nome}`]].map(([t, id, r]) => { const url = imagemDe(t, id); return h("div.mu-imagem", url ? h("img", { src: url, alt: "" }) : h("span.mu-sem-imagem"), h("div", h("b", r), h("div.mu-acoes", btn(url ? "Trocar" : "Escolher imagem", { sm: true, onClick: async () => { if (await escolherImagem(t, id)) pintaImagens(); } }), url ? btn("Tirar", { sm: true, kind: "ghost", onClick: async () => { if (await tirarImagem(t, id)) pintaImagens(); } }) : null))); })); pintaImagens();
  return [secao("Imagens", imagens), h("p.mu-nota", { ia: "Personalidade escrita a partir do papel e das skills deste agente.", editada: "Personalidade ajustada por você.", base: "Personalidade inicial. Será detalhada quando a vida própria rodar." }[p.origem] || ""), campos,
    h("label.mu-campo", h("span", "Mais reservado ou mais sociável"), soc), h("label.mu-campo", h("span", "Departamento"), dep),
    btn("Salvar", { kind: "primary", sm: true, onClick: async () => { const d = { social: soc.value / 100 }; for (const c of campos) { const t = c.querySelector("textarea"), v = t.value.trim(); d[t.dataset.k] = Array.isArray(p[t.dataset.k]) ? v.split(",").map((x) => x.trim()).filter(Boolean) : v; } await api.put(`/api/mundo/agentes/${a.id}`, { persona: d, ...(dep.value !== a.depto ? { depto: dep.value } : {}) }); toast("Perfil salvo.", "ok"); await m.recarregar(); m.abrir("agente", a.id, "perfil"); } }),
    secao("Rotina", h("p", `Dorme por volta das ${relogio(a.sono.dorme)} e acorda às ${relogio(a.sono.acorda)}.`), h("p.mu-nota", "O horário vem da personalidade. Trabalho sempre passa na frente do sono.")), secao("Conquistas", conquistasDe(m, a)), secao("Pasta de trabalho", h("code.mu-cam", det.cwd || "sem pasta"))];
}
const conquistasDe = (m, a) => h("div.mu-conq", m.d.conquistas.map((c) => { const g = a.conquistas.find((x) => x.id === c.id); return h(`div${g ? ".tem" : ""}`, h("i", { style: `--c:${c.cor}` }), h("b", c.nome), h("span", g ? fmtDate(g.em, false) : c.descricao)); })); 

function skillsDoAgente(m, a) {
  const dl = h("select", { "aria-label": "Skill para instalar" }, h("option", { value: "" }, "Escolha uma skill")); api.get("/api/mundo/skills").then((r) => { const tem = new Set(a.skills.map((s) => s.nome)); for (const c of m.d.categorias) { const l = r.itens.filter((s) => s.categoria === c.id && !tem.has(s.nome)); if (l.length) dl.append(h("optgroup", { label: c.nome }, l.map((s) => h("option", { value: s.nome }, s.nome)))); } }).catch(toastError);
  const agir = async (acao, n) => { await api.post(`/api/mundo/agentes/${a.id}/skills`, { acao, nome: n }); toast(acao === "instalar" ? `${n} instalada. Medalha no peito; vale no próximo início do terminal.` : `${n} removida deste agente.`, "ok"); await m.recarregar(); m.abrir("agente", a.id, "skills"); };
  return [h("p.mu-nota", "Cada medalha é uma skill instalada de verdade para este agente. Tirou a skill, a medalha some."),
    a.skills.length ? a.skills.map((s) => h("div.mu-linha", medalha(s.nome, catDe(m, s.categoria)), h("div", h("b", s.nome), h("p.mu-meta", `${catDe(m, s.categoria).nome}, versão ${s.versao}${s.usos ? `, usada ${s.usos}x` : ""}${s.origem === "projeto" ? ", vem do projeto" : ""}`)), s.origem === "projeto" ? null : btn("Remover", { sm: true, kind: "ghost", onClick: () => agir("remover", s.nome) }))) : vazio("Nenhuma skill própria. As skills globais continuam valendo para todos."),
    h("div.mu-instalar", dl, btn("Instalar", { sm: true, onClick: async () => { if (dl.value) await agir("instalar", dl.value); } }))];
}

// ------------------------------------------------------------------ loja, placar, reuniões, skills, extrato, ajustes
const ESPACOS = { roupa: [["tronco", "Tronco"], ["pernas", "Pernas"], ["pes", "Pés"], ["cabeca", "Cabeça"], ["rosto", "Rosto"], ["acessorio", "Acessórios"]], quarto: [["cama", "Camas"], ["mesa", "Mesas"], ["cadeira", "Assentos"], ["luz", "Luzes"], ["quadro", "Parede"], ["tapete", "Tapetes"], ["planta", "Plantas"], ["estante", "Estantes"], ["pessoal", "Pessoais"]] };
async function loja(m, t = "roupa") {
  const corpo = h("div"), saldo = h("span"), tipos = [["roupa", "Roupas e acessórios"], ["quarto", "Para o quarto"]]; let pes = [], filtro = "", ordem = "loja", olho;
  const foto = (i) => { const c = h("canvas.mu-foto-item", { width: 300, height: 240, role: "img", "aria-label": i.nome }); c.item = i.id; return c; };
  const atualizar = () => { clear(saldo, moeda(m.d.voce.saldo)); for (const f of pes) f(); };
  const acao = (i) => {
    const v = m.d.voce, falta = i.preco - v.saldo;
    if (!v.inventario.some((c) => c.item === i.id)) return btn("Comprar", { sm: true, kind: falta > 0 ? null : "primary", disabled: falta > 0, title: falta > 0 ? `Faltam ${fmtInt(falta)} moedas` : `Comprar por ${fmtInt(i.preco)} moedas`, onClick: async () => { await m.comprar(i.id); toast(i.tipo === "roupa" ? `${i.nome}: comprado, e você já está usando.` : `${i.nome}: comprado, e já está no seu quarto.`, "ok"); atualizar(); } });
    if (i.tipo === "roupa") { const usa = v.roupa[i.espaco] === i.id; return btn(usa ? "Tirar" : "Vestir", { sm: true, onClick: async () => { await vestir(m, i, !usa); atualizar(); } }); }
    return btn("Decorar", { sm: true, onClick: () => m.abrir("quarto") });
  };
  const pinta = () => {
    pes = []; olho?.disconnect(); const todos = m.d.loja.filter((i) => i.tipo === t), v = m.d.voce, meu = new Set(v.inventario.map((c) => c.item));
    const itens = todos.filter((i) => !filtro || (filtro === "posso" ? i.preco <= v.saldo && !meu.has(i.id) : i.espaco === filtro)); if (ordem !== "loja") itens.sort((a, b) => (a.preco - b.preco) * (ordem === "barato" ? 1 : -1));
    const chip = (k, r) => h("button", { type: "button", "aria-pressed": String(filtro === k), onclick: () => { filtro = k; pinta(); } }, r), ord = h("select", { "aria-label": "Ordem", onchange: () => { ordem = ord.value; pinta(); } }, [["loja", "Ordem da loja"], ["barato", "Menor preço"], ["caro", "Maior preço"]].map(([k, r]) => h("option", { value: k, selected: k === ordem }, r)));
    clear(corpo, h("div.mu-abas", { role: "tablist" }, tipos.map(([k, r]) => h("button", { type: "button", role: "tab", "aria-selected": String(k === t), onclick: () => { t = k; filtro = ""; pinta(); } }, r))),
      h("div.mu-opcoes.mu-filtros", { role: "group", "aria-label": "Tipo de item" }, chip("", `Tudo (${todos.length})`), ESPACOS[t].filter(([e]) => todos.some((i) => i.espaco === e)).map(([e, r]) => chip(e, r)), chip("posso", "Posso comprar"), ord),
      itens.length ? h("div.mu-loja", itens.map((i) => {
        const donos = m.d.agentes.filter((a) => Object.values(a.roupa).includes(i.id) || Object.values(a.quarto).includes(i.id)), pe = h("div.mu-loja-acao"); pes.push(() => clear(pe, acao(i)));
        return h("article", foto(i), h("b", i.nome), h("span", i.estilo), h("footer", moeda(i.preco), donos.length ? h("span", { title: donos.map((d) => d.nome).join(", ") }, `${donos.length} usando`) : null), pe);
      })) : vazio("Nada aqui cabe no seu saldo por enquanto."));
    // A foto de cada item só é feita quando ele chega perto da tela.
    olho = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { olho.unobserve(e.target); m.cena.fotoItem(e.target.item, e.target); } }, { rootMargin: "250px" }); for (const c of corpo.querySelectorAll(".mu-foto-item")) olho.observe(c);
    atualizar();
  }; pinta(); m.aoMim = atualizar;
  return { titulo: "Loja", largo: true, corpo: [h("div.mu-saldo", h("span", "Seu saldo"), saldo), h("p.mu-nota", "Você ganha 20% do valor de cada tarefa que um agente conclui, sem tirar nada dele. Os agentes também compram aqui, com o próprio saldo e o próprio gosto."), corpo] };
}
const vestir = (m, i, sim) => m.salvarMim((v) => { const r = { ...v.roupa }; if (sim) r[i.espaco] = i.id; else delete r[i.espaco]; return { roupa: r }; });

// ------------------------------------------------------------------ você: visual e quarto
const CABELO = { curto: "Curto", medio: "Médio", longo: "Longo", coque: "Coque", cacheado: "Cacheado", raspado: "Raspado", topete: "Topete" };
const PARTES = [["tronco", "Tronco"], ["pernas", "Pernas"], ["pes", "Pés"], ["cabeca", "Cabeça"], ["rosto", "Rosto"], ["acessorio", "Acessório"]];
const CORES_QUARTO = ["#F4EFE4", "#E6A68F", "#D9B974", "#A9C3A0", "#8FB3C4", "#B7A6CC", "#C98B9A", "#6A8E7F", "#4F6D8F", "#5A5350"];
/** Fileira de cores prontas, com uma cor livre no fim. */
function cores(rotulo, lista, atual, escolher) {
  const livre = h("input", { type: "color", value: atual, "aria-label": `${rotulo}: outra cor`, title: "Outra cor", onchange: () => escolher(livre.value) });
  return h("div.mu-campo", h("span", rotulo), h("div.mu-cores", { role: "group", "aria-label": rotulo }, lista.map((c, i) => h("button", { type: "button", "aria-pressed": String(c.toLowerCase() === atual.toLowerCase()), "aria-label": `${rotulo}, opção ${i + 1}`, style: { background: c }, onclick: () => escolher(c) })), livre));
}
async function visual(m, aba = "visual") {
  const foto = h("canvas.mu-foto.inteira", { width: 320, height: 400, role: "img", "aria-label": "Seu personagem" }), saldo = h("div.mu-numeros"), abas = h("div.mu-abas", { role: "tablist" }), corpo = h("div");
  const ap = async (d) => { try { await m.salvarMim({ aparencia: d }); } catch (e) { toastError(e); } pinta(); };
  const A = {
    visual: ["Aparência", () => { const { aparencia: a, opcoes: o } = m.d.voce, alt = h("input", { type: "range", min: 85, max: 115, value: Math.round(a.altura * 100), "aria-label": "Altura", onchange: () => ap({ altura: alt.value / 100 }) });
      return [cores("Pele", o.peles, a.pele, (c) => ap({ pele: c })), h("div.mu-campo", h("span", "Cabelo"), h("div.mu-opcoes", { role: "group", "aria-label": "Cabelo" }, o.cabelos.map((c) => h("button", { type: "button", "aria-pressed": String(c === a.cabelo), onclick: () => ap({ cabelo: c }) }, CABELO[c] || c)))),
        cores("Cor do cabelo", o.tintas, a.corCabelo, (c) => ap({ corCabelo: c })), h("label.mu-campo", h("span", "Altura"), alt),
        cores("Camisa básica", ["#D97757", "#6A8E7F", "#4F7CAC", "#B5838D", "#C99A2E", "#7D6B91", "#F2EDE4"], a.cores[0], (c) => ap({ cores: [c, a.cores[1]] })), cores("Calça básica", ["#2F3A4A", "#3B3A36", "#2B2D3A", "#4A3B45", "#3E2F25", "#B39B75", "#6F6A68"], a.cores[1], (c) => ap({ cores: [a.cores[0], c] })),
        h("p.mu-nota", "A camisa e a calça básicas aparecem quando você não está usando roupa da loja.")]; }],
    roupas: ["Roupas", () => { const v = m.d.voce, meus = v.inventario.map((c) => m.item(c.item)).filter((i) => i?.tipo === "roupa");
      return [PARTES.map(([e, r]) => { const l = meus.filter((i) => i.espaco === e); return l.length ? h("div.mu-campo", h("span", r), h("div.mu-opcoes", { role: "group", "aria-label": r }, l.map((i) => { const usa = v.roupa[e] === i.id; return h("button", { type: "button", "aria-pressed": String(usa), onclick: async () => { try { await vestir(m, i, !usa); } catch (x) { toastError(x); } pinta(); } }, h("i", { style: { background: i.cor } }), i.nome); }))) : null; }),
        meus.length ? h("p.mu-nota", "Clique para vestir ou tirar.") : vazio("Você ainda não comprou roupas."), btn("Ir à loja", { sm: true, onClick: () => m.abrir("loja", "roupa") })]; }],
    extrato: ["Moedas", () => (m.d.voce.transacoes.length ? m.d.voce.transacoes.map(transEl) : vazio("Suas moedas aparecem aqui quando um agente concluir uma tarefa."))],
  };
  const pinta = () => { m.cena.fotoMinha(foto); clear(saldo, moeda(m.d.voce.saldo)); clear(abas, Object.entries(A).map(([k, [t]]) => h("button", { type: "button", role: "tab", "aria-selected": String(k === aba), onclick: () => { aba = k; pinta(); } }, t))); clear(corpo, A[aba][1]()); }; if (!A[aba]) aba = "visual"; pinta(); m.aoMim = () => clear(saldo, moeda(m.d.voce.saldo));
  return { corpo: [h("div.mu-eu", foto, saldo), corpo] };
}
async function quarto(m) {
  const sel = h("div.mu-cartao"), lista = h("div"), tintas = h("div");
  const seguro = (f) => async () => { try { await f(); } catch (e) { toastError(e); } pinta(); };
  const pinta = () => {
    const v = m.d.voce, id = m.cena.movelSel, it = id && m.cena.meuItem(id), usados = new Set(v.moveis.map((x) => x.item)), meus = [...v.basicos, ...v.inventario.map((c) => m.item(c.item)).filter((i) => i?.tipo === "quarto")], guardados = meus.filter((i) => !usados.has(i.id));
    clear(sel, it ? [h("b", it.nome), h("p.mu-meta", m.cena.podeGirar(id) ? "Arraste para mudar de lugar." : "Arraste até outra parede."), m.cena.podeGirar(id) ? btn("Girar (R)", { sm: true, onClick: () => m.girarMovel() }) : null, btn("Guardar (Del)", { sm: true, onClick: () => m.guardarMovel() })] : [h("b", "Clique em um móvel"), h("p.mu-meta", "Depois arraste para mudar de lugar. O botão direito gira a vista.")]);
    clear(lista, secao("No quarto", v.moveis.length ? h("div.mu-opcoes", v.moveis.map((x) => { const i = m.cena.meuItem(x.item); return h("button", { type: "button", "aria-pressed": String(x.item === id), onclick: () => { m.cena.marcar(x.item); pinta(); } }, h("i", { style: { background: i.cor } }), i.nome); })) : vazio("O quarto está vazio.")),
      secao("Guardados", guardados.length ? h("div.mu-opcoes", guardados.map((i) => h("button", { type: "button", title: "Colocar no quarto", onclick: seguro(async () => { await m.salvarMim((q) => ({ moveis: [...q.moveis, q.lugares[i.id]] })); m.cena.marcar(i.id); }) }, h("i", { style: { background: i.cor } }), i.nome))) : vazio("Nada guardado."), h("div.mu-acoes", btn("Comprar móveis", { sm: true, onClick: () => m.abrir("loja", "quarto") }))));
    clear(tintas, secao("Cores", cores("Parede", CORES_QUARTO, v.parede, (c) => seguro(() => m.salvarMim({ parede: c }))()), cores("Piso", ["#F1DACB", "#E3CDAE", "#B98A5A", "#7A5638", "#EDE6D8", "#C9D6C3", "#AFC3CF", "#5A5350"], v.piso, (c) => seguro(() => m.salvarMim({ piso: c }))())));
  };
  pinta(); m.aoMovel = pinta;
  return { titulo: "Meu quarto", corpo: [h("div.mu-acoes.topo", btn("Ver de cima", { sm: true, onClick: () => { m.cena.decorar(false); m.cena.decorar(true); pinta(); } }), btn("Entrar no quarto", { sm: true, onClick: () => m.cena.entrarNoQuarto() })), sel, lista, tintas] };
}
async function placar(m) {
  const l = [...m.d.agentes].sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome)), com = l.filter((a) => a.pontos > 0);
  return { titulo: "Placar geral", largo: true, corpo: [h("p.mu-nota", "Pontos = 10 x importância + 6 x complexidade, 8 por tarefa em equipe e 25 por conquista. Tudo medido em tarefas reais."),
    com.length ? h("ol.mu-placar", com.map((a, i) => h("li", h("button", { type: "button", onclick: () => m.abrir("agente", a.id) }, h("em", i + 1), h("div", h("b", a.nome), h("span", `${a.feitos.tarefas} ${a.feitos.tarefas === 1 ? "tarefa" : "tarefas"}, ${a.papel}`)), h("div.mu-selos", a.conquistas.map((c) => { const q = m.d.conquistas.find((x) => x.id === c.id); return h("i", { title: q.nome, style: { background: q.cor } }); })), moeda(a.saldo), h("strong", fmtInt(a.pontos)))))) : vazio("O placar começa vazio. O primeiro agente que concluir uma tarefa real abre a lista."),
    secao("Conquistas da casa", h("div.mu-conq", m.d.conquistas.map((c) => { const q = m.d.agentes.filter((a) => a.conquistas.some((x) => x.id === c.id)); return h(`div${q.length ? ".tem" : ""}`, h("i", { style: `--c:${c.cor}` }), h("b", c.nome), h("span", q.length ? q.map((a) => a.nome).slice(0, 4).join(", ") + (q.length > 4 ? ` e mais ${q.length - 4}` : "") : c.descricao)); })))] };
}
export async function reunioes(m, pre = []) {
  const sel = new Set(pre), tema = h("textarea", { rows: 3, maxlength: 1000, placeholder: "Ex.: como dividir a entrega do novo site", "aria-label": "Assunto da reunião" }), busca = h("input", { type: "search", placeholder: "Buscar agente", "aria-label": "Buscar agente" }), lista = h("div.mu-escolha"), cont = h("span"), hist = h("div");
  const pinta = () => { const q = busca.value.toLowerCase(); cont.textContent = `${sel.size} de 6`; const l = m.d.agentes.filter((a) => sel.has(a.id) || `${a.nome} ${a.papel} ${a.espaco.nome}`.toLowerCase().includes(q)).sort((a, b) => sel.has(b.id) - sel.has(a.id)).slice(0, 40); clear(lista, l.map((a) => { const i = h("input", { type: "checkbox", checked: sel.has(a.id), onchange: () => { if (i.checked && sel.size >= 6) { i.checked = false; toast("A mesa tem 6 lugares."); return; } if (i.checked) sel.add(a.id); else sel.delete(a.id); pinta(); } }); return h("label", i, h("b", a.nome), h("span", `${a.papel}, ${a.espaco.nome}`)); })); }; busca.addEventListener("input", pinta); pinta();
  const historico = async () => { const r = await api.get("/api/mundo/reunioes"); clear(hist, r.itens.length ? r.itens.map((x, i) => h("details.mu-ata", { open: i === 0 }, h("summary", h("b", x.tema), h("span", `${{ andamento: "Acontecendo agora", concluida: "Concluída", falhou: "Interrompida" }[x.estado]}, ${fmtAgo(x.em)}`)), h("p.mu-meta", x.participantes.map((p) => nome(m, p)).join(", ")), x.falas.map((f) => falaEl(m, { de: f.agente, para: "", texto: f.texto, em: x.em })), x.falando ? h("div.mu-pensando", h("i"), `${nome(m, x.falando)} está com a palavra`) : null, x.ata ? h("div.mu-ata-txt", h("h4", x.estado === "concluida" ? "Ata" : "O que aconteceu"), markdown(x.ata)) : null)) : vazio("Nenhuma reunião ainda.")); }; await historico(); m.aoReuniao = historico;
  return { titulo: "Reuniões", largo: true, corpo: [h("p.mu-nota", "Os escolhidos vão para a sala e cada um fala pela própria sessão de trabalho. Quem estiver com o terminal desligado é ligado. No fim sai uma ata."), h("label.mu-campo", h("span", "Assunto"), tema), h("div.mu-cab-escolha", h("span", "Participantes"), cont, busca), lista,
    btn("Começar reunião", { kind: "primary", onClick: async () => { if (sel.size < 2) { toast("Escolha pelo menos 2 agentes."); return; } const dorm = [...sel].filter((x) => !m.est(x)?.ligado); if (dorm.length && !(await confirmDialog({ title: "Ligar para a reunião", message: `${dorm.map((x) => nome(m, x)).join(", ")} ${dorm.length > 1 ? "estão" : "está"} com o terminal desligado. Ligar agora usa o seu plano do Claude.`, confirmLabel: "Ligar e começar" }))) return; const r = await api.post("/api/mundo/reunioes", { participantes: [...sel], tema: tema.value }); toast("Reunião começou."); m.cena.verPredio("reunioes"); sel.clear(); tema.value = ""; pinta(); await historico(); void r; } }), secao("Histórico", hist)] };
}
export async function skills(m) {
  const [r, p] = await Promise.all([api.get("/api/mundo/skills"), api.get("/api/mundo/skills/plano")]); const busca = h("input", { type: "search", placeholder: "Buscar skill", "aria-label": "Buscar skill" }), lista = h("div"), quem = new Map(); for (const a of m.d.agentes) for (const s of a.skills) quem.set(s.nome, [...(quem.get(s.nome) || []), a.nome]);
  const pinta = () => { const q = busca.value.toLowerCase(); clear(lista, m.d.categorias.map((c) => { const l = r.itens.filter((s) => s.categoria === c.id && `${s.nome} ${s.descricao}`.toLowerCase().includes(q)); return l.length ? h("details.mu-cat", { open: !!q }, h("summary", h("i", { style: { background: c.cor } }), h("b", c.nome), h("span", l.length)), l.map((s) => h("div.mu-linha", medalha(s.nome, c, 30), h("div", h("b", s.nome), h("p", s.descricao.slice(0, 180)), h("p.mu-meta", `Versão ${s.versao}, atualizada ${fmtDate(s.mudou, false)}${quem.has(s.nome) ? `, com ${quem.get(s.nome).join(", ")}` : ""}`))))) : null; })); }; busca.addEventListener("input", pinta); pinta();
  const mover = async (alvo) => { const org = alvo === "organizar"; if (!(await confirmDialog({ title: org ? "Organizar numa pasta só" : "Voltar como era", message: org ? `${p.itens.length} skills vão para ${p.central}, separadas por categoria. No endereço antigo fica um atalho, então nada deixa de funcionar. Dá para desfazer.` : "As skills voltam para o endereço original.", detail: org ? p.itens.map((i) => `${i.categoria}  <-  ${i.nome}`).join("\n") : null, confirmLabel: org ? "Organizar" : "Desfazer" }))) return; const x = await api.post(`/api/mundo/skills/${alvo}`, { nonce: await confirmNonce("yggdrasil_skills", alvo) }); toast(`${x.movidas ?? x.devolvidas} skills movidas.${x.falhas.length ? ` ${x.falhas.length} ficaram no lugar: ${x.falhas[0].erro}` : ""}`, x.falhas.length ? "warn" : "ok"); m.abrir("skills"); };
  return { titulo: "Biblioteca de skills", largo: true, corpo: [h("div.mu-cartao", h("b", p.itens.length ? `${p.itens.length} de ${p.total} skills ainda fora da pasta única` : `As ${p.total} skills estão numa pasta só`), h("p", h("code.mu-cam", p.central)), p.itens.length ? btn("Ver plano e organizar", { sm: true, onClick: () => mover("organizar") }) : null, p.organizadas ? btn("Desfazer", { sm: true, kind: "ghost", onClick: () => mover("desfazer") }) : null), busca, lista] };
}
async function livro(m, qual) {
  const r = await api.get("/api/mundo/livro");
  if (qual === "tarefas") return { corpo: [h("p.mu-nota", "Cada recompensa nasce de uma tarefa concluída e medida: importância, complexidade e quanto cada um fez."), r.tarefas.length ? r.tarefas.map((t) => tarefaEl(m, t)) : vazio("Nenhuma tarefa concluída ainda.")] };
  return { corpo: r.transacoes.length ? r.transacoes.map((t) => h("div.mu-linha", h("div", h("b", `${nome(m, t.agente)}: ${t.descricao}`), h("time", fmtDate(t.em))), h(`span.mu-valor.${t.valor < 0 ? "menos" : "mais"}`, `${t.valor > 0 ? "+" : ""}${fmtInt(t.valor)}`))) : vazio("Nenhuma moeda ganha ou gasta ainda.") };
}
/** Painel com abas: cada aba é outro painel. */
async function abas(m, painel, lista, atual, faz) {
  const r = await faz(atual); return { titulo: r.titulo, largo: r.largo, corpo: [h("div.mu-abas", { role: "tablist" }, lista.map(([k, n]) => h("button", { type: "button", role: "tab", "aria-selected": String(k === atual), onclick: () => m.abrir(painel, k) }, n))), r.corpo] };
}
export async function voce(m, aba = "visual", ...arg) {
  const l = [["visual", "Visual"], ["roupas", "Roupas"], ["quarto", "Quarto"], ["loja", "Loja"], ["extrato", "Moedas"]]; if (!l.some(([k]) => k === aba)) aba = "visual";
  return { ...(await abas(m, "voce", l, aba, (k) => (k === "loja" ? loja(m, ...arg) : k === "quarto" ? quarto(m) : visual(m, k)))), titulo: "Você" };
}
export async function historico(m, aba = "placar") {
  if (!["placar", "tarefas", "moedas"].includes(aba)) aba = "placar";
  return { ...(await abas(m, "historico", [["placar", "Placar"], ["tarefas", "Tarefas"], ["moedas", "Moedas"]], aba, (k) => (k === "placar" ? placar(m) : livro(m, k)))), titulo: "Histórico", largo: true };
}
export async function ajustes(m, aba = "mundo") {
  if (!["mundo", "voz", "teclas"].includes(aba)) aba = "mundo"; const r = await ajustesMundo(m);
  return { ...(await abas(m, "ajustes", [["mundo", "Mundo"], ["voz", "Voz"], ["teclas", "Teclas"]], aba, async (k) => ({ corpo: r[k] }))), titulo: "Ajustes" };
}
async function ajustesMundo(m) {
  const c = m.d.config, ia = m.p.ia, n = h("input", { type: "text", value: c.nome || "", maxlength: 40, placeholder: "Seu nome" }), aut = h("input", { type: "checkbox", checked: c.autonomia }), lim = h("input", { type: "number", min: 0, max: 200, value: c.limiteDia }), v = m.voz.info;
  return { mundo: [h("div.mu-cartao", h("b", "Aparência"), h("p", "Cor do aplicativo, tamanho das letras, contraste e qualidade do 3D."), btn("Mudar aparência", { sm: true, onClick: painelAparencia })), h("label.mu-campo", h("span", "Como os agentes veem você"), n), h("label.mu-check", aut, h("div", h("b", "Vida própria"), h("p", "Quem está livre compra na loja pelo próprio gosto, sem gastar tokens. O modelo mais leve do Claude só entra para escrever a personalidade de agente novo e quando você convida alguém para a loja."))), h("label.mu-campo", h("span", "Máximo de usos do Claude por dia"), lim), h("p.mu-nota", `Hoje: ${ia.usadas} de ${ia.limite}.`),
    btn("Salvar", { kind: "primary", sm: true, onClick: async () => { m.d.config = await api.put("/api/mundo/config", { nome: n.value, autonomia: aut.checked, limiteDia: Number(lim.value) }); toast("Ajustes salvos.", "ok"); } }),
    h("div.mu-cartao", h("b", "Dados, backups e importação"), h("p", "Ficam na Oficina, em Ajustes."), btn("Ir para a Oficina", { sm: true, onClick: () => m.classico() })), runas()],
    voz: [h("p.mu-nota", "Roda toda neste computador, na placa de vídeo. Na primeira vez baixa 1,6 GB para entender a sua fala."), h("p", v.ligada ? v.etapa || "Ligada" : v.disponivel ? "Desligada" : "Não instalada. O passo a passo está em docs/voz.md."), v.erro ? h("p.mu-erro", v.erro) : null, v.disponivel ? btn(v.ligada ? "Desligar voz" : "Ligar voz", { sm: true, onClick: async () => { await (v.ligada ? m.voz.desligar() : m.voz.ligar()); m.abrir("ajustes", "voz"); } }) : null],
    teclas: h("dl.mu-teclas", [["Alt+1 a Alt+6", "trocar o jeito de ver"], ["Alt+M, Alt+O", "Mundo e Oficina"], ["1, 2, 3", "de cima, caminhar e meus olhos"], ["N", "segurar para ver todos os nomes"], ["W A S D", "andar (Shift corre)"], ["E", "usar o que está perto: árvore, runa, fogo, banco, porta"], ["Espaço", "pular"], ["G, H", "acenar e comemorar"], ["Clique no chão", "caminhar até lá"], ["Duplo clique", "na vista de cima, descer naquele ponto"], ["Botão direito", "girar a vista de cima"], ["M", "mostrar o mapa"], ["F", "modo foto"], ["Enter", "escrever para quem está ouvindo"], ["V", "segurar para falar"], ["R, Del", "girar e guardar o móvel, no seu quarto"], ["Esc", "fechar o painel"]].map(([a, b]) => [h("dt", a), h("dd", b)])) };
}
const runas = () => { let l = []; try { l = JSON.parse(localStorage.getItem("yggdrasil.runas")) || []; } catch { /* nenhuma ainda */ } return h("p.mu-nota", l.length ? `Runas descobertas na praça: ${l.join(", ")}.` : "Há pedras rúnicas em volta da praça. Chegue perto e aperte E."); };
