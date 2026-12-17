// Ack Diff — First Exception. Local, in-browser comparison of a purchase order
// against the supplier's acknowledgement. No network, no storage, no upload.
// Money is handled in integer cents to avoid floating-point drift.
(function (global) {
  'use strict';

  function toCents(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    if (!isFinite(n) || n < 0) return null;
    return Math.round(n * 100);
  }

  function toQty(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    if (!isFinite(n) || n < 0) return null;
    return n;
  }

  function normText(v) {
    return String(v === null || v === undefined ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function parseDate(v) {
    if (!v) return null;
    var t = Date.parse(v + 'T00:00:00Z');
    return isNaN(t) ? null : t;
  }

  function daysBetween(a, b) {
    return Math.round((b - a) / 86400000);
  }

  // line: {poPart, ackPart, poQty, ackQty, poPrice, ackPrice, needDate, ackDate, poTerms, ackTerms}
  // Returns a list of exception objects for that line.
  function lineExceptions(line, idx) {
    var out = [];
    var poPart = normText(line.poPart);
    var ackPart = normText(line.ackPart);
    if (poPart && ackPart && poPart !== ackPart) {
      out.push({ line: idx, kind: 'part', rank: 0,
        detail: 'Part differs: PO says "' + line.poPart + '", acknowledgement says "' + line.ackPart + '".' });
    }
    var poQty = toQty(line.poQty), ackQty = toQty(line.ackQty);
    if (poQty !== null && ackQty !== null && ackQty < poQty) {
      out.push({ line: idx, kind: 'qty', rank: 1,
        detail: 'Quantity short: PO orders ' + poQty + ', acknowledgement confirms ' + ackQty + ' (' + (poQty - ackQty) + ' short).' });
    }
    var need = parseDate(line.needDate), ackD = parseDate(line.ackDate);
    if (need !== null && ackD !== null && ackD > need) {
      out.push({ line: idx, kind: 'date', rank: 2, days: daysBetween(need, ackD),
        detail: 'Date late: need date ' + line.needDate + ', acknowledgement promises ' + line.ackDate + ' (' + daysBetween(need, ackD) + ' days late).' });
    }
    var poC = toCents(line.poPrice), ackC = toCents(line.ackPrice);
    if (poC !== null && ackC !== null && ackC > poC) {
      var qtyForExt = ackQty !== null ? ackQty : (poQty !== null ? poQty : 0);
      var extCents = (ackC - poC) * qtyForExt;
      out.push({ line: idx, kind: 'price', rank: 3, extCents: extCents,
        detail: 'Price up: PO price ' + fmtMoney(poC) + ', acknowledgement price ' + fmtMoney(ackC) +
          (qtyForExt ? ' — extended difference ' + fmtMoney(extCents) + ' on ' + qtyForExt + ' units.' : '.') });
    }
    var poT = normText(line.poTerms), ackT = normText(line.ackTerms);
    if (poT && ackT && poT !== ackT) {
      out.push({ line: idx, kind: 'terms', rank: 4,
        detail: 'Terms differ: PO says "' + line.poTerms + '", acknowledgement says "' + line.ackTerms + '".' });
    }
    return out;
  }

  function fmtMoney(cents) {
    var sign = cents < 0 ? '-' : '';
    var abs = Math.abs(cents);
    return sign + '$' + (abs / 100).toFixed(2);
  }

  // Compare all lines; return exceptions sorted so the first exception to send
  // back is element 0: part, then quantity, then date, then price (largest
  // extended difference first), then terms. Line order breaks remaining ties.
  function compare(lines) {
    var all = [];
    (lines || []).forEach(function (line, i) {
      lineExceptions(line, i + 1).forEach(function (e) { all.push(e); });
    });
    all.sort(function (a, b) {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.kind === 'price' && b.kind === 'price') return (b.extCents || 0) - (a.extCents || 0);
      if (a.kind === 'date' && b.kind === 'date') return (b.days || 0) - (a.days || 0);
      return a.line - b.line;
    });
    return all;
  }

  function replyLine(first, poNumber) {
    if (!first) return '';
    var ref = poNumber ? ' on PO ' + poNumber : '';
    return 'Before we accept the acknowledgement' + ref + ', one item needs correcting first: line ' +
      first.line + ' — ' + first.detail + ' Please send a corrected acknowledgement for that line.';
  }

  global.AckDiff = { compare: compare, lineExceptions: lineExceptions, replyLine: replyLine, fmtMoney: fmtMoney };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.AckDiff;
})(typeof window !== 'undefined' ? window : globalThis);
