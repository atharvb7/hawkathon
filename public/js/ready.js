// Hold the hero entrance until the font has arrived (max 2.5s), so it never plays in a fallback font.
// A file instead of an inline script, so the Content-Security-Policy can forbid inline scripts.
(function () {
  var d = document.documentElement, go = function () { d.classList.add('ready'); };
  if (!document.fonts || !document.fonts.load) return go();
  Promise.race([document.fonts.load('900 1em Archivo'), new Promise(function (r) { setTimeout(r, 2500); })]).then(go, go);
})();
