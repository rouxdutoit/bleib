// Inlined before the hero (Hero.astro). A call right after each scene ([data-steps]) reserves its finished height
// while the browser draws the page or restores scroll. A data-reserve-frame wrapper holds that space outside
// the animated card, so the card can expand without moving the next scene. Siblings hold the tallest one's height.
(function () {
  // Batched so the browser lays the page out once per call, however many scenes it measures: every scene takes its
  // finished state, all are read together, then all go back and take their reserved height.
  function reserve(root) {
    var scenes = Array.prototype.slice.call(root.querySelectorAll('[data-steps]'));
    if (!scenes.length) return;
    var saved = scenes.map(function (sv) {
      var typer = sv.querySelector('[data-type]');
      var frame = sv.closest('[data-reserve-frame]') || sv;
      var state = { frame: frame, hidden: sv.hidden, className: sv.className, typer: typer, typed: typer ? typer.textContent : '' };
      frame.style.minHeight = '';
      sv.hidden = false;
      sv.classList.add('measuring');
      for (var k = 1; k <= Number(sv.dataset.steps || 0); k++) sv.classList.add('s' + k);
      if (typer) typer.textContent = typer.dataset.type || '';
      return state;
    });
    var tallest = new Map();
    saved.forEach(function (state) {
      var height = parseFloat(getComputedStyle(state.frame).height) || 0;
      var parent = state.frame.parentElement;
      tallest.set(parent, Math.max(tallest.get(parent) || 0, height));
    });
    scenes.forEach(function (sv, i) {
      var state = saved[i];
      sv.className = state.className + ' measuring';
      if (state.typer) state.typer.textContent = state.typed;
      sv.hidden = state.hidden;
      state.frame.style.minHeight = Math.ceil(tallest.get(state.frame.parentElement)) + 'px';
    });
    // Settle styles in the current state before transitions return, so nothing animates back (no layout needed).
    scenes.forEach(function (sv) { void getComputedStyle(sv).opacity; });
    scenes.forEach(function (sv) { sv.classList.remove('measuring'); });
  }
  window.bleibReserve = reserve;
  document.fonts.ready.then(function () { reserve(document); });
  var width = window.innerWidth;
  window.addEventListener('resize', function () {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    reserve(document);
  }, { passive: true });
})();
