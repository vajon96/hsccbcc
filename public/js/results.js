/**
 * Complete HTML Results Page Controller — Pure Vanilla JavaScript (Zero Frameworks)
 * Provides instant client-side filtering over all 955 HTML-embedded student records.
 */
import { applyTranslations, getSavedLang, setSavedLang } from './i18n.js';

let currentLang = getSavedLang();

function normalizeDigits(value) {
  return String(value || '').replace(/[০-৯]/g, (ch) => String(ch.charCodeAt(0) - 0x09E6));
}

function bootResultsPage() {
  applyTranslations(currentLang);

  document.querySelectorAll('[data-lang-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-lang-btn') === 'bn' ? 'bn' : 'en';
      currentLang = next;
      setSavedLang(next);
      applyTranslations(next);
    });
  });

  const searchInput = document.getElementById('htmlSearchInput');
  const groupSelect = document.getElementById('htmlGroupFilter');
  const statusSelect = document.getElementById('htmlStatusFilter');
  const countEl = document.getElementById('htmlResultsCount');
  const noMatchesEl = document.getElementById('htmlNoMatches');
  const expandBtn = document.getElementById('expandVisibleBtn');
  const collapseBtn = document.getElementById('collapseAllBtn');
  const resetBtn = document.getElementById('resetHtmlFiltersBtn');
  const printBtn = document.getElementById('printAllBtn');

  const cards = Array.from(document.querySelectorAll('#allResultsList > article.html-result-card'));
  const total = cards.length;

  function applyFilters() {
    const rawQuery = (searchInput?.value || '').trim();
    const normQuery = normalizeDigits(rawQuery).toLowerCase();
    const groupVal = groupSelect?.value || 'all';
    const statusVal = statusSelect?.value || 'all';

    let visible = 0;
    for (const card of cards) {
      const roll = card.dataset.roll || '';
      const nameLower = card.dataset.nameLower || '';
      const group = card.dataset.group || '';
      const cat = card.dataset.category || '';

      let match = true;
      if (normQuery) {
        match = roll.includes(normQuery) || nameLower.includes(normQuery);
      }
      if (match && groupVal !== 'all') {
        match = group === groupVal;
      }
      if (match && statusVal !== 'all') {
        match = cat === statusVal;
      }

      card.classList.toggle('hidden', !match);
      if (match) visible += 1;
    }

    if (countEl) {
      countEl.textContent = currentLang === 'bn'
        ? `${total} জনের মধ্যে ${visible} জন শিক্ষার্থী প্রদর্শিত হচ্ছে · পূর্ণ মার্কশিট দেখতে যেকোনো সারিতে ক্লিক করুন।`
        : `Showing ${visible} of ${total} students · Click any row to view full subject-wise marksheet.`;
    }
    if (noMatchesEl) {
      noMatchesEl.classList.toggle('hidden', visible > 0);
    }
  }

  let debounceTimer = null;
  searchInput?.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(applyFilters, 100);
  });
  groupSelect?.addEventListener('change', applyFilters);
  statusSelect?.addEventListener('change', applyFilters);

  expandBtn?.addEventListener('click', () => {
    let opened = 0;
    for (const card of cards) {
      if (card.classList.contains('hidden')) continue;
      const details = card.querySelector('details');
      if (details) {
        details.open = true;
        opened += 1;
      }
      if (opened >= 10) break;
    }
  });

  collapseBtn?.addEventListener('click', () => {
    for (const card of cards) {
      const details = card.querySelector('details');
      if (details) details.open = false;
    }
  });

  resetBtn?.addEventListener('click', () => {
    if (searchInput) searchInput.value = '';
    if (groupSelect) groupSelect.value = 'all';
    if (statusSelect) statusSelect.value = 'all';
    applyFilters();
  });

  printBtn?.addEventListener('click', () => {
    window.print();
  });

  // Auto-filter and open if a ?roll=XXXXXX or #roll-XXXXXX target is provided
  const params = new URLSearchParams(window.location.search);
  const queryRoll = normalizeDigits(params.get('roll') || '').replace(/\D/g, '');
  const hashMatch = window.location.hash.match(/^#roll-(\d{5,10})$/);
  const targetRoll = queryRoll || (hashMatch ? hashMatch[1] : '');
  if (targetRoll && searchInput) {
    searchInput.value = targetRoll;
    applyFilters();
    const targetCard = document.getElementById(`roll-${targetRoll}`);
    if (targetCard) {
      const details = targetCard.querySelector('details');
      if (details) details.open = true;
      targetCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  } else {
    applyFilters();
  }
}

document.addEventListener('DOMContentLoaded', bootResultsPage);
