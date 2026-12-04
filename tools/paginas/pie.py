# Pie nuevo (3/12/2026) en todas las páginas sueltas: python tools/paginas/pie.py
# Cambia el contenido de cada <footer> por el pie de columnas (estilos en /pie.css, recuadro del móvil en /pie.js) y
# añade esos dos archivos a la página. Las fuentes propias de una página (Acciones, Cotiza, Ecosistema) se conservan.
# La app (index.html) lleva el mismo pie escrito a mano (con id="instApp"); en/index.html sale de build-en.js.
import re, sys, pathlib

RAIZ = pathlib.Path(__file__).resolve().parents[2]
CG = '<a href="https://www.coingecko.com/" target="_blank" rel="noopener">Powered by CoinGecko</a>'
T = {
  "es": dict(
    aviso="Es una ayuda para detectar señales de alerta, no una garantía ni consejo financiero. Un token con riesgo bajo puede seguir siendo una estafa. La concentración se calcula con wallets individuales (se excluyen pools y programas), pero un exchange o un fondo puede contar como persona.",
    visitas='Contamos visitas y análisis de forma anónima, sin cookies ni datos personales. <a href="/privacidad/">Privacidad</a> · <a href="/terminos/">Términos de uso</a>',
    fuentes='Datos de mercado: DexScreener y GeckoTerminal (' + CG + ') · análisis de RugCheck · Solana vía Helius.',
    licencia=' Nuestros datos, con <a href="/acierto/#licencia">licencia CC BY-NC 4.0</a>.',
    marca='Escáner de riesgo de Solana. Creado por <a href="https://x.com/elgatotradebtc" target="_blank" rel="noopener">El Gato Trade</a>.',
    her=("Herramientas", [("/", "Escáner"), ("/ecosistema/", "Ecosistema"), ("/acciones/", "Acciones"), ("https://token.solflag.com/", "Fichas de tokens"), ("/sello/", "Sello para tu web"), ("/#instalar", "Instalar la app")]),
    apr=("Aprende", [("/como-funciona/", "Cómo funciona"), ("/guias/", "Guías"), ("/blog/", "Blog · Avances"), ("/acierto/", "Datos y acierto")]),
    con=("Contacto", [("mailto:solflag.team@gmail.com", "solflag.team@gmail.com"), ("https://x.com/solflagTeam", "X @solflagTeam"), ("https://t.me/SolFlagBot", "Bot de Telegram"),
                      ("https://github.com/panpontomate/solana-risk-engine", "Código abierto"), ("/apoya/", "♥ Apoya SolFlag")]),
    fuera=["SolFlag es una herramienta orientativa, no consejo financiero.", "Creado por El Gato Trade."]),
  "en": dict(
    aviso="It helps you spot warning signs. Not a guarantee and not financial advice — a low-risk token can still be a scam. Concentration is computed from individual wallets (pools and programs are excluded), but an exchange or a fund can count as a person.",
    visitas='We count visits and analyses anonymously, with no cookies and no personal data. <a href="/en/privacy/">Privacy</a> · <a href="/en/terms/">Terms of use</a>',
    fuentes='Market data: DexScreener and GeckoTerminal (' + CG + ') · RugCheck analysis · Solana via Helius.',
    licencia=' Our data, under the <a href="/en/accuracy/#license">CC BY-NC 4.0 license</a>.',
    marca='Solana risk scanner. Created by <a href="https://x.com/elgatotradebtc" target="_blank" rel="noopener">El Gato Trade</a>.',
    her=("Tools", [("/en/", "Scanner"), ("/en/ecosystem/", "Ecosystem"), ("/en/stocks/", "Stocks"), ("https://token.solflag.com/en/", "Token pages"), ("/en/badge/", "Badge for your website"), ("/en/#instalar", "Install the app")]),
    apr=("Learn", [("/en/how-it-works/", "How it works"), ("/en/guides/", "Guides"), ("/en/blog/", "Blog · Updates"), ("/en/accuracy/", "Data and accuracy")]),
    con=("Contact", [("mailto:solflag.team@gmail.com", "solflag.team@gmail.com"), ("https://x.com/solflagTeam", "X @solflagTeam"), ("https://t.me/SolFlagBot", "Telegram bot"),
                     ("https://github.com/panpontomate/solana-risk-engine", "Open source"), ("/en/support/", "♥ Support SolFlag")]),
    fuera=["SolFlag is a guidance tool, not financial advice.", "Created by El Gato Trade."]),
}

