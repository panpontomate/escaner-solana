/* Pie (3/12/2026): en el móvil, los botones Herramientas · Aprende · Contacto abren un recuadro con sus enlaces y el
   fondo de la web (copia el dibujo del canvas #fondo si lo hay). Se cierra con ×, tocando fuera o con Escape. */
(function () {
  var f = document.querySelector("footer.pie3"); if (!f) return;
  var velo = document.createElement("div"); velo.className = "pf-velo"; velo.setAttribute("role", "dialog"); velo.setAttribute("aria-modal", "true");
  var cerrarTxt = (document.documentElement.lang || "").slice(0, 2) === "en" ? "Close" : "Cerrar";
  velo.innerHTML = '<div class="pf-caja"><div class="pf-cab"><h5></h5><button type="button" class="pf-x" aria-label="' + cerrarTxt + '">×</button></div><ul></ul></div>';
  document.body.appendChild(velo);
  var cerrar = function () { velo.classList.remove("on"); };
  velo.addEventListener("click", function (e) { if (e.target === velo || e.target.classList.contains("pf-x") || e.target.closest("a")) cerrar(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") cerrar(); });
  f.querySelectorAll(".pf-bts button").forEach(function (b) {
    b.addEventListener("click", function () {
      var col = f.querySelector("." + b.getAttribute("data-c")); if (!col) return;
      velo.querySelector("h5").textContent = col.querySelector("h4").textContent;
      velo.querySelector("ul").innerHTML = col.querySelector("ul").innerHTML;
      var cv = document.getElementById("fondo");
      if (cv && cv.width) { try { velo.querySelector(".pf-caja").style.backgroundImage = "url(" + cv.toDataURL("image/png") + ")"; } catch (e) {} }
      velo.classList.add("on"); velo.querySelector(".pf-x").focus();
    });
  });
})();
