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
    var ROLES = [
        { org: 'TIGO', sub: 'Millicom', from: 2011.17, to: 2011.67, title: 'Practicante de Optimización de Acceso', place: 'Cochabamba',
          items: ['Optimización de cobertura y análisis de calidad de servicio GSM/UMTS', 'Recolección de datos de drive test e informes técnicos'] },
        { org: "Mercy's / Nokia", sub: 'Servicios para NSN', from: 2012.25, to: 2012.58, title: 'Jefe técnico de drive test, proyecto Benchmarking', place: 'Cochabamba, Santa Cruz, La Paz',
          items: ['Jefe técnico del equipo de drive test y post proceso para el benchmarking 2012 del eje troncal'] },
        { org: "Mercy's / Nokia", sub: 'Servicios para NSN', from: 2012.58, to: 2014.0, title: 'Ingeniero de campo RF y capacitador', place: 'Santa Cruz y Cochabamba',
          items: ['Drive test para optimización GSM, UMTS/WCDMA, HSDPA y HSDPA+ por encargo de NSN para VIVA', 'Capacitador: formé a nuevo personal en el uso de TEMS Investigation para recolección de datos y post proceso'] },
        { org: "Mercy's / Nokia", sub: 'Servicios para NSN', from: 2014.0, to: 2015.5, title: 'RF Drive Test Team Leader nacional', place: '9 ciudades de Bolivia', lead: true,
          items: ['Lideré el equipo nacional de drive test en Cochabamba, La Paz, Santa Cruz, Sucre, Tarija, Oruro, Potosí, Beni y Pando', 'Gestión de contratistas, riesgos, costos y reuniones de seguimiento del proyecto', 'Reportes de optimización GSM, UMTS, HSPA+ multi-carrier y LTE'] },
        { org: 'ENTEL', sub: 'Internet rural', from: 2015.5, to: 2017.0, title: 'Ingeniero de Acceso, red móvil e internet rural', place: 'La Paz', lead: true,
          items: ['Responsable del rollout nacional de 551 sitios GSM/UMTS/HSDPA+: planificación, integración y optimización', 'Estimación, presupuesto, plan de riesgos y administración de contratos con proveedores', 'Predicciones de cobertura en ASSET para nuevas expansiones'] },
        { org: 'VIVA', sub: 'Nuevatel PCS', from: 2017.5, to: 2019.0, title: 'Especialista en Análisis de Red de Acceso', place: 'Cochabamba',
          items: ['Análisis de la red GSM/UMTS/LTE de Cochabamba y ciudades capitales', 'Detección de interferencias (RTWP), monitoreo de alarmas y KPIs, reclamos corporativos'] },
        { org: 'VIVA', sub: 'Nuevatel PCS', from: 2019.0, to: 2020.25, title: 'Modelador de Datos', place: 'Cochabamba', lead: true,
          items: ['Líder del grupo de modelado de datos y automatización para análisis de red, expansión, mercado y calidad', 'Reportes regulatorios y de capacidad en Tableau; auditoría de parámetros con Tableau Prep'] },
        { org: 'VIVA', sub: 'Nuevatel PCS', from: 2020.25, to: 2021.17, title: 'Optimizador de Red de Acceso', place: 'Cochabamba', lead: true,
          items: ['Optimización 2G/3G/LTE FDD-TDD, planes de vecinas, TAC/LAC y licencias RRC', 'Activación y tuning de X2 y ANR; CAPEX/OPEX del área de optimización'] },
        { org: 'VIVA', sub: 'Nuevatel PCS', from: 2021.17, to: 2024.92, title: 'Ingeniero de Planificación y Optimización de Acceso Radio', place: 'Cochabamba', lead: true,
          items: ['Diseño y optimización 3G/LTE FDD/TDD para Nokia, Huawei y ZTE con simulaciones en ASSET', 'Evaluación técnico-económica de soluciones de vendors y presupuestos CAPEX/OPEX', 'Ampliación de ancho de banda LTE in-house: reconocimiento por ahorro de USD 10.658'] },
        { org: 'VIVA', sub: 'Nuevatel PCS', from: 2024.92, to: 2025.17, title: 'Administrador de Optimización de Red', place: 'Cochabamba', lead: true,
          items: ['Lideré la optimización RAN 2G/3G/LTE: KPIs, experiencia del cliente y análisis de CAPEX/OPEX', 'Definí estrategias de optimización y planificación de capacidad', 'Coordiné drive test, incidentes críticos VIP/B2B y automatización con Python y SQL'] },
        { org: 'TIGO', sub: 'Millicom', from: 2025.17, to: null, title: 'Ingeniero Sénior de Calidad de Redes de Radio', place: 'Santa Cruz', now: true, lead: true,
          items: ['Análisis de rendimiento de la red LTE con foco en KPIs y experiencia del cliente', 'Troubleshooting y optimización RF de cobertura, capacidad y calidad', 'Análisis de OSS y analítica con QGIS y Python'] }
    ];

    var gantt = document.getElementById('gantt');
    if (gantt) buildGantt(gantt);

    function fmt(y) {
        var m = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
        var yr = Math.floor(y), mo = Math.min(11, Math.round((y - yr) * 12));
        return m[mo] + ' ' + yr;
    }

    function buildGantt(root) {
        var d = new Date(), nowY = d.getFullYear() + d.getMonth() / 12;
        ROLES.forEach(function (r) { if (r.now) r.to = Math.max(r.from + 0.3, nowY); });
        var START = 2011, END = Math.max(2027, Math.ceil(nowY + 0.2)), SPAN = END - START;
        var pct = function (y) { return ((y - START) / SPAN * 100) + '%'; };
        var ORG_CLASS = { 'TIGO': 'o-tigo', 'VIVA': 'o-viva', 'ENTEL': 'o-entel', "Mercy's / Nokia": 'o-nokia' };

        var inner = document.createElement('div');
        inner.className = 'gantt-inner';
        inner.style.setProperty('--years', SPAN);

        var axis = document.createElement('div');
        axis.className = 'gantt-axis';
        axis.innerHTML = '<span class="gantt-axis-label">Cargo</span><div class="scale" aria-hidden="true"></div>';
        for (var y = START; y <= END; y++) {
            var s = document.createElement('span');
            s.style.left = pct(y);
            s.textContent = y;
            if ((y - START) % 2) s.className = 'minor';
            axis.querySelector('.scale').appendChild(s);
        }
        inner.appendChild(axis);

        var buttons = [];
        var order = ROLES.map(function (r, i) { return i; }).reverse(); // más reciente arriba
        order.forEach(function (idx) {
            var r = ROLES[idx];
            var row = document.createElement('div');
            row.className = 'gantt-row ' + (ORG_CLASS[r.org] || '');
            var label = document.createElement('div');
            label.className = 'gantt-label';
            label.innerHTML = '<strong>' + r.title + '</strong><span>' + r.org + ' &middot; ' + fmt(r.from) + ' a ' + (r.now ? 'hoy' : fmt(r.to)) + '</span>';
            var track = document.createElement('div');
            track.className = 'track';
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'bar' + (r.lead ? ' lead' : '');
            b.style.left = pct(r.from);
            b.style.width = 'max(10px, ' + ((r.to - r.from) / SPAN * 100) + '%)';
            b.setAttribute('aria-label', r.title + ', ' + r.org + ', ' + fmt(r.from) + ' a ' + (r.now ? 'hoy' : fmt(r.to)));
            b.setAttribute('aria-pressed', 'false');
            b.addEventListener('click', function () { select(idx); });
            row.addEventListener('click', function (e) { if (e.target !== b) select(idx); });
            buttons[idx] = { bar: b, row: row };
            track.appendChild(b);
            row.appendChild(label);
            row.appendChild(track);
            inner.appendChild(row);
        });
        root.appendChild(inner);

        var detail = document.getElementById('roleDetail');
        function select(idx) {
            var r = ROLES[idx];
            buttons.forEach(function (o, i) {
                if (!o) return;
                o.bar.setAttribute('aria-pressed', i === idx ? 'true' : 'false');
                o.row.classList.toggle('selected', i === idx);
            });
            if (!detail) return;
            detail.innerHTML =
                '<div><div class="when">' + fmt(r.from) + ' a ' + (r.now ? 'hoy' : fmt(r.to)) + '</div>' +
                '<h3>' + r.title + '</h3><p class="org">' + r.org + ', ' + r.sub + '. ' + r.place + '</p></div>' +
                '<ul>' + r.items.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>';
        }
        select(ROLES.length - 1); // abre en el cargo actual
    }

    var yearEl = document.getElementById('year');
    if (yearEl) yearEl.textContent = new Date().getFullYear();
})();
