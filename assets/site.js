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
        { org: "Mercy's / Nokia", sub: 'Servicios para NSN', from: 2012.25, to: 2012.58, title: 'Jefe técnico de drive test, proyecto Benchmarking', place: 'Cochabamba, Santa Cruz, La Paz', lead: true,
          items: ['Jefe técnico del equipo de drive test y post proceso para el benchmarking 2012 del eje troncal'] },
        { org: "Mercy's / Nokia", sub: 'Servicios para NSN', from: 2012.58, to: 2014.0, title: 'Ingeniero de campo RF y capacitador', place: 'Santa Cruz y Cochabamba',
          items: ['Drive test para optimización GSM, UMTS/WCDMA, HSDPA y HSDPA+ por encargo de NSN para VIVA', 'Capacitador: formé a nuevo personal en el uso de TEMS Investigation para recolección de datos y post proceso'] },
        { org: "Mercy's / Nokia", sub: 'Servicios para NSN', from: 2014.0, to: 2015.5, title: 'RF Drive Test Team Leader nacional', place: '9 ciudades de Bolivia', lead: true,
          items: ['Lideré el equipo nacional de drive test en Cochabamba, La Paz, Santa Cruz, Sucre, Tarija, Oruro, Potosí, Beni y Pando', 'Gestión de contratistas, riesgos, costos y reuniones de seguimiento del proyecto', 'Reportes de optimización GSM, UMTS, HSPA+ multi-carrier y LTE'] },
        { org: 'ENTEL', sub: 'Internet rural', from: 2015.5, to: 2017.0, title: 'Ingeniero de Acceso, red móvil e internet rural', place: 'La Paz', lead: true,
          items: ['Responsable del rollout nacional de 551 sitios GSM/UMTS/HSDPA+: planificación, integración y optimización', 'Estimación, presupuesto, plan de riesgos y administración de contratos con proveedores', 'Proyecto 88 Power Cube: 88 sistemas DC fotovoltaicos para radiobases sin red eléctrica comercial', 'Predicciones de cobertura en ASSET para nuevas expansiones'] },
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
        var START = 2011, END = Math.ceil(nowY + 0.01), SPAN = END - START;
        var pct = function (y) { return ((y - START) / SPAN * 100).toFixed(3) + '%'; };
        var span = function (a, b) { return 'left:' + pct(a) + ';width:' + ((b - a) / SPAN * 100).toFixed(3) + '%'; };
        var ORG_CLASS = { 'TIGO': 'o-tigo', 'VIVA': 'o-viva', 'ENTEL': 'o-entel', "Mercy's / Nokia": 'o-nokia' };
        var ORG_NAME = { 'TIGO': 'TIGO', 'VIVA': 'VIVA', 'ENTEL': 'ENTEL', "Mercy's / Nokia": "Mercy's / Nokia" };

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
                return '<button type="button" class="tl-seg ' + ORG_CLASS[st.org] + '' + '" style="' + span(st.from, st.to) + '" data-stint="' + k + '" title="' + ORG_NAME[st.org] + ', ' + fmt(st.from) + ' a ' + (ROLES[st.roles[st.roles.length - 1]].now ? 'hoy' : fmt(st.to)) + '"><span>' + ORG_NAME[st.org] + '</span></button>';
            }).join('') + '</div></div>' +
            '<div class="tl-lane"><span class="tl-name">Liderando equipos</span><div class="tl-track">' +
            leads.map(function (l) { return '<span class="tl-lead" style="' + span(l.from, l.to) + '"></span>'; }).join('') +
            '</div></div>' +
            '<div class="tl-lane tl-axis" aria-hidden="true"><span class="tl-name"></span><div class="tl-track">';
        for (var y = START; y <= END; y++) {
            if ((y - START) % 2 === 0 || y === END) html += '<span style="left:' + pct(y) + '">' + y + '</span>';
        }
        html += '</div></div>' +
            '<p class="tl-legend">' + ['TIGO', "Mercy's / Nokia", 'ENTEL', 'VIVA'].map(function (o) { return '<span class="' + ORG_CLASS[o] + '"><i></i>' + o + '</span>'; }).join('') + '<span><i class="lead"></i>Liderando equipos</span></p>' +
            '<p class="tl-caption">' + Math.floor(nowY - 2012) + ' años desde mi primer equipo a cargo; ' + Math.round(leadYears) + ' de ellos liderando personas o proyectos.</p>' +
            '</div>';

        // 3) Cargos, del más reciente al primero, agrupados por empresa
        html += '<ol class="tl-roles">';
        stints.slice().reverse().forEach(function (st) {
            var k = stints.indexOf(st);
            html += '<li class="tl-group ' + ORG_CLASS[st.org] + '" id="stint-' + k + '"><p class="tl-org"><i aria-hidden="true"></i>' + ORG_NAME[st.org] +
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
    var COURSES = [
        [2005, "redes", "Assembly and maintenance of computers", "Universidad Católica Boliviana"],
        [2008, "redes", "National Symposium on New Technologies INTEL", "Universidad Privada Boliviana"],
        [2009, "redes", "Grounding systems for telecommunications", "Comteco Corporation"],
        [2009, "redes", "Planning of 3.5G cellular networks", "Universidad Católica Boliviana"],
        [2009, "redes", "Satellite Systems", "Comteco Corporation"],
        [2009, "redes", "Technologies made in Bolivia", "Universidad Privada Boliviana"],
        [2009, "redes", "VoIP Basics", "Comteco Corporation"],
        [2010, "redes", "CCNA 1: Network Fundamentals (4.0)", "Cisco Networking Academy"],
        [2010, "redes", "CCNA 2: Routing Protocols and concepts (4.0)", "Cisco Networking Academy"],
        [2010, "redes", "Planning of 3G cellular networks", "Universidad Católica Boliviana"],
        [2010, "redes", "Structured cabling", "Universidad Católica Boliviana"],
        [2010, "redes", "Telecommunications power and energy systems", "Comteco Corporation"],
        [2011, "redes", "CCNA 3: LAN switching and Wireless (4.0)", "Cisco Networking Academy"],
        [2011, "redes", "CCNA 4: WAN access (4.0)", "Cisco Networking Academy"],
        [2015, "redes", "Jupiter srs System – Terminal Installation and operations training", "Hughes Satellite Solutions"],
        [2016, "gestion", "Introduction to Project Risk Management", "PMI Bolivia"],
        [2016, "gestion", "Practical Project Management (PMBOK-Guide)", "Universidad Católica Boliviana"],
        [2016, "gestion", "Project management with Microsoft Project and PMBOK", "CEGOS"],
        [2016, "redes", "GSM/UMTS SRAN8.0 BTS Operation and Maintenance Training", "Huawei Technologies"],
        [2016, "redes", "Introduction to the planning and optimization of mobile telecommunications networks", "E-SocialTech Training"],
        [2016, "redes", "LTE air interface & signaling", "E-SocialTech Training"],
        [2016, "redes", "MOSFTX3000 (ATCA) Operation and Maintenance Training", "Huawei Technologies"],
        [2016, "redes", "Mobile SoftSwitch Fundamental Training", "Huawei Technologies"],
        [2016, "redes", "Nat and load balancing – What's new in the IPv6 Protocol", "Cisco Networking Academy"],
        [2016, "redes", "UGW Routine Operation and Maintenance Training (2G/3G/4G)", "Huawei Technologies"],
        [2016, "redes", "UMG8900(IMS) Operation and Maintenance Training", "Huawei Technologies"],
        [2016, "redes", "USN ATCA platform Operation and Maintenance Training", "Huawei Technologies"],
        [2016, "rf", "WCDMA RAN Principle Training", "Huawei Technologies"],
        [2016, "rf", "WCDMA RF Optimization Training", "Huawei Technologies"],
        [2016, "rf", "WCDMA Radio Network Design and Planning Training", "Huawei Technologies"],
        [2017, "rf", "LTE Fundamentals for Engineers eLearning", "Qualcomm Wireless Academy"],
        [2017, "rf", "LTE Release 8/9 Technical Overview eLearning", "Qualcomm Wireless Academy"],
        [2019, "datos", "Data Engineering with Python", "Platzi"],
        [2019, "datos", "Data Science", "Platzi"],
        [2019, "datos", "Database Basics", "Platzi"],
        [2019, "datos", "MongoDB Basic Course", "Platzi"],
        [2019, "datos", "PostgreSQL", "Platzi"],
        [2019, "datos", "Practical course with Python", "Platzi"],
        [2019, "ia", "Practical fundamentals of machine learning", "Platzi"],
        [2019, "datos", "R fundamentals", "Platzi"],
        [2019, "datos", "SQL and MySQL", "Platzi"],
        [2019, "gestion", "Leaders in training", "Platzi"],
        [2020, "ia", "Introduction to Deep Learning", "Platzi"],
        [2020, "ia", "Introduction to Machine Learning", "Platzi"],
        [2020, "datos", "Linear Regression with Python", "Platzi"],
        [2020, "ia", "Machine Learning applied with Python", "Platzi"],
        [2020, "gestion", "Effective communication for teams", "Platzi"],
        [2020, "gestion", "Emotional intelligence", "Platzi"],
        [2020, "gestion", "Engineering Management", "Platzi"],
        [2020, "gestion", "Leadership for work teams", "Platzi"],
        [2020, "gestion", "Motivation for work teams", "Platzi"],
        [2020, "gestion", "Oratory and public speaking", "Platzi"],
        [2020, "gestion", "Project Management Basics", "Platzi"],
        [2020, "gestion", "StoryTelling", "Platzi"],
        [2020, "rf", "Huawei LTE KPI's", "Mobil Networks"],
        [2020, "rf", "Huawei LTE Optimization", "Mobil Networks"],
        [2020, "rf", "Huawei LTE Parameters", "Mobil Networks"],
        [2020, "rf", "Nokia LTE KPI's", "Mobil Networks"],
        [2020, "rf", "Nokia Optimization", "Mobil Networks"],
        [2021, "rf", "5G Hardware", "Telcoma Global"],
        [2021, "rf", "Ericsson LTE KPI & counters", "Mobil Networks"],
        [2021, "rf", "Ericsson LTE optimization", "Mobil Networks"],
        [2021, "rf", "Ericsson LTE parameters", "Mobil Networks"],
        [2021, "rf", "Ericsson VoLTE optimization", "Mobil Networks"],
        [2021, "rf", "HSDPA ADVANCED", "Mobil Networks"],
        [2021, "rf", "HSDPA OVERVIEW", "Mobil Networks"],
        [2021, "rf", "Integration and commissioning RBS/RNC/MSS Nokia", "Mobil Networks"],
        [2021, "rf", "Open RAN Enabling Wireless Networks", "Parallel Wireless"],
        [2021, "rf", "WCDMA BASICS", "Mobil Networks"],
        [2021, "rf", "WCDMA CAPACITY", "Mobil Networks"],
        [2021, "rf", "WCDMA HANDOVERS", "Mobil Networks"],
        [2021, "rf", "WCDMA RAB BEARERS", "Mobil Networks"],
        [2021, "rf", "WCDMA SWITCH AND POWER", "Mobil Networks"],
        [2022, "datos", "IPA-Automatización de Procesos Inteligente con Python", "Udemy"],
        [2022, "rf", "3G Optimization Basics", "Udemy"],
        [2022, "rf", "Geolocation system & drive test minimization", "Mobil Networks"],
        [2022, "rf", "HSPA Optimization", "Udemy"],
        [2022, "rf", "LTE Drop Call - RF Optimization Nokia", "Udemy"],
        [2023, "datos", "Comienza con Airflow", "Datamedia"],
        [2023, "rf", "LTE Accessibility - RF Optimization Nokia", "Udemy"],
        [2024, "datos", "QGIS Avanzado", "Udemy"],
        [2024, "gestion", "Fundamentos de la Dirección de Proyectos Predictivos", "Project Management Institute"],
        [2025, "gestion", "Fundamentos de la Dirección de Proyectos Ágiles", "Project Management Institute"],
        [2026, "ia", "Python para Ciencia de Datos: Machine Learning con Python", "Datademia"],
        [2026, "ia", "Claude Academy: Claude 101", "Anthropic"],
        [2026, "ia", "Claude Academy: Claude Code 101", "Anthropic"],
        [2026, "ia", "Claude Academy: Introduction to Claude Cowork", "Anthropic"]
    ];
    var AREAS = {
        rf: 'RF y vendors',
        redes: 'Redes y telecom',
        datos: 'Datos y automatización',
        ia: 'IA y machine learning',
        gestion: 'Gestión y liderazgo'
    };
    var learn = document.getElementById('learning');
    if (learn) buildLearning(learn);

    function buildLearning(root) {
        var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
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
