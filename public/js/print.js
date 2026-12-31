/**
 * A4 Portrait Print Controller — Cox's Bazar City College
 * Dedicated functions:
 *   - printPreviousMarksheet(roll)
 *   - printSupplementaryMarksheet(roll)
 *   - printBothMarksheets(roll)
 *
 * Uses browser-native window.print() synchronously inside the click gesture
 * for accurate selectable text and reliable Bengali Unicode font rendering.
 */

let activePrintTimer = null;

function runPrintMode(mode, roll, triggerBtn) {
  const validModes = {
    previous: {
      bodyClass: 'print-previous',
      logType: 'PREVIOUS',
      fileSuffix: 'Previous_Marksheet',
    },
    supplementary: {
      bodyClass: 'print-supplementary',
      logType: 'SUPPLEMENTARY',
      fileSuffix: 'Supplementary_Marksheet',
    },
    both: {
      bodyClass: 'print-both',
      logType: 'BOTH',
      fileSuffix: 'Both_Marksheets',
    },
  };

  const cfg = validModes[mode];
  if (!cfg) return;

  const prevCard = document.getElementById('previousMarksheetCard');
  const suppCard = document.getElementById('supplementaryMarksheetCard');
  const hasRealSuppCard = Boolean(suppCard && !suppCard.classList.contains('no-update-panel'));

  if (mode === 'previous' && !prevCard) return;
  if (mode === 'supplementary' && !hasRealSuppCard) return;
  if (mode === 'both' && (!prevCard || !hasRealSuppCard)) return;

  const cleanRoll = String(roll || '').replace(/\D/g, '');
  if (/^\d{5,10}$/.test(cleanRoll)) {
    fetch(`/api/result/${encodeURIComponent(cleanRoll)}/log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resultType: cfg.logType }),
      keepalive: true,
    }).catch(() => {
      // non-blocking audit log
    });
  }

  // Brief button feedback while opening print dialog
  if (triggerBtn) {
    triggerBtn.classList.add('is-printing');
    triggerBtn.setAttribute('aria-busy', 'true');
  }

  const originalTitle = document.title;
  if (/^\d{5,10}$/.test(cleanRoll)) {
    document.title = `CBCC_HSC_2026_${cleanRoll}_${cfg.fileSuffix}`;
  }

  document.body.classList.remove('print-previous', 'print-supplementary', 'print-both');
  document.body.classList.add(cfg.bodyClass);

  // Force synchronous reflow so @media print picks up the exact mode immediately
  void document.body.offsetHeight;

  let cleaned = false;
  const mediaQuery = window.matchMedia ? window.matchMedia('print') : null;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (activePrintTimer) {
      clearTimeout(activePrintTimer);
      activePrintTimer = null;
    }
    document.body.classList.remove('print-previous', 'print-supplementary', 'print-both');
    document.title = originalTitle;
    if (triggerBtn) {
      triggerBtn.classList.remove('is-printing');
      triggerBtn.removeAttribute('aria-busy');
    }
    window.removeEventListener('afterprint', cleanup);
    if (mediaQuery) {
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', onMediaChange);
      } else if (typeof mediaQuery.removeListener === 'function') {
        mediaQuery.removeListener(onMediaChange);
      }
    }
  };

  const onMediaChange = (evt) => {
    if (!evt.matches) cleanup();
  };

  window.addEventListener('afterprint', cleanup);
  if (mediaQuery) {
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', onMediaChange);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(onMediaChange);
    }
  }

  try {
    window.print();
  } finally {
    activePrintTimer = setTimeout(cleanup, 1500);
  }
}

export function printPreviousMarksheet(roll, triggerBtn) {
  runPrintMode('previous', roll, triggerBtn);
}

export function printSupplementaryMarksheet(roll, triggerBtn) {
  runPrintMode('supplementary', roll, triggerBtn);
}

export function printBothMarksheets(roll, triggerBtn) {
  runPrintMode('both', roll, triggerBtn);
}

export function triggerMarksheetPrint(mode, roll, triggerBtn) {
  runPrintMode(mode, roll, triggerBtn);
}

// Expose dedicated global handlers
if (typeof window !== 'undefined') {
  window.printPreviousMarksheet = printPreviousMarksheet;
  window.printSupplementaryMarksheet = printSupplementaryMarksheet;
  window.printBothMarksheets = printBothMarksheets;
}
