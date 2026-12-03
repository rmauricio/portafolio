#!/usr/bin/env python3
"""Importa novedades de tu copia de datos de LinkedIn a los archivos de /data.

Uso:
    python3 scripts/importar_linkedin.py RUTA_A_LA_COPIA            # solo muestra qué agregaría
    python3 scripts/importar_linkedin.py RUTA_A_LA_COPIA --aplicar  # escribe los cambios

RUTA_A_LA_COPIA puede ser el .zip que descargas de LinkedIn o la carpeta descomprimida.
Solo AGREGA lo que no existe: nunca modifica ni borra lo que ya está en /data.
Las recomendaciones nuevas entran ocultas ("mostrar": false) para que elijas cuáles publicar.
No subas la copia de LinkedIn al repositorio: incluye mensajes, contactos y tu correo.
"""
import csv, io, json, re, sys, unicodedata, zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DATA = RAIZ / "data"
MESES = {m: i + 1 for i, m in enumerate("jan feb mar apr may jun jul aug sep oct nov dec".split())}
MESES.update({"ene": 1, "abr": 4, "ago": 8, "dic": 12, "sept": 9})

# Palabras clave para clasificar un curso nuevo en un área del gráfico de Formación.
AREAS = [
    ("ia", r"\b(ia|ai|claude|machine learning|deep learning|inteligencia artificial|llm|genai|prompt|chatgpt|copilot)\b"),
    ("datos", r"python|sql|postgres|postgis|airflow|qgis|gis|data|datos|power ?bi|tableau|superset|etl|automatiz"),
    ("gestion", r"project|proyect|pmi|pmp|scrum|agil|ágil|lideraz|leader|management|gesti"),
    ("rf", r"lte|5g|nr\b|umts|wcdma|gsm|hspa|rf\b|radio|optimi|volte|ran\b|nokia|huawei|ericsson|zte|drive ?test"),
]


