"use strict";
(() => {
  const DATA = window.COURSE_DATA;
  if (!DATA) { document.getElementById("main").textContent = "Dados do curso não encontrados. Rode: python -X utf8 site/build.py"; return; }
  const MODS = DATA.modules;
  const byFile = Object.fromEntries(MODS.map(m => [m.file, m]));
  const byId = Object.fromEntries(MODS.map(m => [m.id, m]));

  // ---------- armazenamento local (conveniência por visitante) ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem("zbx-curso:" + k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem("zbx-curso:" + k, JSON.stringify(v)); } catch { /* sem armazenamento: segue em memória */ } }
  };
  const state = { checks: store.get("checks", {}), done: store.get("done", {}), vars: store.get("vars", {}) };

  // ---------- variáveis personalizáveis ----------
  const VARS = [
    { id: "dominio", label: "Domínio da empresa", def: "empresa.com.br", re: /^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i, err: "Ex.: minhaempresa.com.br" },
    { id: "ippub", label: "IP público fixo", def: "203.0.113.10", re: /^(\d{1,3}\.){3}\d{1,3}$/, err: "IPv4, ex.: 200.150.10.20" },
    { id: "ipsrv", label: "IP do servidor Zabbix (LAN)", def: "192.168.10.10", re: /^(\d{1,3}\.){3}\d{1,3}$/, err: "IPv4, ex.: 192.168.1.50" },
    { id: "cliente", label: "Cliente (nome curto)", def: "CLIENTEA", re: /^[A-Za-z0-9_-]{2,24}$/, err: "Letras, números, _ ou -" },
    { id: "ipprx", label: "IP do proxy do cliente", def: "10.20.0.5", re: /^(\d{1,3}\.){3}\d{1,3}$/, err: "IPv4, ex.: 192.168.0.5" }
  ];
  const activeVars = () => VARS.filter(v => { const val = (state.vars[v.id] || "").trim(); return val && val !== v.def && v.re.test(val); });
  function applyVars(md) {
    let out = md;
    for (const v of activeVars()) {
      const val = state.vars[v.id].trim();
      if (v.id === "cliente") out = out.split("CLIENTEA").join(val.toUpperCase()).split("clientea").join(val.toLowerCase());
      else out = out.split(v.def).join(val);
    }
    return out;
  }

  // ---------- progresso ----------
  const checkedCount = m => { let c = 0; for (let i = 0; i < m.tasks; i++) if (state.checks[m.id + ":" + i]) c++; return c; };
  const modPct = m => state.done[m.id] ? 100 : (m.tasks ? Math.round(100 * checkedCount(m) / m.tasks) : 0);
  function overall() {
    const doneMods = MODS.filter(m => state.done[m.id]).length;
    const pct = Math.round(MODS.reduce((s, m) => s + modPct(m) * m.tempo, 0) / MODS.reduce((s, m) => s + m.tempo, 0));
    return { doneMods, pct };
  }
  function statusChip(m) {
    const p = modPct(m);
    if (p === 100) return '<span class="chip ok">OK · concluído</span>';
    if (p > 0) return `<span class="chip prog">${p}% em andamento</span>`;
    return '<span class="chip">não iniciado</span>';
  }
  function dotHtml(m) {
    const p = modPct(m);
    if (p === 100) return '<span class="dot done" aria-label="concluído"></span>';
    if (p > 0) return `<span class="dot partial" style="--p:${p}%" aria-label="${p}%"></span>`;
    return '<span class="dot" aria-label="não iniciado"></span>';
  }
  function refreshProgress() {
    const o = overall();
    document.getElementById("overall-txt").textContent = o.pct + "%";
    document.getElementById("overall-bar").style.width = o.pct + "%";
    for (const m of MODS) {
      const d = document.querySelector(`[data-route="${m.id}"] .slot`);
      if (d) d.innerHTML = dotHtml(m);
    }
  }

  // ---------- navegação lateral ----------
  document.getElementById("mod-nav").innerHTML = MODS.map(m =>
    `<a class="navlink" href="#${m.id}" data-route="${m.id}"><span class="n">${m.num}</span><span>${m.short}${m.num === "06" ? ' <span class="star" title="Módulo central">★</span>' : ""}</span><span class="slot"></span></a>`
  ).join("");

  // ---------- markdown ----------
  const slug = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const WIKI = /(!)?\[\[([^\]|#\\]+)(#[^\]|\\]*)?(?:\\?\|([^\]]+))?\]\]/g;
  function routeFor(target) {
    if (byFile[target]) return byFile[target].id;
    if (/^gloss/i.test(target)) return "glossario";
    if (/^in[ií]cio$/i.test(target) || /\.base$/.test(target)) return "inicio";
    return null;
  }
  function preprocess(md) {
    return md.replace(WIKI, (all, embed, target, anchor, label) => {
      if (embed) return "";
      target = target.trim();
      const r = routeFor(target);
      const text = (label || (byFile[target] ? `Módulo ${byFile[target].num}` : target)).trim();
      if (!r) return text;
      const a = anchor ? "~" + slug(anchor.slice(1)) : "";
      return `[${text}](#${r}${a})`;
    });
  }
  const CALLOUT_TITLES = { warning: "Atenção", tip: "Dica", info: "Info", note: "Nota", abstract: "Resumo", example: "Exemplo" };

  function enhance(root, modId) {
    root.querySelectorAll("a[href^='#']").forEach(a => {
      const [r, anchor] = a.getAttribute("href").slice(1).split("~");
      a.classList.add("mod-ref");
      a.setAttribute("href", "#" + r);
      if (anchor) a.dataset.anchor = anchor;
    });
    root.querySelectorAll("a[href^='http']").forEach(a => { a.target = "_blank"; a.rel = "noopener"; });
    root.querySelectorAll("h2, h3").forEach(h => { h.id = slug(h.textContent); });
    root.querySelectorAll("table").forEach(t => { const w = document.createElement("div"); w.className = "table-wrap"; t.replaceWith(w); w.appendChild(t); });
    root.querySelectorAll("blockquote").forEach(bq => {
      const p = bq.querySelector("p");
      const m = p && p.innerHTML.match(/^\[!(\w+)\]\s*([^\n<]*)\n?/);
      const div = document.createElement("div");
      const type = m ? m[1].toLowerCase() : "tip";
      div.className = "callout " + type;
      if (m) { p.innerHTML = p.innerHTML.slice(m[0].length); if (!p.textContent.trim() && !p.children.length) p.remove(); }
      div.innerHTML = `<div class="callout-title">${(m && m[2].trim()) || CALLOUT_TITLES[type] || "Nota"}</div>` + bq.innerHTML;
      bq.replaceWith(div);
    });
    root.querySelectorAll("pre > code").forEach(code => {
      const pre = code.parentElement;
      const lang = (code.className.match(/language-(\S+)/) || [])[1] || "";
      const wrap = document.createElement("div");
      wrap.className = "code" + (lang ? "" : " diagram");
      wrap.innerHTML = `<div class="code-bar"><span>${lang || "diagrama"}</span><button class="copy" type="button">Copiar</button></div>`;
      pre.replaceWith(wrap); wrap.appendChild(pre);
      if (lang && window.hljs && hljs.getLanguage(lang)) { try { hljs.highlightElement(code); } catch { /* sem destaque */ } }
    });
    let i = 0;
    root.querySelectorAll("li > input[type=checkbox]").forEach(cb => {
      const li = cb.parentElement;
      const key = modId + ":" + i++;
      li.classList.add("task");
      const span = document.createElement("span");
      while (cb.nextSibling) span.appendChild(cb.nextSibling);
      li.appendChild(span);
      cb.disabled = false; cb.dataset.key = key;
      cb.checked = !!state.checks[key];
      cb.setAttribute("aria-label", span.textContent.trim().slice(0, 80));
      li.classList.toggle("checked", cb.checked);
    });
  }

  function render(md, modId) {
    const div = document.createElement("div");
    div.className = "prose";
    div.innerHTML = marked.parse(preprocess(applyVars(md)), { gfm: true });
    enhance(div, modId);
    return div;
  }

  // ---------- views ----------
  const main = document.getElementById("main");
  function varsHint() {
    const a = activeVars();
    return a.length
      ? `Comandos personalizados com: ${a.map(v => `<code>${escapeHtml(state.vars[v.id])}</code>`).join(" ")} · <a href="#inicio" data-anchor="seus-valores">editar</a>`
      : `Comandos com valores de exemplo · <a href="#inicio" data-anchor="seus-valores">usar os seus valores</a>`;
  }
  const escapeHtml = s => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function viewModule(m) {
    const idx = MODS.indexOf(m);
    const prev = MODS[idx - 1], next = MODS[idx + 1];
    const page = document.createElement("div");
    page.className = "page";
    const art = document.createElement("article");
    const pre = m.pre.map(id => `<a href="#${id}">Módulo ${byId[id].num}</a>`).join(", ") || "nenhum";
    art.innerHTML = `
      <header class="mod-head">
        <div class="eyebrow">Módulo ${m.num} de ${MODS[MODS.length - 1].num}${m.num === "06" ? " · módulo central" : ""}${m.optional ? " · opcional" : ""}</div>
        <h1>${escapeHtml(m.titulo)}</h1>
        <div class="meta"><span class="chip">⏱ ~${m.tempo} min</span><span class="chip">nível ${m.nivel}</span><span id="status-chip">${statusChip(m)}</span><span>Pré-requisitos: ${pre}</span></div>
        <div class="mod-actions">
          <button class="btn" id="done-btn" type="button"></button>
          <span class="vars-hint">${varsHint()}</span>
        </div>
      </header>`;
    const body = render(m.md, m.id);
    art.appendChild(body);
    const lastCheck = [...body.querySelectorAll("h2")].find(h => /checklist/i.test(h.textContent));
    if (lastCheck && m.tasks) { const s = document.createElement("span"); s.className = "checklist-score"; s.id = "check-score"; lastCheck.appendChild(s); }
    art.insertAdjacentHTML("beforeend", `<nav class="pager" aria-label="Navegação entre módulos">
      ${prev ? `<a href="#${prev.id}"><small>← Anterior</small>${prev.num} · ${escapeHtml(prev.short)}</a>` : "<span></span>"}
      ${next ? `<a class="next" href="#${next.id}"><small>Próximo →</small>${next.num} · ${escapeHtml(next.short)}</a>` : ""}
    </nav>`);
    page.appendChild(art);
    const heads = [...body.querySelectorAll("h2")];
    if (heads.length > 2) {
      const toc = document.createElement("aside");
      toc.className = "toc";
      toc.innerHTML = "<h3>Nesta página</h3>" + heads.map(h => `<button type="button" data-anchor="${h.id}">${escapeHtml(h.textContent.replace(/\d+\/\d+$/, ""))}</button>`).join("");
      page.appendChild(toc);
    } else page.classList.add("no-toc");
    main.replaceChildren(page);
    updateModuleState(m);
  }
  function updateModuleState(m) {
    const btn = document.getElementById("done-btn");
    if (btn) {
      const d = !!state.done[m.id];
      btn.textContent = d ? "✓ Concluído — desmarcar" : "Marcar módulo como concluído";
      btn.classList.toggle("done-on", d);
      btn.setAttribute("aria-pressed", String(d));
    }
    const chip = document.getElementById("status-chip"); if (chip) chip.innerHTML = statusChip(m);
    const score = document.getElementById("check-score"); if (score) score.textContent = `${checkedCount(m)}/${m.tasks}`;
    refreshProgress();
  }

  function viewHome() {
    const o = overall();
    const nextMod = MODS.find(m => modPct(m) < 100 && !m.optional) || MODS[0];
    const page = document.createElement("div");
    page.className = "page no-toc";
    page.innerHTML = `<article>
      <section class="hero">
        <div class="eyebrow">Zabbix 7.0 LTS · Ubuntu 24.04 · PostgreSQL + TimescaleDB</div>
        <h1>Um servidor central, um proxy em cada cliente.</h1>
        <p>Curso direto para consultoria de TI: do Linux zerado ao monitoramento multi-cliente com Nginx Proxy Manager, PSK, alertas no Telegram e Grafana.</p>
        <div class="hero-row">
          <a class="btn primary" href="#${nextMod.id}">${o.pct ? "Continuar" : "Começar"}: Módulo ${nextMod.num} →</a>
          <div class="big-progress"><div><span>${o.doneMods} de ${MODS.length} módulos concluídos</span><span>${o.pct}%</span></div><div class="bar"><i style="width:${o.pct}%"></i></div></div>
        </div>
      </section>
      <h2 class="section-title">Arquitetura</h2>
      <p class="section-sub">Proxy do cliente sai pela 10051 com PSK direto para o server. Web e Grafana passam pelo NPM.</p>
      <div id="arch"></div>
      <h2 class="section-title">Trilha</h2>
      <p class="section-sub">Progresso salvo neste navegador. Checklists dentro de cada módulo contam para a barra.</p>
      <div class="grid">${MODS.map(m => `
        <a class="card${m.num === "06" ? " core" : ""}" href="#${m.id}">
          <div class="row"><span class="n">MÓDULO ${m.num}${m.num === "06" ? " ★" : ""}${m.optional ? " · OPCIONAL" : ""}</span>${dotHtml(m)}</div>
          <h3>${escapeHtml(m.titulo)}</h3>
          <div class="m">~${m.tempo} min · ${m.nivel}</div>
          <div class="bar"><i style="width:${modPct(m)}%"></i></div>
        </a>`).join("")}
      </div>
      <h2 class="section-title" id="seus-valores">Seus valores</h2>
      <p class="section-sub">Preencha e todos os comandos do curso passam a usar seus dados reais, prontos para copiar.</p>
      <form class="vars" id="vars-form" novalidate>
        ${VARS.map(v => `<label for="var-${v.id}">${v.label}
          <input id="var-${v.id}" name="${v.id}" value="${escapeHtml(state.vars[v.id] || "")}" placeholder="${v.def}" spellcheck="false" autocomplete="off">
          <span class="err" id="err-${v.id}"></span></label>`).join("")}
        <div class="vars-actions"><button class="btn primary" type="submit">Aplicar nos comandos</button><button class="btn" type="button" id="vars-reset">Voltar aos exemplos</button><span id="vars-msg" role="status"></span></div>
      </form>
    </article>`;
    main.replaceChildren(page);
    page.querySelector("#arch").appendChild(document.getElementById("arch-tpl").content.cloneNode(true));
    const form = page.querySelector("#vars-form");
    form.addEventListener("submit", e => {
      e.preventDefault();
      let ok = true; const next = {};
      for (const v of VARS) {
        const inp = form.elements[v.id]; const val = inp.value.trim();
        const bad = val && !v.re.test(val);
        inp.setAttribute("aria-invalid", String(!!bad));
        form.querySelector("#err-" + v.id).textContent = bad ? v.err : "";
        if (bad) ok = false; else if (val) next[v.id] = val;
      }
      if (!ok) { form.querySelector("#vars-msg").textContent = "Corrija os campos marcados."; return; }
      state.vars = next; store.set("vars", next);
      form.querySelector("#vars-msg").textContent = `Aplicado: ${activeVars().length} valor(es) personalizados.`;
    });
    form.querySelector("#vars-reset").addEventListener("click", () => {
      state.vars = {}; store.set("vars", {});
      VARS.forEach(v => { form.elements[v.id].value = ""; form.elements[v.id].setAttribute("aria-invalid", "false"); form.querySelector("#err-" + v.id).textContent = ""; });
      form.querySelector("#vars-msg").textContent = "Valores de exemplo restaurados.";
    });
    refreshProgress();
  }

  function viewGlossary() {
    const page = document.createElement("div");
    page.className = "page no-toc";
    const art = document.createElement("article");
    art.innerHTML = `<header class="mod-head"><div class="eyebrow">Referência</div><h1>Glossário</h1></header>`;
    art.appendChild(render(DATA.glossario, "glossario"));
    page.appendChild(art);
    main.replaceChildren(page);
    refreshProgress();
  }

  // ---------- roteamento ----------
  let pendingAnchor = null;
  function scrollToAnchor(id) {
    const el = id && document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function route() {
    const r = (location.hash || "#inicio").slice(1);
    if (byId[r]) viewModule(byId[r]); else if (r === "glossario") viewGlossary(); else viewHome();
    document.querySelectorAll(".navlink").forEach(a => a.toggleAttribute("aria-current", a.dataset.route === (byId[r] || r === "glossario" ? r : "inicio")));
    document.querySelectorAll(".navlink[aria-current]").forEach(a => a.setAttribute("aria-current", "page"));
    closeMenu();
    if (pendingAnchor) { const a = pendingAnchor; pendingAnchor = null; requestAnimationFrame(() => scrollToAnchor(a)); }
    else window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);

  document.addEventListener("click", e => {
    const anchorBtn = e.target.closest("[data-anchor]");
    if (anchorBtn) {
      const href = anchorBtn.getAttribute("href");
      if (!href || href === location.hash) { e.preventDefault(); scrollToAnchor(anchorBtn.dataset.anchor); return; }
      pendingAnchor = anchorBtn.dataset.anchor;
      return;
    }
    const copy = e.target.closest(".copy");
    if (copy) {
      const code = copy.closest(".code").querySelector("code");
      const done = msg => { copy.textContent = msg; setTimeout(() => { copy.textContent = "Copiar"; }, 1500); };
      const selectFallback = () => { const range = document.createRange(); range.selectNodeContents(code); const s = getSelection(); s.removeAllRanges(); s.addRange(range); done("Ctrl+C"); };
      try { navigator.clipboard.writeText(code.textContent).then(() => done("Copiado"), selectFallback); } catch { selectFallback(); }
      return;
    }
    if (e.target.id === "done-btn") {
      const m = byId[location.hash.slice(1)];
      if (!m) return;
      state.done[m.id] = !state.done[m.id];
      if (!state.done[m.id]) delete state.done[m.id];
      store.set("done", state.done);
      updateModuleState(m);
    }
  });
  document.addEventListener("change", e => {
    const cb = e.target;
    if (!cb.dataset || !cb.dataset.key) return;
    if (cb.checked) state.checks[cb.dataset.key] = true; else delete state.checks[cb.dataset.key];
    store.set("checks", state.checks);
    cb.closest("li").classList.toggle("checked", cb.checked);
    const m = byId[cb.dataset.key.split(":")[0]];
    if (m) updateModuleState(m);
  });

  // ---------- menu móvel ----------
  const side = document.getElementById("side"), scrim = document.getElementById("scrim"), menuBtn = document.getElementById("menu-btn");
  function closeMenu() { side.classList.remove("open"); scrim.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); }
  menuBtn.addEventListener("click", () => { const o = !side.classList.contains("open"); side.classList.toggle("open", o); scrim.classList.toggle("open", o); menuBtn.setAttribute("aria-expanded", String(o)); });
  scrim.addEventListener("click", closeMenu);

  // ---------- busca ----------
  const norm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const INDEX = [];
  for (const m of MODS) {
    const parts = m.md.split(/\n(?=## )/);
    parts.forEach((p, i) => {
      const head = i === 0 ? m.titulo : p.split("\n")[0].replace(/^##\s*/, "");
      const text = p.replace(/```[\s\S]*?```/g, s => s).replace(/[#>*`|\[\]]/g, " ");
      INDEX.push({ id: m.id, num: m.num, head, anchor: i === 0 ? null : slug(head), text, ntext: norm(text) });
    });
  }
  INDEX.push({ id: "glossario", num: "Aa", head: "Glossário", anchor: null, text: DATA.glossario, ntext: norm(DATA.glossario) });
  const q = document.getElementById("q"), results = document.getElementById("results");
  function search() {
    const term = norm(q.value.trim());
    if (term.length < 2) { results.hidden = true; return; }
    const hits = INDEX.filter(e => e.ntext.includes(term)).slice(0, 14);
    results.innerHTML = hits.length ? hits.map(h => {
      const pos = h.ntext.indexOf(term);
      const snip = h.text.slice(Math.max(0, pos - 40), pos + 80).replace(/\s+/g, " ").trim();
      return `<button type="button" data-go="${h.id}" data-a="${h.anchor || ""}"><span class="r-path">${h.num} › ${escapeHtml(h.head)}</span><span class="r-snip">…${escapeHtml(snip)}…</span></button>`;
    }).join("") : `<div class="empty">Nada encontrado para “${escapeHtml(q.value.trim())}”.</div>`;
    results.hidden = false;
  }
  q.addEventListener("input", search);
  q.addEventListener("keydown", e => { if (e.key === "Escape") { q.value = ""; results.hidden = true; } });
  results.addEventListener("click", e => {
    const b = e.target.closest("[data-go]"); if (!b) return;
    results.hidden = true;
    const target = "#" + b.dataset.go;
    if (location.hash === target || (!location.hash && target === "#inicio")) scrollToAnchor(b.dataset.a);
    else { pendingAnchor = b.dataset.a || null; location.hash = target; }
  });
  document.addEventListener("click", e => { if (!e.target.closest(".search")) results.hidden = true; });
  document.addEventListener("keydown", e => { if (e.key === "/" && document.activeElement !== q && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); } });

  // ---------- tema claro/escuro (padrão: sistema) ----------
  const themeBtn = document.getElementById("theme-btn");
  function applyTheme(t) {
    if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    themeBtn.title = t === "dark" ? "Tema escuro (clique: claro)" : t === "light" ? "Tema claro (clique: sistema)" : "Tema do sistema (clique: escuro)";
  }
  applyTheme(store.get("theme", null));
  themeBtn.addEventListener("click", () => {
    const cur = store.get("theme", null);
    const next = cur === null ? "dark" : cur === "dark" ? "light" : null;
    store.set("theme", next);
    applyTheme(next);
  });

  route();
})();
