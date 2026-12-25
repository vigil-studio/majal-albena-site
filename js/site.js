/* Majal Al-Bena — site behaviour. No framework. The home scenes are films rendered in Blender and scrubbed by
   the scroll on a canvas; a still stands in whenever a film cannot or should not run.
   Content, links and the still work without this file. */
(() => {
  "use strict";
  const d = document, html = d.documentElement;
  const mqReduce = matchMedia("(prefers-reduced-motion: reduce)");
  const mqFine = matchMedia("(hover: hover) and (pointer: fine)");
  const mqWide = matchMedia("(min-width: 901px)");
  const rtl = html.dir === "rtl";
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const onMQ = (mq, f) => { if (mq.addEventListener) mq.addEventListener("change", f); else if (mq.addListener) mq.addListener(f); };
  const jump = (top, by) => { try { (by ? scrollBy : scrollTo)({ top, behavior: "instant" }); } catch (e) { (by ? scrollBy : scrollTo)(0, top); } };
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const HERE = new URL(".", (d.currentScript && d.currentScript.src) || location.href);
  html.classList.add("fx"); // effects may hide text only once this file runs (no JS: everything visible)

  /* ---------------------------------------------------------- header */
  const head = d.querySelector("[data-head]");
  const bld = d.querySelector('[data-scn="hero"]');
  let solid = null;
  function headState() { const v = scrollY > (bld ? 40 : 30); if (head && v !== solid) { solid = v; head.classList.toggle("is-solid", v); } }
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

  /* ---------------------------------------------------------- line reveals */
  const rvs = d.querySelectorAll(".rv");
  if ("IntersectionObserver" in window && !mqReduce.matches) {
    const io = new IntersectionObserver(es => es.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
    }), { rootMargin: "0px 0px -12% 0px" });
    rvs.forEach(el => io.observe(el));
  } else rvs.forEach(el => el.classList.add("is-in"));

  /* ---------------------------------------------------------- scenes: films scrubbed by the scroll
     Three films rendered in Blender (the building, the table of sectors, the closing shot) are drawn on a canvas as a
     pure function of scroll progress, so scrolling back plays them backwards. Scroll-linked only, no wheel capture.
     Frames load coarse-to-fine, only when the section is near, and the nearest loaded frame is shown: a slow network
     or a fast scroll gives fewer steps, never a blank stage. Reduced motion, Save-Data, very low memory or too many
     missing frames: a finished still and normal page height. */
  const conn = navigator.connection || {};
  const lowEnd = conn.saveData || (navigator.deviceMemory && navigator.deviceMemory < 2);
  const coarse = !mqFine.matches;                                          // phones and tablets
  const weak = (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency || 8) <= 2;
  const BMP = typeof createImageBitmap === "function";
  /* The light version: a handful of stills from the same films, cross-faded by the compositor as the page scrolls.
     Nothing is fetched in bulk, decoded in script or drawn on a canvas there. Weak machines start with it, and the
     smoothness guard below moves any device to it when the film stutters. (?film / ?lite force one or the other.) */
  const plain = /[?&]plain\b/.test(location.search);                    // ?plain: no scene follows the scroll (the calm version)
  const forceFilm = /[?&]film\b/.test(location.search);
  let tooSlow = false; try { tooSlow = Date.now() - (+localStorage.getItem("majal-lite") || 0) < 7 * 864e5; /* remembered for a week, then the film gets another chance */ } catch (e) { /* private mode */ }
  let lite = forceFilm ? false : (/[?&]lite\b/.test(location.search) || weak || tooSlow);
  /* The smoothness guard: while a film is being scrubbed, the gaps between frames are watched. A device that keeps
     missing frames is moved to the light version at once, and remembers it, so no visitor is left with a stutter.
     What a visitor would feel, counted while a scene moves: pauses between frames, and how long the picture stayed
     behind the scroll. Read by the guard below, by ?perf (a small read-out on the page) and by the tools. */
  const perf = window.__mp = { dbg: {}, mode: "", set: "", frames: 0, gap50: 0, gap100: 0, gapMax: 0, late: 0, lateMax: 0, lateSum: 0, dec: 0, decSum: 0, decMax: 0, drawMax: 0, switched: 0 };
  const guard = { n: 0, slow: 0, bad: 0, late: 0, t0: 0 };
  function toLite() { if (lite || forceFilm) return; lite = true; perf.switched = 1; try { localStorage.setItem("majal-lite", String(Date.now())); } catch (e) { /* fine */ } each("relite"); }
  function watch(dt, lateMs) {
    if (lite || forceFilm || !pageLoaded || performance.now() < guard.t0) return;
    guard.n++; if (dt > 50) guard.slow++; if (dt > 100) guard.bad++; if (lateMs > 350) guard.late++;
    if (guard.bad >= 3 || guard.slow >= 6 || guard.late >= 3) return toLite();   // three long pauses, six short ones, or a picture that keeps falling behind
    if (guard.n >= 120) guard.n = guard.slow = guard.bad = guard.late = 0;
  }
  const ss = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const scenes = {};
  let pageLoaded = d.readyState === "complete";
  /* One scene. What costs time is fetched and decoded away from the scroll:
       network  the frames arrive as compressed blobs, a few at a time (coarse to fine; the bulk waits for the page)
       decode   only the frames around the one on screen are decoded, off the main thread;
                a small cache keeps them and gives the far ones back
       draw     inside requestAnimationFrame, and only when the frame to show has changed
     A frame that is not ready never blocks: the nearest decoded frame stays up and the ones in between are skipped.
     Geometry is measured on resize, not per frame; a scene that is off screen does nothing and frees its cache. */
  function scrub(root, o) {
    const canvas = root.querySelector("canvas"), stick = root.querySelector(".scn-stick"), view = root.querySelector(".scn-view");
    const fd = +root.dataset.fd, fs = +root.dataset.fs || 0, fm = +root.dataset.fm, fp = +root.dataset.fp || 0;
    const SETS = { d: { n: fd, w: 1600, h: 900, ax: .3, ay: .5 }, s: { n: fs, w: 1120, h: 630, ax: .3, ay: .5 }, m: { n: fm, w: 810, h: 1440, ax: .5, ay: .62 }, p: { n: fp, w: 608, h: 1080, ax: .5, ay: .62 } };
    const CAP = coarse ? 6 : 8, AHEAD = coarse ? 2 : 4, NET = coarse ? 2 : 4, DEC = coarse ? 1 : 2;   // touch devices: fewer requests, one decode at a time, a smaller cache
    let ctx = null; try { ctx = canvas.getContext("2d", { alpha: false }); } catch (e) { /* static */ }
    let on = false, passive = false, broken = false, near = !!o.eager, vis = true, raf = 0, p = 0, want = 0, shown = -1, tgt = 0, dir = 1, key = "", set = null, gen = 0, fast = false;
    let cw = 0, ch = 0, dw = 0, dh = 0, dx = 0, dy = 0, top = 0, span = 0, film = false, evT = 0;
    let blobs = [], fst = [], order = [], pri = 0, next = 0, live = 0, bad = 0, lastRc = -1, fetchOne = null;
    const cache = new Map(), busy = new Set();
    let lt = false, lyrs = null, imgs = [], act = -2;
    const st = { key: "", set: null, vw: 0, vh: 0, vx: 0, vy: 0, sw: 0, sh: 0 };
    // upright: phones get the 608 px frames (a little over half the pixels to fetch, decode and draw), tablets the 810 px ones
    const pick = () => innerWidth / innerHeight < 0.9 ? (fp > 1 && fm > 1 && Math.min(innerWidth, innerHeight) < 600 ? "p" : "m") : (fs > 1 && (weak || lite || innerWidth * Math.min(devicePixelRatio || 1, 2) <= 1200) ? "s" : "d");
    const url = (k, i) => new URL(`../assets/${root.dataset.dir}/${k}/f_${String(i).padStart(3, "0")}.webp`, HERE).href;
    const progress = () => span > 4 ? clamp((scrollY - top) / span, 0, 1) : 0;
    const free = x => { if (x.close) x.close(); else if (x._u) URL.revokeObjectURL(x._u); };
    const flush = () => { cache.forEach(free); cache.clear(); };
    function load(k) {
      flush(); key = st.key = k; set = st.set = SETS[k]; root.dataset.set = k; perf.set = k; perf.mode = "film";
      const n = set.n, g = ++gen; blobs = new Array(n); fst = new Array(n).fill(0); shown = -1; film = false; next = live = bad = 0; lastRc = -1;
      root.classList.remove("is-film");
      // where the visitor is, both ends and every 8th frame first; then every 4th, 2nd, and the rest
      order = []; const here = Math.round((o.map ? o.map(progress()) : progress()) * (n - 1));
      const add = i => { if (i >= 0 && i < n && !fst[i]) { fst[i] = -1; order.push(i); } };
      add(here); add(here + 1); add(0); add(n - 1);
      for (let i = 0; i < n; i += 8) add(i);
      pri = order.length;
      for (const stp of [4, 2, 1]) for (let i = 0; i < n; i += stp) add(i);
      fst.fill(0);
      const get = (i, again) => {
        fst[i] = 1; live++;
        fetch(url(k, i) + (again ? "?r=1" : "")).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(b => {
          if (g !== gen) return; live--;
          blobs[i] = b; fst[i] = 2; if (shown < 0 || fst[tgt] !== 2 || Math.abs(i - tgt) <= AHEAD) kick(); pump();   // a slot came free: the frame the visitor waits for is asked for first
        }, () => {
          if (g !== gen) return; live--;
          if (!again) return void setTimeout(() => { if (g === gen) get(i, true); }, 700);   // one retry: a busy server may drop a burst
          fst[i] = 3; if (++bad > Math.max(8, n * .06)) return fail(); pump();
        });
      };
      fetchOne = i => { if (g === gen && !fst[i]) get(i); };
      pump();
    }
    // the light version: K stills of the same film as stacked images; the scroll only switches classes on them
    function unlite() { if (lyrs) { lyrs.remove(); lyrs = null; } imgs = []; act = -2; root.classList.remove("is-lyr"); }
    function loadLite(k) {
      flush(); gen++; unlite(); key = st.key = k; set = st.set = SETS[k]; root.dataset.set = k; perf.set = k; perf.mode = "stills";
      const n = set.n, K = Math.min(o.keys || 6, n);
      lyrs = d.createElement("div"); lyrs.className = "scn-lyrs";
      imgs = Array.from({ length: K }, (_, j) => {
        const im = new Image(); im.alt = ""; im.decoding = "async"; im.className = "lyr"; im.width = set.w; im.height = set.h;
        im.style.objectPosition = `${set.ax * 100}% ${set.ay * 100}%`;
        im._f = Math.round(j * (n - 1) / (K - 1)); im._s = 0;
        lyrs.appendChild(im); return im;
      });
      view.appendChild(lyrs);
      const j = Math.round((o.map ? o.map(progress()) : progress()) * (K - 1));
      get1(j); get1(j + 1); get1(j - 1); if (pageLoaded || !o.eager) pump();
    }
    function get1(j) {
      const im = imgs[j]; if (!im || im._s) return;
      const l = lyrs, ok = () => { if (l !== lyrs) return; im._s = 2; kick(); };
      im._s = 1; im.onload = () => (im.decode ? im.decode().then(ok, ok) : ok()); im.onerror = () => {
        if (l !== lyrs) return;
        if (!im._r) { im._r = 1; setTimeout(() => { if (l === lyrs) im.src = url(key, im._f) + "?r=1"; }, 700); return; }   // one retry, as for the film
        im._s = 3; if (imgs.every(x => x._s === 3)) fail();               // none arrived: the static version, with its own pictures
      };
      im.src = url(key, im._f);
    }
    function liteFrame() {
      const K = imgs.length; let a = clamp(Math.round((o.map ? o.map(p) : p) * (K - 1)), 0, K - 1);
      get1(a); while (a >= 0 && imgs[a]._s !== 2) a--;                     // not here yet: the one before it stays up
      if (a === act || a < 0) return;
      act = a; for (let i = 0; i < K; i++) { imgs[i].classList.toggle("is-on", i <= a); imgs[i].classList.toggle("is-under", i < a - 1); }
      root.classList.add("is-lyr");
    }
    // the first pass goes at once; the bulk waits until the page itself has loaded, so it never competes with it
    function pump() {
      if (lt) { for (let j = 0; j < imgs.length; j++) get1(j); return; }
      while (live < NET && next < order.length && (next < pri || pageLoaded || !o.eager)) { const i = order[next++]; if (!fst[i]) fetchOne(i); }
    }
    // too many frames missing: the film would stutter, so the section becomes its still instead
    function fail() { gen++; on = false; broken = true; flush(); keepPlace(() => { root.classList.remove("is-live", "is-film", "is-lite"); root.classList.add("is-static"); unlite(); o.off && o.off(); }); each("measure"); }
    // when a scene changes height (it became a still, or came back): whoever is below it stays where they were,
    // and whoever is inside it is left at its top, looking at its picture
    function keepPlace(change) {
      const r0 = root.getBoundingClientRect(), nx = root.nextElementSibling, n0 = nx ? nx.getBoundingClientRect().top : 0;
      change();
      const r1 = root.getBoundingClientRect(); if (Math.abs(r1.height - r0.height) < 2 || r0.top >= 0) return;
      if (r0.bottom <= 0) { const dy = nx ? nx.getBoundingClientRect().top - n0 : 0; if (Math.abs(dy) > 1) jump(dy, true); }
      else if (Math.abs(r1.top) > 1) jump(r1.top, true);
    }
    let inited = false;
    const make = b => {
      if (BMP) return createImageBitmap(b);                                // decoded off the main thread, at the frame's own size (measured:
                                                                           // asking for a resize here moves the work back onto the main thread)
      return new Promise((res, rej) => {                                    // no createImageBitmap: an <img> decoded ahead of the draw
        const im = new Image(), u = URL.createObjectURL(b); im._u = u;
        im.onload = () => (im.decode ? im.decode() : Promise.resolve()).then(() => res(im), () => res(im));
        im.onerror = () => { URL.revokeObjectURL(u); rej(); };
        im.src = u;
      });
    };
    function decode(i) {
      const g = gen, t0 = performance.now(); busy.add(i);
      make(blobs[i]).then(bm => {
        busy.delete(i); const dd = performance.now() - t0; perf.dec++; perf.decSum += dd; if (dd > perf.decMax) perf.decMax = Math.round(dd);
        if (g !== gen || !on || !vis) return free(bm);
        cache.set(i, bm);
        while (cache.size > CAP) { let far = -1, fd2 = -1; for (const k of cache.keys()) { const q = Math.abs(k - tgt); if (q > fd2) { fd2 = q; far = k; } } free(cache.get(far)); cache.delete(far); }
        if (shown < 0 || Math.abs(i - tgt) < Math.abs(shown - tgt)) kick(); else plan();
      }, () => { busy.delete(i); if (g === gen) fst[i] = 3; });
    }
    // the frame wanted now, then a few ahead in the direction of travel and one behind; two decodes at a time
    function want1(i) {
      if (i < 0 || i >= set.n || cache.has(i) || busy.has(i)) return;
      if (fst[i] === 2) decode(i); else if (!fst[i] && i === tgt && live < NET + 2) fetchOne(i);
    }
    function recentre(t) {
      if (next >= order.length) return;
      const lv = i => (Math.abs(i - t) <= 6 ? -1 : i % 8 === 0 ? 0 : i % 4 === 0 ? 1 : i % 2 === 0 ? 2 : 3);   // around the new place first, then coarse to fine as before
      const rest = order.slice(next).sort((a, b) => (lv(a) - lv(b)) || (Math.abs(a - t) - Math.abs(b - t)));
      order.length = next; for (const i of rest) order.push(i);
      pri = Math.max(pri, next + 13);
    }
    function plan() {                                                    // during a fling only the frame it lands on, nothing in between
      if (!set || !on) return;
      if (fst[tgt] !== 2 && busy.size < DEC) {                           // not downloaded yet: the nearest one that is, if it is closer than the picture on screen
        want1(tgt); const lim = shown < 0 ? set.n : Math.abs(shown - tgt);
        for (let q = 1; q < lim; q++) { const j = fst[tgt - q] === 2 ? tgt - q : fst[tgt + q] === 2 ? tgt + q : -1; if (j >= 0) { want1(j); break; } }
      }
      for (let k = 0, a = fast ? 0 : AHEAD; k <= a && busy.size < DEC; k++) { want1(tgt + dir * k); if (k === 1 && busy.size < DEC) want1(tgt - dir); }
    }
    function best() {
      if (cache.has(tgt)) return tgt;
      let b = -1, bd = 1e9; for (const k of cache.keys()) { const q = Math.abs(k - tgt); if (q < bd) { bd = q; b = k; } }
      return b;
    }
    // every read of the layout happens here: on start, on resize, when the page changes height, when the scene comes into view
    function measure() {
      const r = root.getBoundingClientRect(); top = r.top + scrollY; span = r.height - innerHeight;
      if (!set) return;
      const v = view.getBoundingClientRect(), s0 = stick.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
      st.vw = v.width; st.vh = v.height; st.vx = v.left - s0.left; st.vy = v.top - s0.top; st.sw = s0.width; st.sh = s0.height;
      if (!v.width) return;
      if (lt) { o.size && o.size(st); return; }
      const w = Math.round(Math.min(v.width * dpr, set.w)), h = Math.round(w * v.height / v.width);   // never more pixels than the frame has
      if (w !== cw || h !== ch) {
        canvas.width = cw = w; canvas.height = ch = h; shown = -1;           // the decoded frames keep their own size and stay
        const s = Math.max(cw / set.w, ch / set.h); dw = Math.round(set.w * s); dh = Math.round(set.h * s);
        dx = Math.round((cw - dw) * set.ax); dy = Math.round((ch - dh) * set.ay);                    // same maths as object-fit: cover + object-position
        const i = film ? best() : -1; if (i >= 0) { ctx.drawImage(cache.get(i), dx, dy, dw, dh); shown = i; }   // a resized canvas is blank: fill it at once
      }
      o.size && o.size(st);
    }
    let lastT = 0, chained = false, lateT = 0;
    function frame(now) {
      raf = 0; if (!on && !passive) return;
      if (on && chained && lastT) {                                      // only frames that follow one another while the scene moves
        const dt = now - lastT; perf.frames++; if (dt > 50) perf.gap50++; if (dt > 100) perf.gap100++; if (dt > perf.gapMax) perf.gapMax = Math.round(dt);
        if (!lt && film) watch(dt, 0);
      }
      lastT = now;
      want = progress();
      p = Math.abs(want - p) < .0006 ? want : p + (want - p) * .16;        // a short glide, so wheel steps read as camera movement
      if (on && lt) { if (set) { liteFrame(); o.on && o.on(p, st); } }
      else if (on && set) {
        const t = Math.round((o.map ? o.map(p) : p) * (set.n - 1));
        fast = Math.abs(t - tgt) > 3;
        const w = Math.round((o.map ? o.map(want) : want) * (set.n - 1));  // where the glide will end, not where it is passing
        if (w !== lastRc && Math.abs(w - tgt) > 8 && blobs[w] === undefined) { lastRc = w; recentre(w); }
        if (t !== tgt) { dir = t > tgt ? 1 : -1; tgt = t; }
        const i = best();
        if (i >= 0 && i !== shown) {
          const t0 = performance.now(); ctx.drawImage(cache.get(i), dx, dy, dw, dh); shown = i;
          const dd = performance.now() - t0; if (dd > perf.drawMax) perf.drawMax = Math.round(dd);
          if (!film) { film = true; root.classList.add("is-film"); }
        }
        // the picture is "late" while it is more than a frame away from where the scroll is
        if (film && !fast && Math.abs(shown - tgt) > 1) { if (!lateT) lateT = now; }      // (a fling skips frames on purpose: not counted)
        else if (lateT) { const l = now - lateT; lateT = 0; if (l > 120) { perf.late++; perf.lateSum += Math.round(l); if (l > perf.lateMax) perf.lateMax = Math.round(l); if (!live && next >= order.length) watch(0, l); } }   // late with every frame already downloaded: the device, not the network
        plan();
        o.on && o.on(p, st);
      } else o.still && o.still(p);
      chained = p !== want; if (chained) kick();
    }
    const kick = () => { if ((on || passive) && vis && !raf) raf = requestAnimationFrame(frame); };
    function enable() {
      const k = pick(), can = !mqReduce.matches && !lowEnd && !broken && !plain;
      on = can && (lite || !!ctx) && SETS[k].n > 1; lt = on && lite;
      const apply = () => {
        root.classList.toggle("is-lite", lt);
        passive = !on && can && !!(o.stills && o.stills(true));
        root.classList.toggle("is-live", on); root.classList.toggle("is-static", !on && !passive);
        if (on) o.stills && o.stills(false); else { root.classList.remove("is-film"); unlite(); if (!passive) o.off && o.off(); }
      };
      if (inited) keepPlace(apply); else { inited = true; apply(); }
      if (!on) { gen++; key = ""; set = null; flush(); if (passive) { measure(); p = progress(); kick(); } return; }
      if (!near) return;                                                   // frames wait until the section is close
      measure();                                                           // where the visitor is, before choosing which frames come first
      if (k !== key) (lt ? loadLite : load)(k);
      measure(); p = progress(); kick();
    }
    if ("IntersectionObserver" in window) {
      if (!near) { const io = new IntersectionObserver(es => { if (es.some(en => en.isIntersecting)) { near = true; io.disconnect(); enable(); } }, { rootMargin: "120% 0px" }); io.observe(root); }
      // off screen: no frames, no decodes, and after a moment the decoded frames are given back
      new IntersectionObserver(es => {
        vis = es[es.length - 1].isIntersecting; clearTimeout(evT); if (!vis) lateT = 0;
        if (vis) { if (on || passive) { measure(); kick(); } } else evT = setTimeout(flush, 2500);
      }, { rootMargin: "8% 0px" }).observe(root);
    } else near = true;
    onMQ(mqReduce, enable);
    enable();
    perf.dbg[root.dataset.scn] = () => ({ shown, tgt, fst: fst[tgt], cached: [...cache.keys()].join(","), busy: [...busy].join(","), next, of: order.length, live, vis, on, lt, raf: !!raf });
    return { kick, enable, relite: () => { if (on && !lt) { gen++; key = ""; shown = -1; enable(); } }, measure: () => { if ((on && near) || passive) { measure(); kick(); } }, pump: () => { if (on && near) pump(); } };
  }
  // one light scroll listener for every scene: it only asks for a frame
  const each = f => { for (const k in scenes) scenes[k] && scenes[k][f](); };
  addEventListener("scroll", () => each("kick"), { passive: true });
  let rz = 0, rm = 0;
  addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => each("enable"), 120); each("measure"); });
  const remeasure = () => { clearTimeout(rm); rm = setTimeout(() => each("measure"), 160); };
  if ("ResizeObserver" in window) new ResizeObserver(remeasure).observe(d.body);      // the page changed height (fonts, images, a disclosure)
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(remeasure);
  const loaded = () => { pageLoaded = true; guard.t0 = performance.now() + 2500; remeasure(); setTimeout(() => each("pump"), 900); };
  if (pageLoaded) loaded(); else addEventListener("load", loaded);

  if (/[?&]perf\b/.test(location.search)) {
    const box = d.createElement("button"); box.type = "button";
    box.style.cssText = "position:fixed;z-index:99999;left:8px;bottom:8px;max-width:calc(100vw - 16px);padding:8px 10px;border:0;border-radius:6px;background:rgba(0,0,0,.82);color:#fff;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;text-align:left;direction:ltr;white-space:pre-wrap";
    const all = { n: 0, g50: 0, g100: 0, max: 0, last: 0, sc: 0 };
    addEventListener("scroll", () => { all.sc = performance.now(); }, { passive: true });
    const tick = t => { if (all.last && t - all.sc < 250) { const dt = t - all.last; all.n++; if (dt > 50) all.g50++; if (dt > 100) all.g100++; if (dt > all.max) all.max = Math.round(dt); } all.last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const text = () => `scenes: ${perf.mode || "-"} set ${perf.set || "-"}${perf.switched ? " (switched to stills)" : ""}${tooSlow ? " (remembered)" : ""}\nwhile scrolling: ${all.n} frames, pauses >50ms ${all.g50}, >100ms ${all.g100}, worst ${all.max}ms\nfilm: pauses >50ms ${perf.gap50}, >100ms ${perf.gap100}, worst ${perf.gapMax}ms\npicture late ${perf.late}x, worst ${perf.lateMax}ms\ndecode avg ${perf.dec ? (perf.decSum / perf.dec).toFixed(1) : 0}ms max ${perf.decMax}ms, draw max ${perf.drawMax}ms\n${innerWidth}x${innerHeight} @${devicePixelRatio} cores ${navigator.hardwareConcurrency || "?"} bmp ${BMP ? 1 : 0}\n${navigator.userAgent.replace(/^.*?\((.*?)\).*?((Version|Chrome|CriOS|Firefox|FxiOS|Edg)\/[\d.]+).*$/, "$1 $2")}\n(tap to copy)`;
    setInterval(() => { box.textContent = text(); }, 500);
    box.addEventListener("click", () => { const t = text(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { box.style.background = "rgba(20,90,40,.9)"; }, () => { prompt("copy", t); }); });
    d.body.appendChild(box);
  }

  /* a mouse wheel moves the page in hard steps; here each step becomes a short glide to the same place.
     Mouse wheels only: trackpads, touch, the keyboard and the scrollbar keep the browser's own scrolling, and any of them
     takes over at once. Never with reduced motion, zoom (ctrl+wheel) or inside something that scrolls by itself. */
  if (!plain && mqFine.matches && !mqReduce.matches && !/[?&]nowheel\b/.test(location.search)) {
    let goal = 0, cur = 0, run = 0, own = -1, lastT = 0;
    const inner = el => { for (; el && el !== d.body && el.nodeType === 1; el = el.parentElement) { if (/^(TEXTAREA|SELECT|DIALOG|VIDEO)$/.test(el.tagName)) return true; if (el.scrollHeight > el.clientHeight + 1) { const oy = getComputedStyle(el).overflowY; if (oy === "auto" || oy === "scroll") return true; } } return false; };
    const step = t => {
      if (Math.abs(scrollY - own) > 2) { run = 0; return; }                // something else moved the page: let it
      const dt = Math.min(50, t - lastT); lastT = t;
      cur += (goal - cur) * (1 - Math.exp(-dt / 95));
      if (Math.abs(goal - cur) < .5) cur = goal;
      scrollTo({ top: cur, behavior: "instant" }); own = scrollY;
      run = cur === goal ? 0 : requestAnimationFrame(step);
    };
    addEventListener("wheel", e => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const px = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
      if (e.deltaMode === 0 && (Math.abs(px) < 50 || px % 1)) return;    // a trackpad: already smooth
      if (d.documentElement.classList.contains("is-lock") || getComputedStyle(d.documentElement).overflowY === "hidden" || getComputedStyle(d.body).overflowY === "hidden" || inner(e.target)) return;
      e.preventDefault();
      const max = d.documentElement.scrollHeight - innerHeight;
      if (!run) { cur = goal = scrollY; own = scrollY; lastT = performance.now(); }
      goal = clamp(goal + px, 0, max);
      if (!run) run = requestAnimationFrame(step);
    }, { passive: false });
  }

  /* a slight drift of the picture with the mouse (fine pointers only, never on touch): the scene has depth, the copy stays put */
  const DRIFT = 1.014, drift = mqFine.matches && !mqReduce.matches;
  if (drift) d.querySelectorAll(".scn-stick").forEach(stk => {
    const v = stk.querySelector(".scn-view"); let rf = 0, mx = 0, my = 0;
    const put = () => { rf = 0; v.style.setProperty("--mx", mx.toFixed(3)); v.style.setProperty("--my", my.toFixed(3)); };
    stk.addEventListener("pointermove", e => { if (e.pointerType !== "mouse") return; mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; if (!rf) rf = requestAnimationFrame(put); }, { passive: true });
    stk.addEventListener("pointerleave", () => { mx = my = 0; if (!rf) rf = requestAnimationFrame(put); });
  });

  /* the building: captions about the company, then the entrance becomes the frame of a real project photograph.
     The photograph sits at its final place and size; the hand-over moves it with transform and clip-path only,
     so nothing is laid out again while the page scrolls. */
  const hero = d.querySelector('[data-scn="hero"]');
  if (hero) {
    const hand = hero.querySelector("[data-hand]"), fig = hero.querySelector("[data-hand-fig]"), cap = hero.querySelector("[data-hand-cap]"), bg = hero.querySelector(".hand-bg");
    const ar = +hand.dataset.ar, FILM_END = .80;                         // the film takes the first 80% of the track
    let stage = -1, open = -1, still = -1, shownH = -1, bgo = -1, fo = -1;
    const up = k => k === "m" || k === "p", pic = fig.querySelector("picture") || fig.firstElementChild;
    let w0 = 0, h0 = 0, cx0 = 0, cy0 = 0, tw = 0, th = 0, cx1 = 0, cy1 = 0, ready = false;
    const off = () => { ready = false; delete hero.dataset.stage; hand.classList.remove("is-open"); hero.classList.remove("is-hand"); fig.removeAttribute("style"); pic.removeAttribute("style"); cap.style.top = ""; bg.style.opacity = ""; hand.style.visibility = ""; fig.style.setProperty("--ar", `${ar}`); stage = open = still = shownH = bgo = fo = -1; };
    scenes.hero = scrub(hero, {
      eager: true, keys: 8,
      map: p => Math.min(1, p / FILM_END),
      off,
      size(v) {
        // where the entrance glazing is on screen (the canvas covers the view like object-fit: cover)
        const R = hero.dataset["rect" + (up(v.key) ? "M" : "D")].split(",").map(Number), f = v.set;
        const sc = Math.max(v.vw / f.w, v.vh / f.h), ox = (v.vw - f.w * sc) * f.ax, oy = (v.vh - f.h * sc) * f.ay;
        let x0 = ox + R[0] * f.w * sc, x1 = ox + R[2] * f.w * sc, y0 = v.vy + oy + R[1] * f.h * sc, y1 = v.vy + oy + R[3] * f.h * sc;
        if (!rtl && !up(v.key)) { const a = v.vw - x1, b = v.vw - x0; x0 = a; x1 = b; }      // the English desktop view is mirrored
        if (drift) { const cx = v.vw / 2, cy = v.vy + v.vh / 2; x0 = cx + (x0 - cx) * DRIFT; x1 = cx + (x1 - cx) * DRIFT; y0 = cy + (y0 - cy) * DRIFT; y1 = cy + (y1 - cy) * DRIFT; }   // the picture is a touch larger where it follows the mouse
        x0 += v.vx; x1 += v.vx;
        // where the photograph ends up: whole, in its own proportions, above its caption
        const pad = Math.max(16, v.sw * .04), top = (head ? head.offsetHeight : 64) + 14, room = v.sh - top - cap.offsetHeight - 26;
        tw = Math.min(v.sw - pad * 2, room * ar); th = tw / ar; const tx = (v.sw - tw) / 2, ty = top + Math.max(0, (room - th) / 2);
        w0 = x1 - x0; h0 = y1 - y0; cx0 = (x0 + x1) / 2; cy0 = (y0 + y1) / 2; cx1 = tx + tw / 2; cy1 = ty + th / 2;
        fig.style.left = tx.toFixed(1) + "px"; fig.style.top = ty.toFixed(1) + "px"; fig.style.width = tw.toFixed(1) + "px"; fig.style.height = th.toFixed(1) + "px";
        cap.style.top = (ty + th + 14).toFixed(1) + "px";
        ready = tw > 0; shownH = -2;
      },
      on(p) {
        const q = Math.min(1, p / FILM_END), g = ss(p, FILM_END + .01, .95);
        const s = q < .16 ? 1 : q > .30 && q < .48 ? 2 : q > .52 && q < .72 ? 3 : q > .76 && q < .885 ? 4 : 0;   // each caption waits until the load has left its side of the sky
        if (s !== stage) { stage = s; hero.dataset.stage = s; }
        const hv = q > .96 ? 1 : 0; if (hv !== shownH) { shownH = hv; hand.style.visibility = hv ? "visible" : "hidden"; fig.style.willChange = pic.style.willChange = hv ? "transform" : ""; }
        if (hv && ready) {
          const e2 = ease(g), W = lerp(w0, tw, e2), H = lerp(h0, th, e2), k = Math.max(W / tw, H / th);
          const sx = W / tw, sy = H / th;
          fig.style.transform = `translate3d(${(lerp(cx0, cx1, e2) - cx1).toFixed(1)}px,${(lerp(cy0, cy1, e2) - cy1).toFixed(1)}px,0) scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
          pic.style.transform = `scale(${(k / sx).toFixed(4)},${(k / sy).toFixed(4)})`;
          const f1 = +ss(q, .965, 1).toFixed(3); if (f1 !== fo) { fo = f1; fig.style.opacity = f1; }
        }
        const b1 = +ss(g, .1, .75).toFixed(3); if (b1 !== bgo) { bgo = b1; bg.style.opacity = b1; }
        const op = g > .8 ? 1 : 0; if (op !== open) { open = op; hand.classList.toggle("is-open", !!op); }
        const hd = q > .88 ? 1 : 0; if (hd !== still) { still = hd; hero.classList.toggle("is-hand", !!hd); }   // the picture stops following the mouse before the hand-over
      }
    });
  }

  /* the building goes up once, as a short silent film that plays by itself and stops on the finished building.
     It never follows the scroll. No autoplay (low power mode), reduced motion or Save-Data: the finished still stays. */
  if (hero && plain && !mqReduce.matches && !lowEnd) {
    const view = hero.querySelector(".scn-view"), first = hero.querySelector(".is-first img"), v = d.createElement("video");
    const k = innerWidth / innerHeight < 0.9 ? "m" : "d"; let done = false, t = 0;
    const drop = () => { if (done) return; done = true; clearTimeout(t); hero.classList.remove("will-vid", "is-vid"); v.removeAttribute("src"); v.remove(); };
    v.muted = true; v.defaultMuted = true; v.playsInline = true; v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.preload = "auto";
    v.className = "scn-vid"; v.tabIndex = -1; v.setAttribute("aria-hidden", "true"); v.disablePictureInPicture = true; v.disableRemotePlayback = true;
    if (first) v.poster = first.currentSrc || first.src;
    v.addEventListener("playing", () => { clearTimeout(t); hero.classList.add("is-vid"); }, { once: true });
    v.addEventListener("error", drop);
    hero.classList.add("will-vid");
    const start = () => {
      if (html.classList.contains("intro-on")) return void setTimeout(start, 250);   // after the logo film, not behind it
      v.src = new URL(`../assets/film/clip-${k}.mp4`, HERE).href; view.appendChild(v);
      t = setTimeout(drop, 6000);                                                    // nothing played: the still
      const pr = v.play(); if (pr && pr.catch) pr.catch(drop);
    };
    start();
  }

  /* the table of sectors: the film on wide screens, five stills that follow the scroll on phones */
  const sect = d.querySelector('[data-scn="sect"]');
  if (sect) {
    const n = sect.querySelectorAll("[data-sx]").length;
    let cur = -1;
    const setStage = p => { const u = p * (n - 1), i = Math.round(u), s = Math.abs(u - i) < .34 ? i + 1 : 0; if (s !== cur) { cur = s; sect.dataset.stage = s; if (s) sect.dataset.at = s; } };
    scenes.sect = scrub(sect, {
      keys: n, on: setStage,
      still(p) { const i = Math.round(p * (n - 1)) + 1; if (i !== cur) { cur = i; sect.dataset.stage = i; sect.dataset.at = i; } },
      off() { sect.classList.remove("is-stills"); delete sect.dataset.stage; delete sect.dataset.at; cur = -1; },
      stills(yes) { sect.classList.toggle("is-stills", yes); cur = -1; return yes; }
    });
  }

  /* the closing shot: the camera pulls back, then the invitation appears in the open sky */
  const closeScn = d.querySelector('[data-scn="close"]');
  if (closeScn) {
    let o2 = -1;
    scenes.close = scrub(closeScn, { keys: 4, on(p) { const v = p > .58 ? 1 : 0; if (v !== o2) { o2 = v; closeScn.classList.toggle("is-open", !!v); } }, off() { o2 = -1; closeScn.classList.remove("is-open"); } });
  }

  /* one timeline per block: image, title and data come in on one timing when the block arrives */
  const tls = d.querySelectorAll(".tl");
  if ("IntersectionObserver" in window && !mqReduce.matches) {
    const io2 = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add("is-in"); io2.unobserve(en.target); } }), { rootMargin: "0px 0px -18% 0px" });
    tls.forEach(el => io2.observe(el));
  } else tls.forEach(el => el.classList.add("is-in"));

  /* ---------------------------------------------------------- brand pointer: the original Majal symbol
     Mouse / fine pointers only. The system pointer is hidden only after the symbol has loaded and the mouse has moved,
     and only where the page's own cursor would be "none" (links, buttons, the scene); text, fields and the player keep
     the system cursor. The element follows the exact pointer position (no lag) and never takes clicks. */
  (function initCursor() {
    if (!/[?&]pointer\b/.test(location.search) || !mqFine.matches || matchMedia("(forced-colors: active)").matches) return;   // the system pointer stays (clearer); ?pointer brings the symbol back
    const brandImg = d.querySelector(".brand img"); if (!brandImg) return;
    const el = d.createElement("div"); el.className = "cur"; el.setAttribute("aria-hidden", "true");
    const im = new Image(); im.alt = ""; im.width = 20; im.height = 24;
    let armed = false, live = false, x = -99, y = -99, raf = 0, last = null;
    im.onload = () => { el.appendChild(im); d.body.appendChild(el); armed = true; };
    im.src = brandImg.getAttribute("src").replace("logo-rev.svg", "mark.svg");
    const place = () => { raf = 0; el.style.transform = `translate3d(${x}px,${y}px,0)`; };
    const off = () => { el.classList.remove("is-on"); last = null; };
    function check(t) {
      last = t;
      const hide = getComputedStyle(t).cursor === "none";
      el.classList.toggle("is-on", live && hide);
      el.classList.toggle("is-link", !!t.closest("a[href],button,summary,[role=button]"));
    }
    addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") { if (live) { live = false; html.classList.remove("has-cur"); off(); } return; }
      if (!armed) return;
      if (!live) { live = true; html.classList.add("has-cur"); last = null; }
      x = e.clientX; y = e.clientY; if (!raf) raf = requestAnimationFrame(place);
      if (e.target !== last && e.target instanceof Element) check(e.target);
    }, { passive: true });
    html.addEventListener("mouseleave", off);
    addEventListener("blur", off);
    d.addEventListener("scroll", () => { last = null; }, { passive: true });
    onMQ(mqFine, m => { if (!m.matches) { live = false; html.classList.remove("has-cur"); off(); } });
  })();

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

  /* ---------------------------------------------------------- intro (home, once per session) */
  const intro = d.querySelector("[data-intro]");
  if (intro && !intro.hidden) runIntro(); else sceneIn();
  function sceneIn() { if (bld) requestAnimationFrame(() => bld.classList.add("is-in")); }

  function runIntro() {
    const v = intro.querySelector("[data-intro-v]"), skip = intro.querySelector("[data-intro-skip]");
    const k = innerWidth / innerHeight < 0.8 ? "M" : "D";
    // the panel has been up since the page was parsed; on a slow connection this file arrives seconds later
    const waited = Date.now() - (window.__it || Date.now()); window.__ir = 1;
    const still = mqReduce.matches || waited > 2500;                     // already kept waiting: no film, straight in
    let handing = false, ended = false;
    try { sessionStorage.setItem("mb-intro-v6", "1"); } catch (e) { /* private mode: it may repeat, still capped */ }
    v.poster = intro.dataset["poster" + k];
    const tCap = setTimeout(end, Math.max(1200, 6600 - waited));   // hard cap from the moment the panel appeared, whatever happens
    let tStall = 0;
    if (still) setTimeout(() => handoff(true), mqReduce.matches ? 900 : 250); // reduced motion: the final frame as a still, then straight in
    else {
      v.src = intro.dataset["src" + k];
      v.addEventListener("ended", () => setTimeout(handoff, 260));       // a breath on the finished logo
      v.addEventListener("error", () => handoff(true));
      tStall = setTimeout(() => { if (v.currentTime < 0.2) handoff(true); }, 2200);   // slow network: do not hold the visitor
      const pr = v.play(); if (pr && pr.catch) pr.catch(() => handoff(true));
    }
    skip.addEventListener("click", () => handoff(true));
    const onKey = e => { if (e.key === "Escape") handoff(true); };
    addEventListener("keydown", onKey);
    skip.focus({ preventScroll: true });

    // The film ends on the logo. Then the whole panel lifts like a curtain and the site is underneath, already
    // in place: no second logo is swapped in, so there is no jump in colour, size or position.
    function handoff(fast) {
      if (handing) return; handing = true; clearTimeout(tStall);
      intro.classList.add("is-leaving"); intro.style.pointerEvents = "none";
      if (fast === true && !still) v.pause();
      if (typeof intro.animate !== "function") { sceneIn(); return end(); }
      const dur = still ? 380 : fast === true ? 620 : 1050;
      setTimeout(sceneIn, dur * .28);                // the scene settles and the title rises as the curtain clears it
      const a = still
        ? intro.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, fill: "forwards" })
        : intro.animate([{ clipPath: "inset(0 0 0 0)" }, { clipPath: "inset(0 0 100% 0)" }], { duration: dur, easing: "cubic-bezier(.76,0,.24,1)", fill: "forwards" });
      if (!still) v.animate([{ transform: "translateY(0)" }, { transform: "translateY(-7%)" }], { duration: dur, easing: "cubic-bezier(.76,0,.24,1)", fill: "forwards" });
      a.finished.then(end, end);
    }
    function end() {
      if (ended) return; ended = true; clearTimeout(tCap); clearTimeout(tStall);
      removeEventListener("keydown", onKey);
      const hadFocus = d.activeElement === skip;
      html.classList.remove("intro-on");
      try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {}
      intro.remove(); sceneIn();
      if (hadFocus) { const m = d.getElementById("main"); if (m) { m.setAttribute("tabindex", "-1"); m.focus({ preventScroll: true }); } }
      scenes.hero && scenes.hero.kick();
    }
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
  addEventListener("pageshow", e => { if (e.persisted) { if (panel && !panel.hidden) closeMenu(false); headState(); each("measure"); } });
})();
