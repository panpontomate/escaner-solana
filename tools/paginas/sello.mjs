// node tools/paginas/sello.mjs → sello/index.html y en/badge/index.html (cabecera, pie y fondo de Cómo funciona).
// Sello de SolFlag para webs de proyectos (4/12/2026; maqueta aprobada 3/12 en maquetas/sello/pagina-sello.html).
// La comprobación usa api.solflag.com/api/sello/<mint> y el sello lo sirve el Worker (tools/api/sello.js).
import fs from "node:fs";

const API = "https://api.solflag.com/api/sello/", FICHA = "https://token.solflag.com/";

const T = {
  es: {
    src: "como-funciona/index.html", out: "sello/index.html", url: "https://solflag.com/sello/", alt: "https://solflag.com/en/badge/",
    altLang: "en", altHref: "/en/badge/", oldAlt: "/en/how-it-works/", fichaPath: "",
    title: "Sello de SolFlag para tu web", desc: "Si tu token sale bien en SolFlag, pon el sello en tu web: se actualiza solo cada hora y lleva a su ficha. Gratis y no se compra.",
    kick: "Sello de SolFlag", h1: "Enseña en tu web<br>lo que vemos en la cadena.",
    intro: "Si tu token sale bien en SolFlag, puedes poner este sello en tu web. Se actualiza solo y lleva a su ficha, donde cualquiera ve quién lo lanzó, quién lo tiene y por qué tiene ese nivel. Es gratis y no se compra: sale de los datos.",
    k1: "1 · Comprueba tu token", h1b: "¿Puede llevar el sello?", n1: "Pega la dirección del token. Lo pueden llevar los que hoy salen «Sin alertas importantes» o «Pocas alertas».",
    ph: "Dirección del token (mint)", comprobar: "Comprobar", mirando: "Mirando la cadena…",
    k2: "2 · Copia el código", h2: "Pégalo donde quieras que se vea", n2: "Es una imagen dentro de un enlace normal: funciona en cualquier web, sin JavaScript ni cookies, y no ralentiza la página.",
    antes: "Primero comprueba tu token en el paso 1: el código sale aquí cuando puede llevarlo.",
    tabs: [["osc", "Web oscura"], ["cla", "Web clara"], ["md", "Markdown (GitHub, docs)"], ["en", "En inglés"]], fmt: "Formato",
    copiar: "Copiar", copiado: "Copiado ✓",
    donde: [["Pie de la web", "junto a auditorías y redes"], ["Página de seguridad", "o de «Token»"], ["README de GitHub", "con la versión Markdown"], ["Docs", "GitBook, Notion, Mintlify"]],
    k3: "3 · Va en directo", h3: "Si algo cambia, el sello lo enseña", n3: "Lo calcula el mismo motor que el Escáner y el bot, cada hora. No desaparece si el token empeora: enseña el nivel nuevo y el motivo, para que quien lo vea lo sepa.",
    est: [["dia", "revisado hace 20 min", "Sin alertas importantes", "✓ Proyecto verificado · ver ficha ›", "El nivel más alto. «Proyecto verificado» solo si cumple las reglas públicas."],
      ["bajo", "revisado hace 20 min", "Pocas alertas", "Quién lo lanzó y quién lo tiene ›", "También puede llevarlo. Es el máximo de una memecoin."],
      ["medio", "revisado hace 1 h", "Revisar", "La mayor tiene el 38,2 % ›", "Si empeora, se ve el motivo en una línea."],
      ["alto", "revisado hace 10 min", "Alerta grave", "Se pueden crear más tokens ›", "Lo mismo con «Muchas alertas». Quitarlo de tu web es cosa tuya."]],
    k4: "4 · Las reglas", h4: "Iguales para todos",
    reglas: ["<b>Quién puede ponerlo:</b> cualquier token que hoy salga «Sin alertas importantes» o «Pocas alertas». Sin registrarse ni pedir permiso.",
      "<b>Nunca se compra.</b> Ni con donaciones ni con ningún plan de pago. Tampoco se negocia el nivel.",
      "<b>Mismo motor para todos:</b> llevar el sello no da trato especial.",
      "<b>Si cae a «Revisar» o peor,</b> esta página deja de dar el código para ese token hasta que mejore; quien ya lo tiene puesto ve la alerta.",
      "<b>No es una recomendación de compra.</b> Dice lo que vemos en la cadena, no si va a subir."],
    k5: "5 · Preguntas", h5: "Lo que nos suelen preguntar",
    faq: [["¿Cuesta algo?", "No. Y no hay versión de pago del sello."],
      ["¿Cada cuánto se actualiza?", "Cada hora, con el mismo cálculo que el Escáner."],
      ["Creo que el nivel de mi token está mal, ¿qué hago?", "Escríbenos desde la ficha («Pide que lo corrijamos») con la prueba. Si tienes razón, lo cambiamos para todos, no solo para tu token."],
      ["¿Puedo cambiar el tamaño o los colores?", "Puedes elegir la versión oscura o la clara. El texto y el nivel no se pueden cambiar: es lo que le da valor."]],
    js: { mal: "Eso no parece una dirección de Solana.", nada: "No encontramos ese token.", err: "No hemos podido mirarlo ahora. Prueba otra vez en unos minutos.",
      si: "✓ Puede llevar el sello.", hoy: "Hoy sale «{n}»", verif: " y es proyecto verificado", verFicha: "Ver su ficha ›",
      no: "Ahora no puede llevar el sello.", noTxt: " Hoy sale «{n}»{m}. Cuando vuelva a «Pocas alertas» o mejor, aquí aparecerá el código.", porque: "Ver por qué en su ficha ›",
      alt: "Sello de SolFlag" } },
  en: {
    src: "en/how-it-works/index.html", out: "en/badge/index.html", url: "https://solflag.com/en/badge/", alt: "https://solflag.com/sello/",
    altLang: "es", altHref: "/sello/", oldAlt: "/como-funciona/", fichaPath: "en/",
    title: "SolFlag badge for your website", desc: "If your token looks good on SolFlag, put the badge on your website: it updates itself every hour and links to its profile. Free, and it cannot be bought.",
    kick: "SolFlag badge", h1: "Show on your website<br>what we see on-chain.",
    intro: "If your token looks good on SolFlag, you can put this badge on your website. It updates itself and links to its profile, where anyone can see who launched it, who holds it and why it has that level. It is free and cannot be bought: it comes from the data.",
    k1: "1 · Check your token", h1b: "Can it carry the badge?", n1: "Paste the token address. Tokens that show «No major warnings» or «Few warnings» today can carry it.",
    ph: "Token address (mint)", comprobar: "Check", mirando: "Reading the chain…",
    k2: "2 · Copy the code", h2: "Paste it wherever you want it to show", n2: "It is an image inside a normal link: it works on any website, with no JavaScript or cookies, and does not slow the page down.",
    antes: "First check your token in step 1: the code appears here when it can carry it.",
    tabs: [["osc", "Dark website"], ["cla", "Light website"], ["md", "Markdown (GitHub, docs)"], ["es", "In Spanish"]], fmt: "Format",
    copiar: "Copy", copiado: "Copied ✓",
    donde: [["Website footer", "next to audits and socials"], ["Security page", "or «Token» page"], ["GitHub README", "with the Markdown version"], ["Docs", "GitBook, Notion, Mintlify"]],
    k3: "3 · It is live", h3: "If something changes, the badge shows it", n3: "It is worked out by the same engine as the Scanner and the bot, every hour. It does not disappear if the token gets worse: it shows the new level and the reason, so whoever sees it knows.",
    est: [["dia", "checked 20 min ago", "No major warnings", "✓ Verified project · view profile ›", "The highest level. «Verified project» only if it meets the public rules."],
      ["bajo", "checked 20 min ago", "Few warnings", "Who launched it and who holds it ›", "It can carry it too. It is the highest a memecoin can get."],
      ["medio", "checked 1 h ago", "Check", "The largest holds 38.2% ›", "If it gets worse, the reason shows in one line."],
      ["alto", "checked 10 min ago", "Serious warning", "More tokens can be minted ›", "Same with «Many warnings». Removing it from your website is up to you."]],
    k4: "4 · The rules", h4: "The same for everyone",
    reglas: ["<b>Who can use it:</b> any token that shows «No major warnings» or «Few warnings» today. No sign-up, no asking for permission.",
      "<b>It is never sold.</b> Not for donations, not with any paid plan. The level is not negotiable either.",
      "<b>Same engine for everyone:</b> carrying the badge gets no special treatment.",
      "<b>If it drops to «Check» or worse,</b> this page stops giving the code for that token until it improves; anyone who already has it sees the alert.",
      "<b>It is not a buy recommendation.</b> It says what we see on-chain, not whether it will go up."],
    k5: "5 · Questions", h5: "What people usually ask",
    faq: [["Does it cost anything?", "No. And there is no paid version of the badge."],
      ["How often does it update?", "Every hour, with the same calculation as the Scanner."],
      ["I think my token's level is wrong, what do I do?", "Write to us from the profile («Ask us to fix it») with the proof. If you are right, we change it for everyone, not just for your token."],
      ["Can I change the size or the colours?", "You can choose the dark or the light version. The text and the level cannot be changed: that is what gives it value."]],
    js: { mal: "That does not look like a Solana address.", nada: "We could not find that token.", err: "We could not check it right now. Try again in a few minutes.",
      si: "✓ It can carry the badge.", hoy: "Today it shows «{n}»", verif: " and it is a verified project", verFicha: "See its profile ›",
      no: "It cannot carry the badge right now.", noTxt: " Today it shows «{n}»{m}. When it gets back to «Few warnings» or better, the code will appear here.", porque: "See why in its profile ›",
      alt: "SolFlag badge" } },
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const ejemplo = ([c, a, n, r]) => `<span class="sello osc ${c}"><img src="/sello/icono.svg" alt=""><span class="sl-t"><span class="sl-a"><b>SolFlag</b> · ${a}</span><span class="sl-n"><i></i>${n}</span><span class="sl-r">${r}</span></span></span>`;

for (const lang of ["es", "en"]) {
  const t = T[lang];
  const src = fs.readFileSync(t.src, "utf8");
  let cab = src.slice(0, src.indexOf("</header>") + 9);
  const oldUrl = (cab.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  cab = cab.replace(/<title>[^<]*<\/title>/, `<title>${t.title} · SolFlag</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, "$1" + esc(t.desc))
    .replace(/(<meta property="og:title" content=")[^"]*/, "$1" + t.title + " · SolFlag")
    .replace(/(<meta property="og:description" content=")[^"]*/, "$1" + esc(t.desc))
    .split(oldUrl).join(t.url)
    .replace(new RegExp(`(<link rel="alternate" hreflang="${t.altLang}" href=")[^"]+`), "$1" + t.alt)
    .replace(`class="plang" href="${t.oldAlt}"`, `class="plang" href="${t.altHref}"`)
    .replace("</head>", `<link href="/apoya/apoya.css?v=1" rel="stylesheet">\n<link href="/sello/sello.css?v=1" rel="stylesheet">\n</head>`);
  const pie = src.slice(src.indexOf("<footer"));
  const J = Object.assign({}, t.js, { api: API, ficha: FICHA + t.fichaPath, fichaEs: FICHA, fichaEn: FICHA + "en/", copiar: t.copiar, copiado: t.copiado, lang });
  const cuerpo = `<article>
<div class="ap-hero">
  <p class="kick">${t.kick}</p>
  <h1>${t.h1}</h1>
  <p>${t.intro}</p>
</div>

<section class="ap-sec">
  <p class="kick">${t.k1}</p>
  <h2>${t.h1b}</h2>
  <p class="n">${t.n1}</p>
  <form class="se-busca" id="se-form">
    <input id="se-mint" placeholder="${t.ph}" aria-label="${t.ph}" spellcheck="false" autocomplete="off" translate="no">
    <button type="submit">${t.comprobar}</button>
  </form>
  <div class="se-res" id="se-res" hidden></div>
</section>

<section class="ap-sec se-off" id="se-paso2">
  <p class="kick">${t.k2}</p>
  <h2>${t.h2}</h2>
  <p class="n">${t.n2}</p>
  <p class="se-antes" id="se-antes">${t.antes}</p>
  <div class="se-tabs" role="group" aria-label="${t.fmt}">
${t.tabs.map(([f, s], i) => `    <button type="button" aria-pressed="${i === 0}" data-f="${f}">${s}</button>`).join("\n")}
  </div>
  <div class="se-code"><button type="button" id="se-copiar">${t.copiar}</button><pre id="se-code" translate="no"></pre></div>
  <div class="se-donde">
${t.donde.map(([a, b]) => `    <div><b>${a}</b><span>${b}</span></div>`).join("\n")}
  </div>
</section>

<section class="ap-sec">
  <p class="kick">${t.k3}</p>
  <h2>${t.h3}</h2>
  <p class="n">${t.n3}</p>
  <div class="se-est">
${t.est.map((e) => `    <div>${ejemplo(e)}<p>${e[4]}</p></div>`).join("\n")}
  </div>
</section>

<section class="ap-sec">
  <p class="kick">${t.k4}</p>
  <h2>${t.h4}</h2>
  <ul class="se-reg">
${t.reglas.map((r) => `    <li>${r}</li>`).join("\n")}
  </ul>
</section>

<section class="ap-sec se-faq">
  <p class="kick">${t.k5}</p>
  <h2>${t.h5}</h2>
${t.faq.map(([q, a]) => `  <details><summary>${q}</summary><p>${a}</p></details>`).join("\n")}
</section>
</article>
<script>
(function(){
var L=${JSON.stringify(J)};
var $=function(i){return document.getElementById(i)},MINT="",FMT="osc";
var ADDR=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function e(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function corta(m){return m.slice(0,4)+"…"+m.slice(-4)}
function img(m,q){return "https://token.solflag.com/sello/"+m+".svg"+(q?"?"+q:"")}
function codigo(){
  var m=MINT,es=L.lang==="es",otra=FMT==="en"||FMT==="es",lg=otra?FMT:L.lang,href=(lg==="en"?L.fichaEn:L.fichaEs)+m,q=FMT==="cla"?"tema=claro":lg==="en"?"lang=en":"",alt=e(L.alt);
  if(FMT==="md")return "[!["+L.alt+"]("+img(m,L.lang==="en"?"lang=en":"")+")]("+L.ficha+m+")";
  return '<a href="'+href+'">\\n  <img src="'+img(m,FMT==="cla"&&L.lang==="en"?"tema=claro&lang=en":q)+'"\\n       alt="'+alt+'" width="250" height="64">\\n</a>';
}
function pinta(){$("se-code").textContent=MINT?codigo():""}
function paso2(on){$("se-paso2").classList.toggle("se-off",!on);$("se-antes").hidden=on;if(!on){MINT="";pinta()}}
document.querySelectorAll(".se-tabs button").forEach(function(b){b.onclick=function(){document.querySelectorAll(".se-tabs button").forEach(function(x){x.setAttribute("aria-pressed",x===b)});FMT=b.getAttribute("data-f");pinta()}});
$("se-copiar").onclick=function(){if(!MINT)return;var b=this;navigator.clipboard.writeText($("se-code").textContent).then(function(){b.textContent=L.copiado;setTimeout(function(){b.textContent=L.copiar},1600)})};
function mira(m){
  var r=$("se-res");r.hidden=false;
  if(!ADDR.test(m)){r.innerHTML="<p class='se-no'>"+L.mal+"</p>";paso2(false);return}
  r.innerHTML="<p class='n'>"+${JSON.stringify(t.mirando)}+"</p>";paso2(false);
  fetch(L.api+m+(L.lang==="en"?"?lang=en":"")).then(function(x){return x.ok?x.json():null}).then(function(j){
    if(!j){r.innerHTML="<p class='se-no'>"+L.err+"</p>";return}
    if(!j.found){r.innerHTML="<p class='se-no'>"+L.nada+"</p>";return}
    var tok="<div class='se-tok'><b>"+e(j.sym?"$"+String(j.sym).replace(/^[$]/,""):corta(m))+"</b><small translate='no'>"+corta(m)+"</small></div>";
    if(j.puede){
      MINT=m;r.innerHTML=tok+"<p><span class='se-ok'>"+L.si+"</span> "+L.hoy.replace("{n}",e(j.nivel))+(j.verificado?L.verif:"")+". <a href='"+L.ficha+m+"'>"+L.verFicha+"</a></p>"+
        "<div class='se-vistas'><img src='"+img(m,L.lang==="en"?"lang=en":"")+"' width='250' height='64' alt=''><span class='claro'><img src='"+img(m,"tema=claro"+(L.lang==="en"?"&lang=en":""))+"' width='250' height='64' alt=''></span></div>";
      paso2(true);pinta();
    }else{
      r.innerHTML=tok+"<div class='se-falta'><b>"+L.no+"</b>"+L.noTxt.replace("{n}",e(j.nivel)).replace("{m}",j.motivo?": "+e(j.motivo.charAt(0).toLowerCase()+j.motivo.slice(1)):"")+" <a href='"+L.ficha+m+"'>"+L.porque+"</a></div>";
    }
  }).catch(function(){r.innerHTML="<p class='se-no'>"+L.err+"</p>"});
}
$("se-form").onsubmit=function(ev){ev.preventDefault();var m=$("se-mint").value.trim();if(m){history.replaceState(null,"","?token="+m);mira(m)}};
var q=new URLSearchParams(location.search).get("token");if(q){$("se-mint").value=q;mira(q.trim())}
})();
</script>
`;
  fs.mkdirSync(t.out.slice(0, t.out.lastIndexOf("/")), { recursive: true });
  fs.writeFileSync(t.out, cab + "\n" + cuerpo + pie);
  console.log("ok", t.out);
}