def enlace(h, txt):
    ext = h.startswith("http") and "solflag.com" not in h
    cls = ' class="pf-ap"' if txt.startswith("♥") else ""
    return '<li><a href="' + h + '"' + cls + (' target="_blank" rel="noopener"' if ext else "") + ">" + txt + "</a></li>"

def columna(cls, col):
    return '<div class="' + cls + '"><h4>' + col[0] + "</h4><ul>" + "".join(enlace(h, x) for h, x in col[1]) + "</ul></div>"

def pie(lang, fuentes=None, attrs=""):
    t = T[lang]
    f = fuentes or t["fuentes"]
    return ("<footer" + attrs + ">\n"
      '  <div class="pf-av"><div><p>' + t["aviso"] + "</p><p>" + t["visitas"] + "</p></div><div><p>" + f + t["licencia"] + "</p></div></div>\n"
      '  <div class="pf-g"><div class="pf-mar"><span class="wm" translate="no">Solflag</span><p>' + t["marca"] + "</p></div>\n"
      "    " + columna("pf-her", t["her"]) + "\n    " + columna("pf-apr", t["apr"]) + "\n    " + columna("pf-con", t["con"]) + "</div>\n"
      '  <div class="pf-bts"><button type="button" data-c="pf-her">' + t["her"][0] + '</button><button type="button" data-c="pf-apr">' + t["apr"][0] +
      '</button><button type="button" data-c="pf-con">' + t["con"][0] + "</button></div>\n</footer>")

def fuentesPropias(lang, inner):
    # el <p> del pie viejo sin la frase común: lo que quede son las fuentes propias de esa página
    m = re.search(r"<p[^>]*>(.*?)</p>", inner, re.S)
    if not m: return None
    txt = m.group(1).strip()
    for x in T[lang]["fuera"]: txt = txt.replace(x, "")
    txt = re.sub(r"Creado por <a[^>]*>El Gato Trade</a>\.|Created by <a[^>]*>El Gato Trade</a>\.", "", txt).strip()
    if not txt: return None
    if "CoinGecko" in txt and "Powered by" not in txt: txt = txt.replace("CoinGecko", "CoinGecko (" + CG + ")", 1)
    elif "Powered by CoinGecko" in txt and "coingecko.com" not in txt: txt = txt.replace("Powered by CoinGecko", CG, 1)
    return txt

def cambia(ruta):
    s = ruta.read_text(encoding="utf-8")
    lang = "en" if re.search(r'<html[^>]*lang="en', s) else "es"
    m = re.search(r"<footer([^>]*)>(.*?)</footer>", s, re.S)
    if not m or "pf-av" in m.group(2): return False
    attrs = m.group(1)
    clase = re.search(r'class="([^"]*)"', attrs)
    attrs = re.sub(r'class="[^"]*"', 'class="' + clase.group(1) + ' pie3"', attrs) if clase else attrs + ' class="pie3"'
    s = s[:m.start()] + pie(lang, fuentesPropias(lang, m.group(2)), attrs) + s[m.end():]
    if "/pie.css" not in s: s = s.replace("</head>", '<link rel="stylesheet" href="/pie.css?v=1">\n</head>', 1)
    if "/pie.js" not in s: s = s.replace("</body>", '<script src="/pie.js?v=1" defer></script>\n</body>', 1)
    ruta.write_text(s, encoding="utf-8", newline="")
    return True

if __name__ == "__main__":
    hechas = 0
    for p in sorted(RAIZ.rglob("index.html")):
        r = p.relative_to(RAIZ).as_posix()
        if r in ("index.html", "en/index.html") or r.startswith(("tools/", "node_modules/", "_site/", "_pub/")): continue
        if "<footer" not in p.read_text(encoding="utf-8"): continue
        if cambia(p): hechas += 1; print("pie nuevo:", r)
    print(hechas, "páginas")
