/* NUBARA Group: phone menu toggle. */
(function () {
  var head = document.querySelector('.site-head'), btn = document.querySelector('.menu-btn');
  if (!head || !btn) return;
  btn.addEventListener('click', function () {
    var open = head.classList.toggle('open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  head.querySelectorAll('.nav a').forEach(function (a) { a.addEventListener('click', function () { head.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }); });
})();
