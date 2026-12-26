import {barlowFont} from './letterhead-fonts/barlowFont.js'
import {monoFont} from './letterhead-fonts/monoFont.js'
import {sansFont} from './letterhead-fonts/sansFont.js'

// Self-contained, offline letterhead. The logo's geometry matches the website
// asset; fonts are bundled under their included SIL OFL 1.1 licenses.
const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" role="img" aria-label="CommonWealth Collective CW mark"><title>CommonWealth Collective CW mark</title><rect width="108" height="108" fill="#11110f"/><rect x="8" y="89" width="92" height="10" fill="#f04432"/><path fill="#f04432" d="M34 189V513Q34 602 88.5 655.0Q143 708 233 708Q324 708 378.5 655.0Q433 602 433 513V502Q433 497 429.5 493.5Q426 490 421 490L304 485Q292 485 292 496V522Q292 551 276.0 569.0Q260 587 233 587Q207 587 191.0 569.0Q175 551 175 522V177Q175 148 191.0 130.5Q207 113 233 113Q260 113 276.0 130.5Q292 148 292 177V204Q292 209 295.5 212.5Q299 216 304 216L421 211Q426 211 429.5 207.5Q433 204 433 199V189Q433 99 378.0 45.5Q323 -8 233 -8Q143 -8 88.5 45.5Q34 99 34 189Z" transform="translate(8.000 79.000) scale(0.08500 -0.08500)"/><path fill="#f04432" d="M156 11 21 687 20 691Q20 700 31 700H153Q165 700 166 689L223 329Q224 325 226.0 325.0Q228 325 229 329L283 689Q284 700 296 700H397Q409 700 410 689L469 329Q470 325 472.0 325.0Q474 325 475 329L526 689Q527 700 539 700H657Q670 700 668 687L541 11Q540 0 528 0H420Q408 0 407 11L348 381Q347 385 345.0 385.0Q343 385 342 381L289 11Q288 0 276 0H169Q158 0 156 11Z" transform="translate(44.440 79.000) scale(0.08500 -0.08500)"/><path d="M91.08 16.00 L99.00 16.00" stroke="#e8ef65" stroke-width="3.30" stroke-linecap="square"/><path d="M90.18 18.18 L95.78 23.78" stroke="#e8ef65" stroke-width="3.30" stroke-linecap="square"/><path d="M88.00 19.08 L88.00 27.00" stroke="#e8ef65" stroke-width="3.30" stroke-linecap="square"/><path d="M85.82 18.18 L80.22 23.78" stroke="#e8ef65" stroke-width="3.30" stroke-linecap="square"/><path d="M84.92 16.00 L77.00 16.00" stroke="#e8ef65" stroke-width="3.30" stroke-linecap="square"/><path d="M85.82 13.82 L80.22 8.22" stroke="#e8ef65" stroke-width="3.30" stroke-linecap="square"/><path d="M88.00 12.92 L88.00 5.00" stroke="#e8ef65" stroke-width="3.30" stroke-linecap="square"/><path d="M90.18 13.82 L95.78 8.22" stroke="#e8ef65" stroke-width="3.30" stroke-linecap="square"/></svg>`
export const letterheadMarkup = `<header class="letterhead">${mark}<div><div class="brand-name">COMMONWEALTH<br>COLLECTIVE<span>.</span></div><p class="brand-tagline">SHARED POWER. COMMON FUTURE.</p></div></header>`
export const letterheadCss = `
@font-face{font-family:'Barlow Condensed';src:url(data:font/woff;base64,${barlowFont}) format('woff');font-weight:700}
@font-face{font-family:'DM Mono';src:url(data:font/woff;base64,${monoFont}) format('woff');font-weight:400}
@font-face{font-family:'DM Sans';src:url(data:font/woff;base64,${sansFont}) format('woff');font-weight:400}
:root{--paper:#eeeae0;--ink:#11110f;--red:#f04432;--yellow:#e8ef65}
*{box-sizing:border-box}
html{background:var(--paper);color:var(--ink);-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{max-width:48rem;margin:2rem auto;padding:2.25rem;font:17px/1.55 'DM Sans',Arial,sans-serif;background:var(--paper)}
.letterhead{display:flex;align-items:center;gap:1.1rem;border-bottom:5px solid var(--red);padding-bottom:1.15rem;margin-bottom:1.5rem}
.letterhead svg{width:92px;height:92px;flex:0 0 auto}
.brand-name{font:700 36px/.88 'Barlow Condensed',Arial,sans-serif;letter-spacing:.02em}
.brand-name span{color:var(--red)}
.brand-tagline{text-transform:uppercase;font:12px/1.4 'DM Mono',monospace;margin:.65rem 0 0}
h1{font:700 38px/1.02 'Barlow Condensed',Arial,sans-serif;margin:1.2rem 0;color:var(--ink);text-transform:uppercase}
p{margin:.8rem 0}
.warning{background:var(--yellow);border-left:8px solid var(--red);padding:.75rem;font:700 23px/1.08 'Barlow Condensed',Arial,sans-serif;color:var(--ink)}
img{display:block;width:180px;margin:1.7rem 0 0}
h2{font:700 23px/1.1 'Barlow Condensed',Arial,sans-serif;color:var(--ink);margin:1.1rem 0 .45rem;text-transform:uppercase}
.ledger{margin:.9rem 0}.ledger table{width:100%;border-collapse:collapse;font-size:11.5px;line-height:1.25;table-layout:fixed;overflow-wrap:anywhere}
.ledger th{background:var(--ink);color:var(--paper);font-weight:700;text-align:left}.ledger th,.ledger td{padding:.42rem;border-bottom:1px solid #bcb8ae;vertical-align:top}.ledger th:first-child{width:20%}.ledger th:nth-child(2){width:37%}.ledger th:nth-child(3),.ledger th:nth-child(4){width:11%}.ledger th:last-child{width:21%}.ledger-note{font-size:11.5px;line-height:1.35}
@media print{thead{display:table-header-group}tr{break-inside:avoid}h2{break-after:avoid}.ledger-note{break-inside:avoid}}
footer{border-top:2px solid var(--red);margin-top:1.5rem;padding-top:.8rem;font:12px/1.55 'DM Mono',monospace;overflow-wrap:anywhere}
@media print{html,body{background:var(--paper);-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;max-width:none;padding:0}header,footer,.warning{break-inside:avoid}}
@page{size:letter;margin:.62in}`