def norm(t):
    t = unicodedata.normalize("NFKD", str(t or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", t).strip()


def leer_csv(fuente, nombre):
    """Devuelve las filas de un CSV de la copia (zip o carpeta), saltando notas previas al encabezado."""
    texto = None
    if fuente.is_file() and fuente.suffix == ".zip":
        with zipfile.ZipFile(fuente) as z:
            for n in z.namelist():
                if Path(n).name.lower() == nombre.lower():
                    texto = z.read(n).decode("utf-8-sig")
    else:
        for p in fuente.rglob("*.csv"):
            if p.name.lower() == nombre.lower():
                texto = p.read_text(encoding="utf-8-sig")
    if texto is None:
        return []
    lineas = texto.splitlines()
    inicio = next((i for i, l in enumerate(lineas) if l.count(",") >= 1 and not l.lower().startswith("notes")), 0)
    return list(csv.DictReader(io.StringIO("\n".join(lineas[inicio:]))))


def fecha(valor):
    """'Sep 2026' o 'sept. de 2026' -> (2026, 9). Devuelve (None, None) si no hay fecha."""
    v = norm(valor)
    anio = re.search(r"(19|20)\d\d", v)
    if not anio:
        return None, None
    mes = next((n for k, n in MESES.items() if re.search(r"\b" + k, v)), 1)
    return int(anio.group()), mes


def area_de(nombre):
    t = nombre.lower()
    for area, patron in AREAS:
        if re.search(patron, t):
            return area
    return "rf"


def cargar(nombre):
    return json.loads((DATA / f"{nombre}.json").read_text(encoding="utf-8"))


def guardar(nombre, datos):
    (DATA / f"{nombre}.json").write_text(json.dumps(datos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    fuente = Path(sys.argv[1]).expanduser()
    aplicar = "--aplicar" in sys.argv
    if not fuente.exists():
        sys.exit(f"No encuentro {fuente}")

    formacion, trayectoria, recs = cargar("formacion"), cargar("trayectoria"), cargar("recomendaciones")
    cambios = []

    # 1) Certificaciones y cursos -> Formación
    ya = {norm(c["curso"]) for c in formacion["cursos"]}
    for fila in leer_csv(fuente, "Certifications.csv"):
        nombre = (fila.get("Name") or "").strip()
        if not nombre or norm(nombre) in ya:
            continue
        anio, _ = fecha(fila.get("Started On") or fila.get("Finished On"))
        if not anio:
            continue
        nuevo = {"anio": anio, "area": area_de(nombre), "curso": nombre,
                 "institucion": (fila.get("Authority") or "").strip(), "fuente": "linkedin"}
        formacion["cursos"].append(nuevo)
        ya.add(norm(nombre))
        cambios.append(f"Formación: {anio} · {nombre} ({nuevo['institucion']}) -> área '{nuevo['area']}'")

    # 2) Cargos -> Trayectoria (entran sin marca de liderazgo; revísalos)
    tiene = {(norm(c["empresa"]), norm(c["cargo"])) for c in trayectoria["cargos"]}
    for fila in leer_csv(fuente, "Positions.csv"):
        empresa, cargo = (fila.get("Company Name") or "").strip(), (fila.get("Title") or "").strip()
        if not empresa or not cargo or (norm(empresa), norm(cargo)) in tiene:
            continue
        a1, m1 = fecha(fila.get("Started On"))
        a2, m2 = fecha(fila.get("Finished On"))
        if not a1:
            continue
        logros = [l.strip(" •-·\t") for l in (fila.get("Description") or "").splitlines() if l.strip(" •-·\t")]
        trayectoria["cargos"].append({
            "empresa": empresa, "detalle": "", "cargo": cargo, "lugar": (fila.get("Location") or "").strip(),
            "desde": f"{a1}-{m1:02d}", "hasta": f"{a2}-{m2:02d}" if a2 else None, "actual": not a2,
            "lidera": False, "logros": logros[:4]})
        tiene.add((norm(empresa), norm(cargo)))
        cambios.append(f"Trayectoria: {cargo} en {empresa} desde {a1}-{m1:02d} (revisa 'lidera' y el color de la empresa)")

    # 3) Recomendaciones recibidas -> ocultas hasta que decidas mostrarlas
    autores = {norm(r["autor"]) for r in recs["recomendaciones"]}
    visibles = 0
    for fila in leer_csv(fuente, "Recommendations_Received.csv"):
        if (fila.get("Status") or "VISIBLE").upper() != "VISIBLE":
            continue
        visibles += 1
        autor = f"{(fila.get('First Name') or '').strip()} {(fila.get('Last Name') or '').strip()}".strip()
        if not autor or norm(autor) in autores:
            continue
        recs["recomendaciones"].append({"autor": autor, "empresa": (fila.get("Company") or "").strip(),
                                        "texto": (fila.get("Text") or "").strip(), "traducido": False, "mostrar": False})
        autores.add(norm(autor))
        cambios.append(f"Recomendación de {autor} (oculta; pon \"mostrar\": true para publicarla)")
    if visibles and visibles != recs.get("total"):
        cambios.append(f"Total de recomendaciones: {recs.get('total')} -> {visibles}")
        recs["total"] = visibles

    if not cambios:
        print("No hay novedades: el sitio ya tiene todo lo de tu copia de LinkedIn.")
        return
    print(("Cambios aplicados:" if aplicar else "Cambios que se aplicarían (usa --aplicar para escribirlos):"))
    for c in cambios:
        print("  - " + c)
    if aplicar:
        formacion["cursos"].sort(key=lambda c: c["anio"])
        trayectoria["cargos"].sort(key=lambda c: c["desde"])
        guardar("formacion", formacion)
        guardar("trayectoria", trayectoria)
        guardar("recomendaciones", recs)
        import subprocess, sys
        subprocess.run([sys.executable, str(Path(__file__).with_name("generar_html.py"))], check=True)


if __name__ == "__main__":
    main()
