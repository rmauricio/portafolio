/* Portafolio Mauricio Cabrera, v3: menú, mapa de cobertura simulado y trayectoria tipo Gantt */
(function () {
    'use strict';

    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* ---------- Menú móvil ---------- */
    var toggle = document.getElementById('menuToggle');
    var menu = document.getElementById('menu');
    if (toggle && menu) {
        toggle.addEventListener('click', function () {
            var open = menu.classList.toggle('open');
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        menu.addEventListener('click', function (e) {
            if (e.target.tagName === 'A') {
                menu.classList.remove('open');
                toggle.setAttribute('aria-expanded', 'false');
            }
        });
    }

    /* ---------- Mapa de cobertura: RSRP en una ruta de drive test ----------
       Modelo: RSRP = P_RS + G_ant - A(θ) - PL(d)
       PL(d) = 128.1 + 37.6·log10(d_km) (macro urbano, 3GPP TR 36.942)
       A(θ)  = min(12·(θ/65°)², 20 dB) (patrón horizontal 3GPP, HPBW 65°) */
    var canvas = document.getElementById('coverageMap');
    if (canvas) initCoverage(canvas);

    function initCoverage(cv) {
        var ctx = cv.getContext('2d');
        var statEl = document.getElementById('coverageStat');
        var probeEl = document.getElementById('coverageProbe');
        var W_KM = 6, H_KM = 4.5;
        var P_RS = 18, G_ANT = 17;
        var BINS = [
            { min: -85, v: '--rsrp-1' },
            { min: -95, v: '--rsrp-2' },
            { min: -105, v: '--rsrp-3' },
            { min: -115, v: '--rsrp-4' },
            { min: -Infinity, v: '--rsrp-5' }
        ];
        var seed = 7, sites = [], route = [], samples = [], raf = null;

        function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
        function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

        function build() {
            sites = [];
            var cols = 4, rows = 3;
            for (var r = 0; r < rows; r++) {
                for (var c = 0; c < cols; c++) {
                    if (rand() < 0.15) continue; // algún hueco de cobertura
                    var x = (c + 0.5 + (r % 2 ? 0.35 : -0.15) + (rand() - 0.5) * 0.35) * (W_KM / cols);
                    var y = (r + 0.5 + (rand() - 0.5) * 0.35) * (H_KM / rows);
                    var az0 = Math.round(rand() * 120);
                    sites.push({ x: x, y: y, az: [az0, az0 + 120, az0 + 240], id: sites.length + 1 });
                }
            }
            // Ruta: recorrido urbano en tramos ortogonales, como un drive test real
            route = [];
            var px = 0.2, py = 0.6 + rand() * (H_KM - 1.2);
            route.push([px, py]);
            var horizontal = true;
            while (px < W_KM - 0.2 && route.length < 14) {
                if (horizontal) px = Math.min(W_KM - 0.2, px + 0.7 + rand() * 1.3);
                else py = Math.min(H_KM - 0.15, Math.max(0.15, py + (rand() < 0.5 ? -1 : 1) * (0.8 + rand() * 1.5)));
                route.push([px, py]);
                horizontal = !horizontal;
            }
            samples = [];
            for (var i = 1; i < route.length; i++) {
                var a = route[i - 1], b = route[i];
                var len = Math.hypot(b[0] - a[0], b[1] - a[1]);
                var n = Math.max(2, Math.round(len / 0.06));
                for (var k = 0; k < n; k++) {
                    var t = k / n;
                    var sx = a[0] + (b[0] - a[0]) * t, sy = a[1] + (b[1] - a[1]) * t;
                    var best = bestServer(sx, sy);
                    samples.push({ x: sx, y: sy, rsrp: best.rsrp + (rand() - 0.5) * 6, site: best.site });
                }
            }
            var good = samples.filter(function (s) { return s.rsrp >= -105; }).length;
            if (statEl) statEl.innerHTML = '<b>' + Math.round(100 * good / samples.length) + '%</b> de muestras &ge; -105 dBm';
        }

        function rsrpFrom(site, x, y) {
            var d = Math.max(0.03, Math.hypot(x - site.x, y - site.y));
            var bearing = (Math.atan2(x - site.x, -(y - site.y)) * 180 / Math.PI + 360) % 360;
            var bestA = 99;
            site.az.forEach(function (az) {
                var diff = Math.abs(((bearing - az + 540) % 360) - 180);
                bestA = Math.min(bestA, Math.min(12 * Math.pow(diff / 65, 2), 20));
            });
            return P_RS + G_ANT - bestA - (128.1 + 37.6 * Math.log10(d)) - 6; // 6 dB de pérdidas por edificaciones
        }
        function bestServer(x, y) {
            var best = { rsrp: -200, site: null };
            sites.forEach(function (s) {
                var r = rsrpFrom(s, x, y);
                if (r > best.rsrp) best = { rsrp: r, site: s };
            });
            return best;
        }
        function colorFor(v) {
            for (var i = 0; i < BINS.length; i++) if (v >= BINS[i].min) return css(BINS[i].v);
            return css('--rsrp-5');
        }

        var scale = 1, dpr = 1;
        function resize() {
            var rect = cv.getBoundingClientRect();
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            cv.width = Math.round(rect.width * dpr);
            cv.height = Math.round(rect.width * 0.75 * dpr);
            scale = cv.width / W_KM;
        }

        function drawBase() {
            ctx.fillStyle = css('--map-bg');
            ctx.fillRect(0, 0, cv.width, cv.height);
            // Cuadrícula de 250 m
            ctx.strokeStyle = css('--map-grid');
            ctx.lineWidth = 1 * dpr;
            for (var gx = 0; gx <= W_KM; gx += 0.5) { ctx.beginPath(); ctx.moveTo(gx * scale, 0); ctx.lineTo(gx * scale, cv.height); ctx.stroke(); }
            for (var gy = 0; gy <= H_KM; gy += 0.5) { ctx.beginPath(); ctx.moveTo(0, gy * scale); ctx.lineTo(cv.width, gy * scale); ctx.stroke(); }
            // Calle de la ruta
            ctx.strokeStyle = css('--map-road');
            ctx.lineWidth = 9 * dpr;
            ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            ctx.beginPath();
            route.forEach(function (p, i) { var X = p[0] * scale, Y = p[1] * scale; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); });
            ctx.stroke();
            // Sitios y sectores
            var ink = css('--ink'), sig = css('--signal');
            sites.forEach(function (s) {
                var X = s.x * scale, Y = s.y * scale, R = 0.3 * scale;
                s.az.forEach(function (az) {
                    var a = (az - 90) * Math.PI / 180, half = 32 * Math.PI / 180;
                    ctx.beginPath(); ctx.moveTo(X, Y);
                    ctx.arc(X, Y, R, a - half, a + half); ctx.closePath();
                    ctx.globalAlpha = 0.16; ctx.fillStyle = sig; ctx.fill();
                    ctx.globalAlpha = 0.7; ctx.strokeStyle = sig; ctx.lineWidth = 1.2 * dpr; ctx.stroke();
                    ctx.globalAlpha = 1;
                });
                ctx.beginPath(); ctx.arc(X, Y, 3.5 * dpr, 0, Math.PI * 2); ctx.fillStyle = ink; ctx.fill();
            });
            // Escala gráfica de 500 m
            var x0 = 12 * dpr, y0 = cv.height - 14 * dpr, len = 0.5 * scale;
            ctx.strokeStyle = ink; ctx.lineWidth = 2 * dpr; ctx.lineCap = 'butt';
            ctx.beginPath(); ctx.moveTo(x0, y0 - 5 * dpr); ctx.lineTo(x0, y0); ctx.lineTo(x0 + len, y0); ctx.lineTo(x0 + len, y0 - 5 * dpr); ctx.stroke();
            ctx.fillStyle = ink; ctx.font = (11 * dpr) + 'px "IBM Plex Sans", system-ui, sans-serif';
            ctx.fillText('500 m', x0 + len + 6 * dpr, y0);
        }

        function drawSamples(count) {
            var r = 3.2 * dpr;
            for (var i = 0; i < count && i < samples.length; i++) {
                var s = samples[i];
                ctx.beginPath(); ctx.arc(s.x * scale, s.y * scale, r, 0, Math.PI * 2);
                ctx.fillStyle = colorFor(s.rsrp); ctx.fill();
            }
        }

        function render(animate) {
            cancelAnimationFrame(raf);
            resize();
            if (!animate || reduceMotion) { drawBase(); drawSamples(samples.length); return; }
            var shown = 0, step = Math.max(2, Math.round(samples.length / 90));
            (function frame() {
                drawBase();
                shown += step;
                drawSamples(shown);
                if (shown < samples.length) raf = requestAnimationFrame(frame);
            })();
        }

        cv.addEventListener('mousemove', function (e) {
            if (!probeEl) return;
            var rect = cv.getBoundingClientRect();
            var x = (e.clientX - rect.left) / rect.width * W_KM;
            var y = (e.clientY - rect.top) / rect.height * H_KM;
            var b = bestServer(x, y);
            probeEl.textContent = 'Puntero: ' + b.rsrp.toFixed(0) + ' dBm, best server sitio ' + (b.site ? b.site.id : '-');
        });
        cv.addEventListener('mouseleave', function () { if (probeEl) probeEl.textContent = ''; });

        var again = document.getElementById('coverageAgain');
        if (again) again.addEventListener('click', function () { seed = Math.floor(Math.random() * 1e6) + 1; build(); render(true); });

        build();
        render(true);
        var rt;
        window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { render(false); }, 150); });
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { render(false); });
    }

    /* ---------- Trayectoria tipo Gantt ---------- */

    /* ---------- Datos: todo el contenido editable vive en /data ---------- */
    function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
    function ym(v) { if (!v) return null; var p = String(v).split('-'); return +p[0] + ((+p[1] || 1) - 1) / 12; }
    function loadJSON(name) {
        return fetch('data/' + name + '.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(name); return r.json(); });
    }
    var MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    function fecha(iso) { var p = String(iso).split('-'); return (p[2] ? +p[2] + ' ' : '') + MESES[(+p[1] || 1) - 1] + ' ' + p[0]; }

    function when(id, name, fn) {
        var el = document.getElementById(id);
        if (!el) return;
        loadJSON(name).then(function (d) { fn(el, d); }).catch(function () { el.classList.add('data-error'); });
    }
    when('gantt', 'trayectoria', buildGantt);
    when('learning', 'formacion', buildLearning);
    when('postsHome', 'articulos', function (el, d) { buildPosts(el, d, true); });
    when('postsBlog', 'articulos', function (el, d) { buildPosts(el, d, false); });
    when('recs', 'recomendaciones', buildRecs);

    function buildPosts(root, d, compact) {
        root.innerHTML = d.articulos.map(function (p) {
            var fb = p.imagen_respaldo ? ' onerror="this.onerror=null;this.src=\'' + esc(p.imagen_respaldo) + '\'"' : '';
            var links = '<a class="post-li" href="' + esc(p.url) + '" target="_blank" rel="noopener">Leer en LinkedIn</a>';
            if (p.copia_local && !compact) links += '<a href="' + esc(p.copia_local) + '">Copia en este sitio</a>';
            return '<article class="post">' +
                (p.imagen ? '<img src="' + esc(p.imagen) + '" alt="" loading="lazy" width="720" height="405"' + fb + '>' : '') +
                '<div class="post-body"><p class="post-meta">' + esc(p.tema) + ' · ' + fecha(p.fecha) + '</p>' +
                '<h3><a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.titulo) + '</a></h3>' +
                (compact ? '' : '<p class="post-sum">' + esc(p.resumen) + '</p>') +
                '<p class="post-links">' + links + '</p></div></article>';
        }).join('');
        var all = document.querySelectorAll('[data-articulos-todos]');
        Array.prototype.forEach.call(all, function (a) { a.href = d.todos; });
    }

    function buildRecs(root, d) {
        var list = d.recomendaciones.filter(function (r) { return r.mostrar !== false; });
        root.innerHTML = list.map(function (r) {
            return '<figure class="quote"><blockquote><p>' + esc(r.texto) + '</p></blockquote>' +
                '<figcaption>' + esc(r.autor) + (r.empresa ? ', ' + esc(r.empresa) : '') + (r.traducido ? ' <span>Traducido del inglés</span>' : '') + '</figcaption></figure>';
        }).join('');
        var n = document.getElementById('recsCount');
        if (n) n.textContent = (list.length === 2 ? 'Dos' : list.length) + ' de las ' + d.total + ' recomendaciones que tengo en LinkedIn.';
        var a = document.getElementById('recsAll');
        if (a) { a.href = d.todas; a.textContent = 'Ver las ' + d.total + ' recomendaciones en LinkedIn'; }
    }

    function fmt(y) {
        var m = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
        var yr = Math.floor(y), mo = Math.min(11, Math.round((y - yr) * 12));
        return m[mo] + ' ' + yr;
    }

    function buildGantt(root, data) {
        var COLORS = data.empresas || {};
        var ROLES = data.cargos.map(function (c) {
            return { org: c.empresa, sub: c.detalle || '', title: c.cargo, place: c.lugar || '', from: ym(c.desde), to: ym(c.hasta), now: !!c.actual || !c.hasta, lead: !!c.lidera, items: c.logros || [] };
        }).sort(function (a, b) { return a.from - b.from; });
        var orgStyle = function (o) { return '--org:' + (COLORS[o] || '#586679'); };
        var d = new Date(), nowY = d.getFullYear() + d.getMonth() / 12;
        ROLES.forEach(function (r) { if (r.now) r.to = Math.max(r.from + 0.3, nowY); });
        var START = 2011, END = Math.ceil(nowY + 0.01), SPAN = END - START;
        var pct = function (y) { return ((y - START) / SPAN * 100).toFixed(3) + '%'; };
        var span = function (a, b) { return 'left:' + pct(a) + ';width:' + ((b - a) / SPAN * 100).toFixed(3) + '%'; };

        // 1) Empleadores: tramos continuos por empresa
        var stints = [];
        ROLES.forEach(function (r, i) {
            var last = stints[stints.length - 1];
            if (last && last.org === r.org && r.from - last.to < 0.6) { last.to = r.to; last.roles.push(i); }
            else stints.push({ org: r.org, from: r.from, to: r.to, roles: [i] });
        });
        // 2) Periodos liderando (une cargos con lead contiguos)
        var leads = [];
        ROLES.forEach(function (r) {
            if (!r.lead) return;
            var last = leads[leads.length - 1];
            if (last && r.from - last.to < 0.6) last.to = r.to; else leads.push({ from: r.from, to: r.to });
        });
        var leadYears = leads.reduce(function (t, l) { return t + (l.to - l.from); }, 0);

        var html = '<div class="tl-summary">' +
            '<div class="tl-lane"><span class="tl-name">Dónde trabajé</span><div class="tl-track">' +
            stints.map(function (st, k) {
                var w = (st.to - st.from) / SPAN * 100;
                return '<button type="button" class="tl-seg" style="' + orgStyle(st.org) + ';' + span(st.from, st.to) + '" data-stint="' + k + '" title="' + esc(st.org) + ', ' + fmt(st.from) + ' a ' + (ROLES[st.roles[st.roles.length - 1]].now ? 'hoy' : fmt(st.to)) + '"><span>' + esc(st.org) + '</span></button>';
            }).join('') + '</div></div>' +
            '<div class="tl-lane"><span class="tl-name">Liderando equipos</span><div class="tl-track">' +
            leads.map(function (l) { return '<span class="tl-lead" style="' + span(l.from, l.to) + '"></span>'; }).join('') +
            '</div></div>' +
            '<div class="tl-lane tl-axis" aria-hidden="true"><span class="tl-name"></span><div class="tl-track">';
        for (var y = START; y <= END; y++) {
            if ((y - START) % 2 === 0 || y === END) html += '<span style="left:' + pct(y) + '">' + y + '</span>';
        }
        html += '</div></div>' +
            '<p class="tl-legend">' + stints.map(function (st) { return st.org; }).filter(function (o, i, arr) { return arr.indexOf(o) === i; }).map(function (o) { return '<span style="' + orgStyle(o) + '"><i></i>' + esc(o) + '</span>'; }).join('') + '<span><i class="lead"></i>Liderando equipos</span></p>' +
            '<p class="tl-caption">' + Math.floor(nowY - 2012) + ' años desde mi primer equipo a cargo; ' + Math.round(leadYears) + ' de ellos liderando personas o proyectos.</p>' +
            '</div>';

        // 3) Cargos, del más reciente al primero, agrupados por empresa
        html += '<ol class="tl-roles">';
        stints.slice().reverse().forEach(function (st) {
            var k = stints.indexOf(st);
            html += '<li class="tl-group" style="' + orgStyle(st.org) + '" id="stint-' + k + '"><p class="tl-org"><i aria-hidden="true"></i>' + esc(st.org) +
                '<span>' + ROLES[st.roles[0]].sub + '</span></p><ol>';
            st.roles.slice().reverse().forEach(function (idx) {
                var r = ROLES[idx];
                html += '<li><details' + (r.now ? ' open' : '') + '><summary>' +
                    '<span class="tl-when">' + fmt(r.from) + ' a ' + (r.now ? 'hoy' : fmt(r.to)) + '</span>' +
                    '<span class="tl-title">' + r.title + (r.lead ? ' <em class="tl-badge">Lideré equipo</em>' : '') + '</span>' +
                    '</summary><div class="tl-body"><p class="tl-place">' + r.place + '</p><ul>' +
                    r.items.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul></div></details></li>';
            });
            html += '</ol></li>';
        });
        html += '</ol>';
        root.innerHTML = html;

        var segs = root.querySelectorAll('.tl-seg');
        function fitLabels() {
            Array.prototype.forEach.call(segs, function (b) {
                b.classList.remove('narrow');
                var sp = b.querySelector('span');
                if (sp && sp.scrollWidth > b.clientWidth - 4) b.classList.add('narrow');
            });
        }
        fitLabels();
        if (window.ResizeObserver) new ResizeObserver(fitLabels).observe(root.querySelector('.tl-track'));
        Array.prototype.forEach.call(root.querySelectorAll('.tl-seg'), function (b) {
            b.addEventListener('click', function () {
                var g = document.getElementById('stint-' + b.dataset.stint);
                if (!g) return;
                var first = g.querySelector('details');
                if (first) first.open = true;
                g.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
            });
        });
    }

    /* ---------- Formación continua: cursos del CV por año y área ---------- */
    function buildLearning(root, data) {
        var AREAS = data.areas;
        var COURSES = data.cursos.map(function (c) { return [c.anio, c.area, c.curso, c.institucion]; });
        var css = '', cs = getComputedStyle(document.documentElement);
        Object.keys(AREAS).forEach(function (k) {
            if (!cs.getPropertyValue('--a-' + k).trim()) css += ':root{--a-' + k + ':' + ((data.colores || {})[k] || '#586679') + '}';
            css += '.a-' + k + '{--a:var(--a-' + k + ')}';
        });
        var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
        var years = COURSES.map(function (c) { return c[0]; });
        var Y0 = Math.min.apply(null, years), Y1 = Math.max.apply(null, years);
        var filter = 'all', current = null;

        var total = root.querySelector('[data-learn-total]');
        var chips = root.querySelector('.learn-filters');
        var chart = root.querySelector('.learn-chart');
        var detail = root.querySelector('.learn-detail');

        // Chips de filtro con su conteo
        var allBtn = chip('all', 'Todas', COURSES.length);
        chips.appendChild(allBtn);
        Object.keys(AREAS).forEach(function (k) {
            chips.appendChild(chip(k, AREAS[k], COURSES.filter(function (c) { return c[1] === k; }).length));
        });
        function chip(key, label, n) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'chip learn-chip' + (key !== 'all' ? ' a-' + key : '');
            b.innerHTML = (key !== 'all' ? '<i aria-hidden="true"></i>' : '') + esc(label) + ' <span>' + n + '</span>';
            b.setAttribute('aria-pressed', key === filter ? 'true' : 'false');
            b.addEventListener('click', function () { filter = key; render(); });
            b.dataset.key = key;
            return b;
        }

        var cols = [];
        for (var y = Y0; y <= Y1; y++) {
            var col = document.createElement('button');
            col.type = 'button';
            col.className = 'learn-col';
            col.dataset.year = y;
            col.innerHTML = '<span class="stack"></span><span class="yr">' + (y % 5 === 0 || y === Y1 ? y : '&rsquo;' + String(y).slice(2)) + '</span>';
            (function (yy) { col.addEventListener('click', function () { current = yy; render(); }); })(y);
            chart.appendChild(col);
            cols.push(col);
        }

        function list() {
            return COURSES.filter(function (c) { return filter === 'all' || c[1] === filter; });
        }

        function render() {
            var rows = list();
            Array.prototype.forEach.call(chips.children, function (b) { b.setAttribute('aria-pressed', b.dataset.key === filter ? 'true' : 'false'); });
            if (total) total.textContent = rows.length + ' cursos y talleres desde ' + Math.min.apply(null, rows.map(function (c) { return c[0]; }));
            var byYear = {};
            rows.forEach(function (c) { (byYear[c[0]] = byYear[c[0]] || []).push(c); });
            if (current === null || !byYear[current]) {
                                current = Math.max.apply(null, Object.keys(byYear).map(Number)); // abre en el año más reciente
            }
            cols.forEach(function (col) {
                var y = +col.dataset.year, items = byYear[y] || [];
                var stack = col.querySelector('.stack');
                stack.innerHTML = items.map(function (c) { return '<i class="a-' + c[1] + '"></i>'; }).join('');
                col.disabled = !items.length;
                col.setAttribute('aria-pressed', y === current ? 'true' : 'false');
                col.setAttribute('aria-label', y + ': ' + items.length + (items.length === 1 ? ' curso' : ' cursos'));
            });
            var sel = byYear[current] || [];
            detail.innerHTML = '<p class="learn-head"><strong>' + current + '</strong> ' + sel.length + (sel.length === 1 ? ' curso' : ' cursos') +
                (filter !== 'all' ? ' de ' + esc(AREAS[filter].toLowerCase()) : '') + '</p>' +
                '<ul>' + sel.map(function (c) {
                    return '<li class="a-' + c[1] + '"><i aria-hidden="true"></i><span><strong>' + esc(c[2]) + '</strong>' + esc(c[3]) + '</span></li>';
                }).join('') + '</ul>';
        }
        render();
    }

    var yearEl = document.getElementById('year');
    if (yearEl) yearEl.textContent = new Date().getFullYear();
})();
