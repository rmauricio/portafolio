#!/usr/bin/env python3
"""Escribe el contenido de data/*.json dentro del HTML.

Así la trayectoria, los cursos, los artículos y las recomendaciones quedan
como texto en index.html y blog.html: los leen Google, Bing, los buscadores
con IA y quien abra la página sin JavaScript. Con JavaScript, assets/site.js
reemplaza ese texto por las versiones interactivas.

Uso (desde la carpeta del sitio):
    python3 scripts/generar_html.py

Correlo cada vez que cambies algo en data/. importar_linkedin.py --aplicar
lo llama solo.
"""
import html
import json
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]


def datos(nombre):
    return json.loads((RAIZ / "data" / f"{nombre}.json").read_text(encoding="utf-8"))


def e(v):
    return html.escape(str(v or ""), quote=True)


def mes(v):
    if not v:
        return "hoy"
    a, m = v.split("-")[:2]
    return f"{MESES[int(m) - 1]} {a}"


def fecha(iso):
    p = iso.split("-")
    return (f"{int(p[2])} " if len(p) > 2 else "") + f"{MESES[int(p[1]) - 1]} {p[0]}"


def trayectoria():
    d = datos("trayectoria")
    cargos = sorted(d["cargos"], key=lambda c: c["desde"], reverse=True)
    filas = []
    for c in cargos:
        lider = " <em class=\"tl-badge\">Lideré equipo</em>" if c.get("lidera") else ""
        logros = "".join(f"<li>{l}</li>" for l in c.get("logros", []))
        filas.append(
            f'<li><p class="tl-when">{mes(c["desde"])} a {mes(c.get("hasta"))}, {e(c["empresa"])}</p>'
            f'<h3 class="tl-title">{c["cargo"]}{lider}</h3>'
            f'<p class="tl-place">{c.get("lugar", "")}</p><ul>{logros}</ul></li>')
    return '<ol class="tl-static">' + "".join(filas) + "</ol>"


def cursos():
    d = datos("formacion")
    areas = d["areas"]
    por_anio = {}
    for c in d["cursos"]:
        por_anio.setdefault(c["anio"], []).append(c)
    bloques = []
    for anio in sorted(por_anio, reverse=True):
        items = "".join(
            f'<li class="a-{e(c["area"])}"><i aria-hidden="true"></i><span><strong>{e(c["curso"])}</strong>'
            f'{e(c["institucion"])}, {e(areas.get(c["area"], ""))}</span></li>' for c in por_anio[anio])
        bloques.append(f'<p class="learn-head"><strong>{anio}</strong> {len(por_anio[anio])} cursos</p><ul>{items}</ul>')
    return "".join(bloques)


def articulos(compacto):
    d = datos("articulos")
    out = []
    for p in d["articulos"]:
        img = f'<img src="{e(p["imagen_respaldo"] if p.get("imagen_respaldo") else p["imagen"])}" alt="" loading="lazy" width="720" height="405">' if p.get("imagen") else ""
        enlaces = f'<a class="post-li" href="{e(p["url"])}" target="_blank" rel="noopener">Leer en LinkedIn</a>'
        if p.get("copia_local") and not compacto:
            enlaces += f'<a href="{e(p["copia_local"])}">Copia en este sitio</a>'
        resumen = "" if compacto else f'<p class="post-sum">{e(p["resumen"])}</p>'
        out.append(f'<article class="post">{img}<div class="post-body"><p class="post-meta">{e(p["tema"])} · {fecha(p["fecha"])}</p>'
                   f'<h3><a href="{e(p["url"])}" target="_blank" rel="noopener">{e(p["titulo"])}</a></h3>{resumen}'
                   f'<p class="post-links">{enlaces}</p></div></article>')
    return "".join(out)


def recomendaciones():
    d = datos("recomendaciones")
    out = []
    for r in d["recomendaciones"]:
        if r.get("mostrar") is False:
            continue
        trad = " <span>Traducido del inglés</span>" if r.get("traducido") else ""
        emp = f', {e(r["empresa"])}' if r.get("empresa") else ""
        out.append(f'<figure class="quote"><blockquote><p>{e(r["texto"])}</p></blockquote>'
                   f'<figcaption>{e(r["autor"])}{emp}{trad}</figcaption></figure>')
    return "".join(out)


def cv_experiencia():
    d = datos("trayectoria")
    out = []
    for c in sorted(d["cargos"], key=lambda c: c["desde"], reverse=True):
        logros = "".join(f"<li>{l}</li>" for l in c.get("logros", []))
        emp = c["empresa"] + (f' ({c["detalle"]})' if c.get("detalle") else "")
        out.append(f'<div class="job"><p class="when">{mes(c["desde"])} a {mes(c.get("hasta"))}</p>'
                   f'<div><h3>{c["cargo"]}</h3><p class="org">{e(emp)}, {c.get("lugar", "")}</p><ul>{logros}</ul></div></div>')
    return "".join(out)


def reemplazar(texto, marca, contenido):
    patron = re.compile(r"(<!-- datos:%s -->).*?(<!-- /datos:%s -->)" % (marca, marca), re.S)
    if not patron.search(texto):
        raise SystemExit(f"Falta la marca <!-- datos:{marca} --> en el HTML")
    return patron.sub(lambda m: m.group(1) + contenido + m.group(2), texto)


def main():
    cambios = {
        "index.html": {"trayectoria": trayectoria(), "formacion": cursos(),
                       "articulos": articulos(True), "recomendaciones": recomendaciones()},
        "blog.html": {"articulos": articulos(False)},
        "cv.html": {"experiencia": cv_experiencia()},
    }
    for archivo, partes in cambios.items():
        ruta = RAIZ / archivo
        texto = ruta.read_text(encoding="utf-8")
        for marca, contenido in partes.items():
            texto = reemplazar(texto, marca, contenido)
        ruta.write_text(texto, encoding="utf-8")
        print(f"{archivo}: actualizado ({', '.join(partes)})")


if __name__ == "__main__":
    main()
