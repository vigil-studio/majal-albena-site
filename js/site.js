/* Majal Al-Bena — site behaviour. No framework. Content, links, photographs and the opening work without this file. */
(() => {
  "use strict";
  const d = document, html = d.documentElement;
  const mqReduce = matchMedia("(prefers-reduced-motion: reduce)");
  const onMQ = (mq, f) => { if (mq.addEventListener) mq.addEventListener("change", f); else if (mq.addListener) mq.addListener(f); };

  /* ---------------------------------------------------------- header */
  const head = d.querySelector("[data-head]");
  let solid = null;
  function headState() { const v = scrollY > 30; if (head && v !== solid) { solid = v; head.classList.toggle("is-solid", v); } }
  addEventListener("scroll", headState, { passive: true });
  headState();

  /* ---------------------------------------------------------- menu */
  const panel = d.querySelector("[data-menu]");
  const openBtn = d.querySelector("[data-menu-open]");
  const closeBtn = d.querySelector("[data-menu-close]");
  function focusables(root) { return [...root.querySelectorAll("a[href],button:not([disabled]),video[controls]")]; }
  function openMenu() {
    panel.hidden = false; openBtn.setAttribute("aria-expanded", "true");
    d.body.style.overflow = "hidden"; focusables(panel)[0].focus();
  }
  function closeMenu(ret = true) {
    panel.hidden = true; openBtn.setAttribute("aria-expanded", "false");
    d.body.style.overflow = ""; if (ret) openBtn.focus();
  }
  if (panel && openBtn) {
    openBtn.addEventListener("click", openMenu);
    closeBtn.addEventListener("click", () => closeMenu());
    d.addEventListener("keydown", e => {                                   // on the document: a click on an empty part of the panel takes the focus out of it
      if (panel.hidden) return;
      if (e.key === "Escape") { e.preventDefault(); closeMenu(); }
      if (e.key === "Tab") {
        const f = focusables(panel), first = f[0], last = f[f.length - 1];
        if (!panel.contains(d.activeElement)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
        else if (e.shiftKey && d.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && d.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    onMQ(matchMedia("(min-width: 1101px)"), m => { if (m.matches && !panel.hidden) closeMenu(false); });
  }

  /* ---------------------------------------------------------- motion
     Blocks that are still below the screen settle as they come in (10 px, 0.4 s, once; never faded). Whatever is on the
     first screen is never touched, whatever a jump passes over counts as seen, and without an observer or with reduced motion nothing is hidden at all. */
  if ("IntersectionObserver" in window && !mqReduce.matches) {
    const io = new IntersectionObserver(es => es.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
    }), { rootMargin: "1000000px 0px -2% 0px" });
    const group = (sel, step) => d.querySelectorAll(sel).forEach((el, i) => {
      if (el.getBoundingClientRect().top < innerHeight) return;
      el.classList.add("rise"); if (step) el.style.setProperty("--n", i % step); io.observe(el);
    });
    group(".prow .pc", 3); group(".sec-row,.ed-quote,.ed-photo,.ed-txt,.sectors-home .h-lg,.caps .h-lg,.certs-d,.gallery .g-it,.film-block,.scope,.band-contact .wrap", 0);
    group(".sxs li", 5); group(".figs .fig", 4); group(".partners li", 5);
    html.classList.add("fx");
    onMQ(mqReduce, m => { if (m.matches) html.classList.remove("fx"); });
    addEventListener("beforeprint", () => html.classList.remove("fx"));
  }

  /* ---------------------------------------------------------- ?perf: a small read-out for checking a real device */
  if (/[?&]perf\b/.test(location.search)) {
    const box = d.createElement("button"); box.type = "button";
    box.style.cssText = "position:fixed;z-index:99999;left:8px;bottom:8px;max-width:calc(100vw - 16px);padding:8px 10px;border:0;border-radius:6px;background:rgba(0,0,0,.82);color:#fff;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;text-align:left;direction:ltr;white-space:pre-wrap";
    const a = { n: 0, g50: 0, g100: 0, max: 0, last: 0, sc: 0, lcp: 0, cls: 0 };
    try {
      new PerformanceObserver(l => l.getEntries().forEach(x => { a.lcp = Math.round(x.startTime); })).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver(l => l.getEntries().forEach(x => { if (!x.hadRecentInput) a.cls += x.value; })).observe({ type: "layout-shift", buffered: true });
    } catch (e) { /* Safari: not measured */ }
    addEventListener("scroll", () => { a.sc = performance.now(); }, { passive: true });
    const tick = t => { if (a.last && t - a.sc < 250) { const dt = t - a.last; a.n++; if (dt > 50) a.g50++; if (dt > 100) a.g100++; if (dt > a.max) a.max = Math.round(dt); } a.last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const text = () => {
      const im = d.querySelector(".hero-pic img,.proj-lead img"), px = im && /-(\d+)\.\w+(\?|$)/.exec(im.currentSrc || "");
      return `V11  while scrolling: ${a.n} frames, pauses >50ms ${a.g50}, >100ms ${a.g100}, worst ${a.max}ms\nLCP ${a.lcp || "?"}ms  CLS ${a.cls.toFixed(3)}\n${im ? `main photo: ${px ? px[1] : "?"}px file in ${Math.round(im.getBoundingClientRect().width * devicePixelRatio)}px\n` : ""}${innerWidth}x${innerHeight} @${devicePixelRatio}\n${navigator.userAgent.replace(/^.*?\((.*?)\).*?((Version|Chrome|CriOS|Firefox|FxiOS|Edg)\/[\d.]+).*$/, "$1 $2")}\n(tap to copy)`;
    };
    setInterval(() => { box.textContent = text(); }, 500);
    box.addEventListener("click", () => { const t = text(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { box.style.background = "rgba(20,90,40,.9)"; }, () => { prompt("copy", t); }); });
    d.body.appendChild(box);
  }

  /* ---------------------------------------------------------- film player: loads only on request */
  const dlg = d.querySelector("[data-film-dlg]");
  if (dlg && typeof dlg.showModal === "function") {
    const v = dlg.querySelector("video"), title = dlg.querySelector(".film-dlg-t");
    let opener = null;
    d.addEventListener("click", e => {
      const a = e.target.closest("[data-film]"); if (!a) return;
      e.preventDefault(); opener = a;
      title.textContent = a.dataset.filmTitle || "";
      v.poster = a.dataset.filmPoster || ""; v.src = a.getAttribute("href");
      dlg.showModal();
      const p = v.play(); if (p && p.catch) p.catch(() => {});
      v.focus({ preventScroll: true });
    });
    const close = () => { if (dlg.open) dlg.close(); };
    dlg.querySelector("[data-film-close]").addEventListener("click", close);
    dlg.addEventListener("click", e => { if (e.target === dlg) close(); });
    dlg.addEventListener("close", () => {
      v.pause(); v.removeAttribute("src"); v.load();
      if (opener) opener.focus();
    });
  }

  /* ---------------------------------------------------------- projects filter */
  const chips = d.querySelectorAll("[data-filter]");
  if (chips.length) {
    const cards = d.querySelectorAll(".pc[data-ent]");
    const count = d.querySelector("[data-count] .num");
    chips.forEach(c => c.addEventListener("click", () => {
      const f = c.dataset.filter; let n = 0;
      chips.forEach(x => { const on = x === c; x.classList.toggle("is-on", on); x.setAttribute("aria-pressed", on); });
      cards.forEach(card => { const show = f === "*" || card.dataset.ent === f; card.hidden = !show; if (show) n++; });
      if (count) count.textContent = n;
    }));
  }

  /* ---------------------------------------------------------- contact: real mailto, no fake success */
  const form = d.querySelector("[data-mailform]");
  if (form) {
    const status = form.querySelector("[data-status]");
    form.addEventListener("input", e => {                                  // a message under a field goes as soon as the field is filled
      const f = e.target; if (f.getAttribute("aria-invalid") !== "true" || !f.value.trim()) return;
      const err = d.getElementById(f.id + "-e"); f.setAttribute("aria-invalid", "false"); f.removeAttribute("aria-describedby"); if (err) { err.hidden = true; err.textContent = ""; }
    });
    const compose = () => {                                                // always from what is in the form now
      const v = n => (form.elements[n] && form.elements[n].value || "").trim();
      const labels = [...form.querySelectorAll("label")].reduce((m, l) => (m[l.htmlFor] = l.textContent.replace(/\s*\(.*\)$/, ""), m), {});
      const lines = [[labels["f-name"], v("name")], [labels["f-org"], v("organisation")], [labels["f-reply"], v("reply")]].filter(x => x[1]).map(x => `${x[0]}: ${x[1]}`);
      return { subject: v("subject") + " — " + v("name"), body: `${v("message")}\n\n${lines.join("\n")}` };
    };
    const copyMsg = form.querySelector("[data-copy-msg]");
    if (copyMsg) copier(copyMsg, () => { const m = compose(); return `${form.dataset.to}\n${m.subject}\n\n${m.body}`; });
    form.addEventListener("submit", e => {
      e.preventDefault();
      let ok = true, firstBad = null;
      form.querySelectorAll("[required]").forEach(f => {
        const bad = !f.value.trim(); const err = d.getElementById(f.id + "-e");
        f.setAttribute("aria-invalid", bad ? "true" : "false");
        if (err) { err.hidden = !bad; err.textContent = bad ? form.dataset.req : ""; if (bad) f.setAttribute("aria-describedby", err.id); else f.removeAttribute("aria-describedby"); }
        if (bad) { ok = false; firstBad = firstBad || f; }
      });
      if (!ok) { firstBad.focus(); return; }
      const { subject, body } = compose();
      const href = `mailto:${form.dataset.to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      status.hidden = false;
      // some mail apps cut or refuse a very long mailto address, so the same message can also be copied whole
      if (copyMsg) copyMsg.hidden = false;
      location.href = href;
    });
  }
  function copier(btn, text) {
    const label = btn.textContent; let t = 0;
    btn.addEventListener("click", async () => {
      const v = text();
      try { await navigator.clipboard.writeText(v); btn.textContent = btn.dataset.copied; clearTimeout(t); t = setTimeout(() => { btn.textContent = label; }, 2200); }
      catch (e) { prompt("", v); }                                         // no clipboard access: the text is shown to copy by hand
    });
  }
  const copyBtn = d.querySelector("[data-copy]");
  if (copyBtn) copier(copyBtn, () => copyBtn.dataset.copy);

  /* ---------------------------------------------------------- bfcache */
  addEventListener("pageshow", e => { if (e.persisted) { if (panel && !panel.hidden) closeMenu(false); headState(); } });
})();
