(function (global) {
  'use strict';

  var sequence = 0;
  var palettes = {
    gold: {
      lid: ['#f0ca7d', '#b77c31', '#694018'],
      face: ['#b2823c', '#76501f', '#3e2818'],
      side: ['#815625', '#3b281a'],
      grain: '#efc77a',
      shade: '#38200f'
    },
    sapphire: {
      lid: ['#467d9a', '#203f60', '#10243f'],
      face: ['#2d5477', '#182f4b', '#0b182c'],
      side: ['#183650', '#0a1527'],
      grain: '#93b5c5',
      shade: '#081123'
    },
    plum: {
      lid: ['#9a627c', '#643b59', '#331e37'],
      face: ['#774561', '#472a43', '#251a30'],
      side: ['#4b2946', '#21172b'],
      grain: '#d3a6b1',
      shade: '#1e1225'
    }
  };

  function instanceId(kind, id) {
    var safe = String(id == null ? kind : id).replace(/[^a-zA-Z0-9_-]/g, '-');
    sequence += 1;
    return 'treasure-' + kind + '-' + safe + '-' + sequence;
  }

  function chest(id, variant) {
    var p = palettes[variant || 'gold'] || palettes.gold;
    var u = instanceId('chest', id);
    var rivets = [[96,160],[98,228],[389,170],[389,240],[132,165],[132,231],[351,174],[351,241],[424,165],[452,146],[450,203],[426,220]];
    var studs = rivets.map(function (point) {
      return '<g><circle cx="' + point[0] + '" cy="' + point[1] + '" r="3.5" fill="url(#' + u + '-gold)" stroke="#67471f" stroke-width=".6"/><circle cx="' + (point[0] - .8) + '" cy="' + (point[1] - 1) + '" r="1" fill="#fff1c1" opacity=".8"/></g>';
    }).join('');

    return '<svg class="treasure-art treasure-art--' + (palettes[variant] ? variant : 'gold') + '" viewBox="0 0 520 285" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      '<defs>' +
        '<linearGradient id="' + u + '-gold" x1="0" y1="0" x2=".2" y2="1"><stop offset="0" stop-color="#fff1b9"/><stop offset=".17" stop-color="#e7c777"/><stop offset=".41" stop-color="#c38c38"/><stop offset=".57" stop-color="#f5d894"/><stop offset=".8" stop-color="#ba8436"/><stop offset="1" stop-color="#7c501e"/></linearGradient>' +
        '<linearGradient id="' + u + '-gold-side" x1="0" y1="0" x2="1" y2=".8"><stop stop-color="#ecd08b"/><stop offset=".35" stop-color="#ad762b"/><stop offset=".7" stop-color="#d7ac59"/><stop offset="1" stop-color="#6c431a"/></linearGradient>' +
        '<linearGradient id="' + u + '-lid" x1="0" y1="0" x2=".2" y2="1"><stop stop-color="' + p.lid[0] + '"/><stop offset=".5" stop-color="' + p.lid[1] + '"/><stop offset="1" stop-color="' + p.lid[2] + '"/></linearGradient>' +
        '<linearGradient id="' + u + '-face" x1="0" y1="0" x2="0" y2="1"><stop stop-color="' + p.face[0] + '"/><stop offset=".45" stop-color="' + p.face[1] + '"/><stop offset="1" stop-color="' + p.face[2] + '"/></linearGradient>' +
        '<linearGradient id="' + u + '-side" x1="0" y1="0" x2="1" y2=".4"><stop stop-color="' + p.side[0] + '"/><stop offset="1" stop-color="' + p.side[1] + '"/></linearGradient>' +
        '<linearGradient id="' + u + '-beam" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#ffdf84" stop-opacity=".8"/><stop offset="1" stop-color="#fff1b6" stop-opacity="0"/></linearGradient>' +
        '<radialGradient id="' + u + '-glow"><stop stop-color="#fff6ca" stop-opacity=".95"/><stop offset=".35" stop-color="#f9ce70" stop-opacity=".55"/><stop offset="1" stop-color="#e2ac45" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="' + u + '-shadow"><stop stop-color="#000711" stop-opacity=".8"/><stop offset="1" stop-color="#000711" stop-opacity="0"/></radialGradient>' +
        '<linearGradient id="' + u + '-shine" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff7de" stop-opacity=".3"/><stop offset=".5" stop-color="#fff7de" stop-opacity="0"/></linearGradient>' +
        '<filter id="' + u + '-soft" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="3"/></filter>' +
      '</defs>' +
      '<style>' +
        '.treasure-art{overflow:visible;display:block;width:100%;height:auto}' +
        '.treasure-art .lid{transform-box:view-box;transform-origin:274px 133px;transition:transform 1.15s cubic-bezier(.2,.8,.2,1)}' +
        '.treasure-art .inner-light{opacity:0;transition:opacity .7s ease .18s;pointer-events:none}' +
        '.is-open .treasure-art .lid,.treasure-art.is-open .lid{transform:translate(0,-29px) rotate(-13deg)}' +
        '.is-open .treasure-art .inner-light,.treasure-art.is-open .inner-light{opacity:1}' +
        '@media(prefers-reduced-motion:reduce){.treasure-art .lid,.treasure-art .inner-light{transition:none}}' +
      '</style>' +
      '<ellipse cx="270" cy="258" rx="222" ry="25" fill="url(#' + u + '-shadow)"/>' +
      '<path d="M91 226 119 229 119 251 91 248Z M365 238 397 239 397 261 365 258Z M444 202 461 195 461 222 444 232Z" fill="url(#' + u + '-gold-side)" stroke="#60401d" stroke-width="1.5"/>' +
      '<path d="M81 148 145 106 469 117 405 162Z" fill="url(#' + u + '-gold)" stroke="#6e4a20" stroke-width="2"/>' +
      '<path d="M96 146 150 113 454 123 403 154Z" fill="#090e1b"/>' +
      '<path d="M104 146 154 118 442 127 402 150Z" fill="' + p.shade + '"/>' +
      '<g class="inner-light">' +
        '<path d="M143 147 91 19 245 3 280 150Z M278 149 315 0 463 27 402 152Z" fill="url(#' + u + '-beam)"/>' +
        '<ellipse cx="274" cy="119" rx="190" ry="113" fill="url(#' + u + '-glow)"/>' +
        '<ellipse cx="274" cy="140" rx="152" ry="26" fill="#ffe8a5" opacity=".75" filter="url(#' + u + '-soft)"/>' +
        '<g fill="#fff1bc"><circle cx="164" cy="63" r="2"/><circle cx="350" cy="53" r="2.6"/><circle cx="224" cy="22" r="1.8"/><circle cx="391" cy="91" r="1.7"/><path d="m300 45 2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5Z"/><path d="m190 87 1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8Z"/></g>' +
      '</g>' +
      '<path d="M405 160 469 117 467 210 405 251Z" fill="url(#' + u + '-side)" stroke="#15131b" stroke-width="2"/>' +
      '<path d="M83 148 405 160 405 251 84 239Z" fill="url(#' + u + '-face)" stroke="#251a19" stroke-width="2"/>' +
      '<g fill="none" stroke="' + p.grain + '" stroke-width="1" opacity=".2">' +
        '<path d="M100 178c47-5 88 8 133 3s94-2 151 7 M102 183c54-5 85 8 126 2s107-1 157 6 M104 212c40 3 57-3 89-1s57 8 94 3 58-2 94 2 M106 218c39 3 70-2 89-1s46 6 79 4 77-3 105 3 M155 196c20-5 39-2 53 2s44 4 61 1 36-2 57 3 M424 185l28-18 M424 193l27-19 M426 209l24-17"/>' +
      '</g>' +
      '<path d="M88 188 400 200 M88 217 400 229" fill="none" stroke="' + p.shade + '" stroke-width="2" opacity=".6"/>' +
      '<path d="M409 191 462 155 M410 219 462 182" fill="none" stroke="#071222" stroke-width="2" opacity=".55"/>' +
      '<path d="M83 148 405 160 405 174 83 162Z M84 226 405 238 405 251 84 239Z" fill="url(#' + u + '-gold)" stroke="#75501f" stroke-width="1"/>' +
      '<path d="M405 160 469 117 469 131 405 174Z M405 238 467 198 467 210 405 251Z" fill="url(#' + u + '-gold-side)" stroke="#75501f" stroke-width="1"/>' +
      '<path d="M121 161 142 162 142 239 121 238Z M340 169 362 170 362 247 340 246Z" fill="url(#' + u + '-gold)" stroke="#705024" stroke-width="1"/>' +
      '<path d="M125 164 129 164 129 235 125 235Z M344 172 348 172 348 243 344 243Z" fill="#fff1bd" opacity=".42"/>' +
      '<path d="M87 161 108 162 108 174 96 174 96 191 86 191Z M382 172 402 173 402 202 393 201 393 183 382 183Z M87 211 97 211 97 225 108 226 108 237 87 236Z M382 236 393 237 393 222 402 223 402 248 382 247Z" fill="url(#' + u + '-gold)" stroke="#6a471f" stroke-width=".8"/>' +
      '<path d="M425 157 433 151 433 173 425 178Z M447 141 455 136 455 155 447 161Z" fill="url(#' + u + '-gold-side)"/>' +
      '<path d="M429 171c-5 19 4 24 13 13 5-6 7-14 8-24" fill="none" stroke="#47321e" stroke-width="8" stroke-linecap="round"/>' +
      '<path d="M429 169c-5 19 4 24 13 13 5-6 7-14 8-24" fill="none" stroke="url(#' + u + '-gold-side)" stroke-width="5" stroke-linecap="round"/>' +
      '<g opacity=".7" fill="none" stroke="url(#' + u + '-gold)" stroke-width="1.1"><path d="M157 175c2 14 15 15 17 7 2-7-9-8-10-2m-7-5c13 2 22 3 29-3 M324 182c-3 13-15 13-17 5-2-7 9-7 10-1m7-4c-13 1-22 1-29-5 M156 222c14-1 23-5 25-12 M324 229c-14-2-23-6-25-13"/></g>' +
      '<path d="M84 149 405 161" stroke="#fff0bb" stroke-width="2" opacity=".75"/>' +
      '<g class="lid">' +
        '<path d="M81 148 81 121C81 86 107 64 145 65L403 75C443 77 468 95 469 119L405 161Z" fill="url(#' + u + '-lid)" stroke="#4b331f" stroke-width="2"/>' +
        '<path d="M405 161C405 124 389 91 362 75L421 43C451 58 469 85 469 119Z" fill="url(#' + u + '-side)" stroke="#49341f" stroke-width="1.5"/>' +
        '<path d="M81 121C81 86 107 64 145 65L362 75 421 43 192 34C148 32 112 47 96 72 86 88 81 103 81 121Z" fill="url(#' + u + '-lid)"/>' +
        '<path d="M81 148 405 161 405 148 81 135Z" fill="url(#' + u + '-gold)" stroke="#765122" stroke-width="1"/>' +
        '<path d="M405 148 469 107 469 119 405 161Z" fill="url(#' + u + '-gold-side)"/>' +
        '<g fill="none" stroke="' + p.shade + '" stroke-width="1.8" opacity=".55"><path d="M85 105 392 118 M98 81 374 92 M123 59 394 68 M151 42 416 51"/></g>' +
        '<g fill="none" stroke="' + p.grain + '" stroke-width="1" opacity=".23"><path d="M159 51c36-5 54 7 96 2s85 5 125 5 M145 85c36-2 78 7 111 2s55 0 79 4 M153 121c45-4 68 9 103 3s44 3 74 1 M169 96c20 2 37 0 55 2s35 4 53 0 M153 116c23-3 35 1 45 3"/></g>' +
        '<path d="M119 137 141 138C140 101 153 70 183 56L243 36 220 35 162 54C133 70 119 101 119 137Z" fill="url(#' + u + '-gold)" stroke="#765122" stroke-width="1"/>' +
        '<path d="M338 146 361 147C360 112 344 82 321 72L379 41 357 40 299 71C322 85 338 114 338 146Z" fill="url(#' + u + '-gold)" stroke="#765122" stroke-width="1"/>' +
        '<path d="M123 134c0-34 15-63 42-77l58-20 M342 143c0-31-15-58-38-71l58-30" fill="none" stroke="#fff3c7" stroke-width="2" opacity=".65"/>' +
        '<path d="M82 134C82 96 105 68 145 66L362 76C388 91 403 119 405 148" fill="none" stroke="#f6d891" stroke-width="3" opacity=".78"/>' +
        '<path d="M97 72c17-26 51-40 95-38l229 9c30 15 47 43 48 64" fill="none" stroke="url(#' + u + '-gold)" stroke-width="6"/>' +
        '<path d="M100 70c18-23 50-35 92-33l227 9" fill="none" stroke="#fff0bd" stroke-width="1.4" opacity=".75"/>' +
        '<path d="M91 121c1-24 12-42 34-51l21-1c-22 12-34 31-36 53Z M365 79c15 12 28 32 34 56l10-6c-9-23-21-42-34-54Z" fill="url(#' + u + '-gold)" opacity=".95"/>' +
        '<path d="M241 141 271 142 271 160 241 159Z" fill="url(#' + u + '-gold)" stroke="#5d3d1b" stroke-width="1.5"/>' +
        '<path d="M248 141 248 151 M264 142 264 151" stroke="#fff2bd" stroke-width="1.3" opacity=".7"/>' +
        '<g fill="#fbe4a7" stroke="#7c5829" stroke-width=".8"><circle cx="130" cy="129" r="3"/><circle cx="137" cy="94" r="3"/><circle cx="159" cy="67" r="3"/><circle cx="350" cy="138" r="3"/><circle cx="342" cy="107" r="3"/><circle cx="322" cy="79" r="3"/><circle cx="193" cy="46" r="2.5"/><circle cx="343" cy="55" r="2.5"/></g>' +
        '<path d="M102 79c22-26 49-36 89-34l196 8-26 15-211-8c-21 1-34 7-48 19Z" fill="url(#' + u + '-shine)"/>' +
      '</g>' +
      '<path d="M235 161 279 163 279 192C267 204 248 203 235 190Z" fill="#271d17" opacity=".45" transform="translate(1 3)"/>' +
      '<path d="M236 158 278 160 278 189C267 201 249 200 236 187Z" fill="url(#' + u + '-gold)" stroke="#65431c" stroke-width="1.5"/>' +
      '<path d="M241 164 273 165 273 186C263 194 252 194 241 184Z" fill="none" stroke="#fff0b8" stroke-width="1" opacity=".65"/>' +
      '<circle cx="257" cy="174" r="5.1" fill="#241d1c"/>' +
      '<path d="M254.7 177 252.6 186 261.4 186.3 259.2 177Z" fill="#241d1c"/>' +
      '<path d="M253 171c1.6-2 4.7-2.5 6.7-.7" fill="none" stroke="#fff3c4" stroke-width=".9" opacity=".6"/>' +
      studs +
      '<path d="M89 238 402 250 465 210" stroke="#f1cd7d" stroke-width="1.3" opacity=".5"/>' +
    '</svg>';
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

  global.TreasureArt = Object.freeze({ chest: chest, key: key });
})(window);
