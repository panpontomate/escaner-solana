// node tools/paginas/pie-ficha.mjs → tools/api/pie-web.js: el pie común de la web (el de Cómo funciona, que hace
// tools/paginas/pie.py) para las fichas de token.solflag.com (4/12/2026). Las fichas viven en otro dominio, así que los
// enlaces relativos pasan a https://solflag.com/. Volver a lanzarlo cada vez que cambie el pie y desplegar el Worker.
import fs from "node:fs";
const pie = (f) => {
  const s = fs.readFileSync(f, "utf8"), m = s.match(/<footer[^>]*class="[^"]*pie3[^"]*"[^>]*>[\s\S]*?<\/footer>/);
  if (!m) throw new Error("sin pie nuevo en " + f);
  return m[0].replace(/ href="\//g, ' href="https://solflag.com/').replace(/<footer[^>]*>/, '<footer class="pie3">');
};
const out = "// GENERADO por tools/paginas/pie-ficha.mjs desde el pie de Cómo funciona: no editar a mano.\n" +
  "export const PIE_WEB = " + JSON.stringify({ es: pie("como-funciona/index.html"), en: pie("en/how-it-works/index.html") }, null, 1) + ";\n" +
  'export const PIE_HEAD = \'<link rel="stylesheet" href="https://solflag.com/pie.css?v=1">\';\n' +
  'export const PIE_JS = \'<script src="https://solflag.com/pie.js?v=1" defer></script>\';\n';
fs.writeFileSync("tools/api/pie-web.js", out);
console.log("ok tools/api/pie-web.js");
