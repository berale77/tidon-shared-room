(function (global) {
  'use strict';
  var sequence = 0;
  function instanceId(kind, id) {
    var safe = String(id == null ? kind : id).replace(/[^a-zA-Z0-9_-]/g, '-');
    sequence += 1;
    return 'treasure-' + kind + '-' + safe + '-' + sequence;
  }
  function chest(id, variant) {
    var style = variant === 'gold' ? 'gold' : 'sapphire';
    return '<div class="luxury-chest-art luxury-chest-art--' + style + '" aria-hidden="true">' +
      '<span class="case-aura"></span>' +
      '<img class="case-render case-closed" src="treasure-dome-closed.png" width="1774" height="887" alt="" decoding="async" draggable="false">' +
      '<img class="case-render case-open" src="treasure-dome-open.png" width="1774" height="887" alt="" decoding="async" draggable="false">' +
      chestSparkles(id) +
      '</div>';
  }
  function chestSparkles(id) {
    var u = instanceId('glints', id);
    var phase = String(id).indexOf('menorah') >= 0 ? 2.7 : String(id).indexOf('extra') >= 0 ? 5.4 : 0;
    var points = [[427, 92, 0.7, 9.1], [1320, 39, 3.2, 10.3], [1468, 356, 5.4, 8.7], [833, 285, 6.8, 11.2], [257, 748, 2.1, 10.7], [1430, 792, 7.6, 9.8]];
    return '<svg class="chest-sparkles" viewBox="0 0 1774 887" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false" style="--chest-phase:-' + (phase + 2.4) + 's">' +
      '<defs><linearGradient id="' + u + '-shine"><stop stop-color="#ffdd94" stop-opacity="0"/><stop offset=".42" stop-color="#ffe9b6" stop-opacity=".2"/><stop offset=".5" stop-color="#fff9e3"/><stop offset=".58" stop-color="#ffe9b6" stop-opacity=".2"/><stop offset="1" stop-color="#ffdd94" stop-opacity="0"/></linearGradient>' +
      '<clipPath id="' + u + '-lid"><path d="M113 308Q133 95 310 70H1490Q1612 84 1660 269L1498 312Z"/><path d="M120 734H1510V750H120Z"/></clipPath></defs>' +
      '<g class="case-sheen-wrap" clip-path="url(#' + u + '-lid)"><rect class="case-sheen" x="-250" y="0" width="230" height="820" fill="url(#' + u + '-shine)"/></g>' +
      points.map(function (p) { return '<g transform="translate(' + p[0] + ' ' + p[1] + ')"><g class="case-glint" style="--glint-delay:-' + (p[2] + phase).toFixed(1) + 's;--glint-cycle:' + p[3] + 's"><path d="M0-23 3-4 23 0 3 4 0 23-3 4-23 0-3-4Z" fill="#fff2ca"/><circle r="3" fill="#fffdf2"/></g></g>'; }).join('') +
      '</svg>';
  }
  function prizeIcon(id) {
    var path = id === 'flight'
      ? '<path d="m28 4-5 15-6-4-5 3-2-2 3-5-4-6 15-5Z" transform="translate(-1 4)"/><path d="m13 19-5 5M8 16l-4 4M16 24l-4 4"/>'
      : id === 'menorah'
      ? '<path d="M16 4v24M4 10v7l12 9 12-9v-7M7 10v6l9 8 9-8v-6M10 10v5l6 7 6-7v-5M13 10v4l3 6 3-6v-4M11 28h10"/><path d="M4 6v1M7 6v1M10 6v1M13 6v1M16 1v1M19 6v1M22 6v1M25 6v1M28 6v1"/>'
      : '<path d="m16 3 4 9 9 4-9 4-4 9-4-9-9-4 9-4Z"/>';
    return '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
  }
  function key(id) {
    var u = instanceId('key', id == null ? 'key' : id);
    return '<svg class="treasure-key-art" viewBox="0 0 180 72" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      '<defs>' +
        '<linearGradient id="' + u + '-metal" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff4c8"/><stop offset=".21" stop-color="#eed38b"/><stop offset=".43" stop-color="#be8631"/><stop offset=".58" stop-color="#ffeab0"/><stop offset=".78" stop-color="#d2a34e"/><stop offset="1" stop-color="#8b581e"/></linearGradient>' +
        '<linearGradient id="' + u + '-edge" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ad782b"/><stop offset=".6" stop-color="#724618"/><stop offset="1" stop-color="#ca9946"/></linearGradient>' +
        '<linearGradient id="' + u + '-gem" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#6d9fc0"/><stop offset=".45" stop-color="#274969"/><stop offset="1" stop-color="#12243f"/></linearGradient>' +
        '<radialGradient id="' + u + '-shadow"><stop stop-color="#000616" stop-opacity=".55"/><stop offset="1" stop-color="#000616" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<ellipse cx="92" cy="58" rx="83" ry="11" fill="url(#' + u + '-shadow)"/>' +
      '<g transform="translate(0 2.5)" fill="url(#' + u + '-edge)" stroke="#644117" stroke-width=".8">' +
        '<path fill-rule="evenodd" d="M35 9C20 9 9 20 9 35S20 61 35 61 61 50 61 35 50 9 35 9ZM35 19C44 19 51 26 51 35S44 51 35 51 19 44 19 35 26 19 35 19Z"/>' +
        '<path d="M58 30H154V25H169V47H161V41H152V52H142V41H64L58 43Z"/>' +
      '</g>' +
      '<path d="M56 29H154V24H169V45H161V39H152V50H142V39H63L57 41Z" fill="url(#' + u + '-metal)" stroke="#a47731" stroke-width="1" stroke-linejoin="round"/>' +
      '<path d="M66 31H152 M156 26H167 M145 41V47" fill="none" stroke="#fff5cb" stroke-width="1.7" stroke-linecap="round" opacity=".85"/>' +
      '<path d="M66 36H151 M163 39V43" fill="none" stroke="#80501c" stroke-width="1" opacity=".6"/>' +
      '<path fill-rule="evenodd" d="M35 7C20 7 9 18 9 33S20 59 35 59 61 48 61 33 50 7 35 7ZM35 17C44 17 51 24 51 33S44 49 35 49 19 42 19 33 26 17 35 17Z" fill="url(#' + u + '-metal)" stroke="#af7f35" stroke-width="1"/>' +
      '<path d="M15 31C16 20 24 12 35 12 44 12 51 17 55 24" fill="none" stroke="#fff5cb" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>' +
      '<path d="M16 43C22 55 39 58 50 47" fill="none" stroke="#84501e" stroke-width="1.2" opacity=".7"/>' +
      '<circle cx="35" cy="33" r="17.8" fill="none" stroke="#e9c777" stroke-width="1.8"/>' +
      '<path d="M27 9 35 3 43 9 40 17H30Z M27 57 35 64 43 57 40 49H30Z M10 25 3 33 10 41 18 38V28Z" fill="url(#' + u + '-metal)" stroke="#b5873d" stroke-width=".8"/>' +
      '<path d="m35 7 4 4-4 4-4-4Z m0 46 4 4-4 4-4-4Z m-27-24 4 4-4 4-3-4Z" fill="url(#' + u + '-gem)" stroke="#fff0ba" stroke-width=".6"/>' +
      '<path d="M54 26H65V42H54Z" fill="url(#' + u + '-metal)" stroke="#976424" stroke-width=".8"/>' +
      '<path d="M57 27V40 M62 27V40" stroke="#ffedb4" stroke-width="1.2" opacity=".8"/>' +
      '<path d="M75 27H80V41H75Z M130 27H135V41H130Z" fill="url(#' + u + '-metal)" stroke="#9b6b29" stroke-width=".7"/>' +
      '<path d="M77 28V39 M132 28V39" stroke="#fff1be" stroke-width="1" opacity=".8"/>' +
      '<path d="m103 28 2 4 5 1-5 1-2 4-1-4-5-1 5-1Z" fill="#fff6d0" opacity=".78"/>' +
    '</svg>';
  }

  global.TreasureArt = Object.freeze({ chest: chest, key: key, prizeIcon: prizeIcon });
})(window);
