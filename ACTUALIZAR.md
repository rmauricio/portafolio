# Cómo actualizar el portafolio

El contenido que cambia con el tiempo vive en la carpeta `data/`. El diseño (HTML, CSS y JS) no se toca para agregar cosas nuevas.

| Archivo | Qué contiene | Dónde se ve |
|---|---|---|
| `data/trayectoria.json` | Cargos, fechas, logros y si lideraste equipo | Trayectoria |
| `data/formacion.json` | Cursos y certificaciones por año y área | Gráfico de Formación |
| `data/articulos.json` | Artículos de LinkedIn con imagen y resumen | Blog y portada |
| `data/recomendaciones.json` | Recomendaciones que se muestran | Portada |

## Opción 1: editar a mano (2 minutos)

Abre el archivo en GitHub, pulsa el lápiz, copia un bloque existente, cambia los datos y guarda (Commit). GitHub Pages publica el cambio en uno o dos minutos.

Ejemplo de curso nuevo en `data/formacion.json`:

```json
{ "anio": 2027, "area": "ia", "curso": "Nombre del curso", "institucion": "Quién lo dicta", "fuente": "linkedin" }
```

Áreas disponibles: `rf`, `redes`, `datos`, `ia`, `gestion`. Para crear un área nueva, agrégala en `areas` y dale un color en `colores`.

## Opción 2: importar desde LinkedIn

LinkedIn no permite que un sitio lea tu perfil automáticamente, pero sí te deja descargar tus datos:

1. En LinkedIn: **Yo > Configuración y privacidad > Privacidad de datos > Obtener una copia de tus datos**. Marca al menos *Certificaciones*, *Cargos* y *Recomendaciones*. LinkedIn te envía un enlace por correo.
2. Guarda el `.zip` en tu computadora (**nunca dentro del repositorio**: incluye mensajes, contactos y tu correo).
3. Ejecuta, desde la carpeta del portafolio:

```bash
python3 scripts/importar_linkedin.py ~/Descargas/Basic_LinkedInDataExport_XXXX.zip            # muestra qué agregaría
python3 scripts/importar_linkedin.py ~/Descargas/Basic_LinkedInDataExport_XXXX.zip --aplicar  # lo escribe en data/
```

El script solo **agrega** lo que falta; no cambia ni borra lo que ya está. Los cargos nuevos entran sin la marca de liderazgo y las recomendaciones nuevas entran ocultas (`"mostrar": false`): revísalos antes de subir el cambio.

4. Revisa el resultado con `python3 -m http.server` y abre http://localhost:8000, luego sube los archivos de `data/` a GitHub.

También puedes pedírselo a Claude: pásale la lista o una captura y actualizará los archivos de `data/` por ti.

## Después de cualquier cambio en data/

Corre `python3 scripts/generar_html.py`. Escribe la trayectoria, los cursos, los artículos y las recomendaciones como texto dentro de `index.html`, `blog.html` y `cv.html`, para que los lean Google, Bing y los buscadores con IA aunque no ejecuten JavaScript. El importador de LinkedIn lo corre solo.

## CV en PDF

- `cv.html` (español) toma la experiencia de `data/trayectoria.json`. El resto del texto se edita en el archivo.
- `en/index.html` es la versión en inglés y se edita a mano: cuando agregues un cargo en español, agrégalo también ahí.
- Para regenerar los PDF de `downloads/`, abre `cv.html` o `en/index.html` en Chrome, Imprimir, Guardar como PDF, tamaño A4, y reemplaza el archivo con el mismo nombre.
- El CV público nunca lleva teléfono, dirección, fecha de nacimiento ni referencias.

## Dominio propio (opcional, recomendado)

1. Compra un dominio con tu nombre (por ejemplo en Namecheap, Cloudflare o Porkbun).
2. En el proveedor del dominio crea un registro `CNAME` de `www` hacia `rmauricio.github.io`, y los registros `A` del dominio raíz hacia 185.199.108.153, 185.199.109.153, 185.199.110.153 y 185.199.111.153.
3. En GitHub, Settings del repositorio, Pages, Custom domain: escribe el dominio y activa Enforce HTTPS.
4. Busca y reemplaza `https://rmauricio.github.io/portafolio/` por la nueva dirección en todos los `.html`, `sitemap.xml` y `robots.txt`.

## Para que te encuentren

- Pon la dirección del sitio en LinkedIn (Información de contacto, Sitio web, y en Destacados).
- Registra el sitio en Google Search Console y en Bing Webmaster Tools, y envía `sitemap.xml`.
- Publica un artículo técnico en LinkedIn cada uno o dos meses y agrégalo a `data/articulos.json`.
