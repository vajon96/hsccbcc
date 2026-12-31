/**
 * Student Result Portal — Pure Vanilla JavaScript (Zero Frameworks)
 * Premium Academic Marksheet Design & Dynamic Group-Wise Subject Rendering
 * Uses safe DOM creation (textContent) exclusively for all student record data.
 */
import { applyTranslations, getSavedLang, setSavedLang, t } from './i18n.js';
import {
  printPreviousMarksheet,
  printSupplementaryMarksheet,
  printBothMarksheets,
} from './print.js';

let currentLang = getSavedLang();
let currentPayload = null;

// Subject code -> Bengali/English fallback map for records published before bilingual fields were added
const SUBJECT_NAME_MAP = {
  '101': { en: 'Bangla', bn: 'বাংলা' },
  '107': { en: 'English', bn: 'ইংরেজি' },
  '109': { en: 'Economics', bn: 'অর্থনীতি' },
  '117': { en: 'Sociology', bn: 'সমাজবিজ্ঞান' },
  '121': { en: 'Logic', bn: 'যুক্তিবিদ্যা' },
  '125': { en: 'Geography', bn: 'ভূগোল' },
  '129': { en: 'Statistics', bn: 'পরিসংখ্যান' },
  '174': { en: 'Physics', bn: 'পদার্থবিজ্ঞান' },
  '176': { en: 'Chemistry', bn: 'রসায়ন' },
  '178': { en: 'Biology', bn: 'জীববিজ্ঞান' },
  '253': { en: 'Accounting', bn: 'হিসাববিজ্ঞান' },
  '265': { en: 'Higher Mathematics', bn: 'উচ্চতর গণিত' },
  '267': { en: 'Islamic History & Culture', bn: 'ইসলামের ইতিহাস ও সংস্কৃতি' },
  '269': { en: 'Civics & Good Governance', bn: 'পৌরনীতি ও সুশাসন' },
  '271': { en: 'Social Work', bn: 'সমাজকর্ম' },
  '275': { en: 'Information & Communication Technology', bn: 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)' },
  '277': { en: 'Business Organization & Management', bn: 'ব্যবসায় সংগঠন ও ব্যবস্থাপনা' },
  '286': { en: 'Production Management & Marketing', bn: 'উৎপাদন ব্যবস্থাপনা ও বিপণন' },
  '292': { en: 'Finance, Banking & Insurance', bn: 'ফিন্যান্স, ব্যাংকিং ও বিমা' },
  '304': { en: 'History', bn: 'ইতিহাস' },
};

const EMPTY_PLACEHOLDER_RE = /^(-+|—+|–+|n\/a|na|null|undefined|not[_\s]?taken|none)$/i;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function hasVal(v) {
  if (v === undefined || v === null) return false;
  const s = String(v).trim();
  return s.length > 0 && !EMPTY_PLACEHOLDER_RE.test(s);
}

function formatBoard(board) {
  if (!hasVal(board)) return '';
  const s = String(board).trim();
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function formatGroup(group) {
  if (!hasVal(group)) return '';
  const low = String(group).trim().toLowerCase();
  if (low.includes('science') || low.includes('বিজ্ঞান')) return t(currentLang, 'groupScience');
  if (low.includes('business') || low.includes('commerce') || low.includes('ব্যবসায়') || low.includes('ব্যবসায়')) {
    return t(currentLang, 'groupBusiness');
  }
  if (low.includes('humanit') || low.includes('arts') || low.includes('মানবিক')) {
    return t(currentLang, 'groupHumanities');
  }
  return String(group).trim();
}

function formatSubjectName(subj) {
  const code = String(subj.code || '').trim();
  const known = code && SUBJECT_NAME_MAP[code] ? SUBJECT_NAME_MAP[code] : null;
  if (currentLang === 'bn') {
    if (hasVal(subj.nameBn)) return subj.nameBn;
    if (known) return known.bn;
  }
  if (hasVal(subj.name)) return subj.name;
  if (known) return known.en;
  return code ? `Subject ${code}` : '—';
}

function filterActualSubjects(rawSubjects) {
  if (!Array.isArray(rawSubjects)) return [];
  return rawSubjects.filter((s) => {
    if (!s || typeof s !== 'object') return false;
    const statusRaw = String(s.status || '').trim().toUpperCase();
    if (statusRaw === 'NOT_TAKEN' || statusRaw === 'NOT TAKEN') return false;
    return hasVal(s.marks) || hasVal(s.grade) || hasVal(s.updatedGrade) || hasVal(s.gp) || hasVal(s.status);
  });
}

function buildInfoGrid(entries) {
  const grid = el('div', 'marksheet-info-grid');
  for (const [label, value, isMono, isWide] of entries) {
    if (!hasVal(value)) continue;
    const item = el('div', isWide ? 'info-item wide' : 'info-item');
    item.appendChild(el('span', 'info-label', label));
    item.appendChild(el('span', isMono ? 'info-value mono' : 'info-value', value));
    grid.appendChild(item);
  }
  return grid;
}

function buildSubjectsTable(rawSubjects, compareMap, isSupplementary) {
  const subjects = filterActualSubjects(rawSubjects);
  if (subjects.length === 0) {
    return null;
  }

  const showCode = subjects.some((s) => hasVal(s.code));
  const showGrade = subjects.some((s) => hasVal(s.updatedGrade) || hasVal(s.grade));
  const showMarks = subjects.some((s) => hasVal(s.marks));
  const showGP = subjects.some((s) => hasVal(s.gp));
  const showStatus = subjects.some((s) => hasVal(s.status));

  const scrollWrap = el('div', 'marksheet-table-scroll');
  const table = el('table', 'subjects-table');
  const thead = el('thead');
  const headerRow = el('tr');

  if (showCode) headerRow.appendChild(el('th', 'num col-code', t(currentLang, 'colCode')));
  headerRow.appendChild(el('th', '', t(currentLang, 'colSubject')));
  if (showGrade) headerRow.appendChild(el('th', 'center col-grade', t(currentLang, 'colGrade')));
  if (showMarks) headerRow.appendChild(el('th', 'num col-marks', t(currentLang, 'colMarks')));
  if (showGP) headerRow.appendChild(el('th', 'num col-gp', t(currentLang, 'colGP')));
  if (showStatus) headerRow.appendChild(el('th', 'center col-status', t(currentLang, 'colStatus')));

  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = el('tbody');
  for (const subj of subjects) {
    const prev = isSupplementary && compareMap ? compareMap.get(String(subj.code || '')) : null;
    const displayGrade = isSupplementary && hasVal(subj.updatedGrade) ? subj.updatedGrade : subj.grade;
    const prevGradeRef = hasVal(subj.previousGrade) ? subj.previousGrade : (prev ? prev.grade : '');

    const changed = Boolean(
      prev && (
        (hasVal(displayGrade) && displayGrade !== prev.grade) ||
        (hasVal(subj.marks) && subj.marks !== prev.marks) ||
        (hasVal(subj.status) && subj.status !== prev.status)
      ),
    );

    const tr = el('tr', changed ? 'row-changed' : '');
    if (showCode) tr.appendChild(el('td', 'num mono', hasVal(subj.code) ? subj.code : '—'));

    const nameTd = el('td', 'subject-name-cell', formatSubjectName(subj));
    if (subj.isOptional) {
      nameTd.appendChild(el('span', 'subject-opt-note', `(${t(currentLang, 'optionalTag')})`));
    }
    if (changed) {
      nameTd.appendChild(el('span', 'grade-delta', '▲ UPDATED'));
    }
    tr.appendChild(nameTd);

    if (showGrade) {
      const gradeTd = el('td', 'center mono', hasVal(displayGrade) ? displayGrade : '—');
      if (changed && hasVal(prevGradeRef) && prevGradeRef !== displayGrade) {
        gradeTd.appendChild(el('span', 'grade-delta', `(${prevGradeRef}→${displayGrade})`));
      }
      tr.appendChild(gradeTd);
    }
    if (showMarks) tr.appendChild(el('td', 'num mono', hasVal(subj.marks) ? subj.marks : '—'));
    if (showGP) tr.appendChild(el('td', 'num mono', hasVal(subj.gp) ? subj.gp : '—'));
    if (showStatus) {
      const stText = hasVal(subj.status) ? subj.status : '—';
      const stClass = stText.toUpperCase() === 'PASS' || stText.toUpperCase() === 'PASSED'
        ? 'center subj-pass'
        : (stText.toUpperCase() === 'FAIL' || stText.toUpperCase() === 'FAILED' || stText.toUpperCase() === 'ABSENT'
          ? 'center subj-fail'
          : 'center');
      tr.appendChild(el('td', stClass, stText));
    }

    tbody.appendChild(tr);
  }

  table.appendChild(tbody);
  scrollWrap.appendChild(table);
  return scrollWrap;
}

function buildSummaryRow(items) {
  const valid = items.filter((item) => hasVal(item.value));
  if (valid.length === 0) return null;
  const wrap = el('div', 'marksheet-summary-row');
  for (const item of valid) {
    const cell = el('div', item.highlight ? 'summary-cell highlight' : 'summary-cell');
    cell.appendChild(el('div', 'summary-cell-label', item.label));
    const valClass = item.tone ? `summary-cell-val ${item.tone}` : 'summary-cell-val';
    cell.appendChild(el('div', valClass, item.value));
    wrap.appendChild(cell);
  }
  return wrap;
}

function statusTone(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'PASSED') return 'status-pass';
  if (s === 'FAILED' || s === 'ABSENT') return 'status-fail';
  return '';
}

function buildMarksheetCard(id, typeLabel, student, isSupplementary, compareMap, category) {
  const card = el('article', 'marksheet-card');
  card.id = id;
  const inner = el('div', 'marksheet-inner');

  // Premium Navy Institutional Header with Gold Accent Line
  const header = el('div', 'marksheet-header');
  const crest = document.createElement('img');
  crest.className = 'marksheet-crest';
  crest.src = '/images/college-logo.png';
  crest.alt = "Cox's Bazar City College Crest";
  header.appendChild(crest);

  const headingGroup = el('div', 'marksheet-heading-group');
  headingGroup.appendChild(el('div', 'marksheet-college', t(currentLang, 'collegeName')));
  headingGroup.appendChild(el('div', 'marksheet-exam-heading', t(currentLang, 'examBannerHeading')));
  headingGroup.appendChild(el('div', 'marksheet-type', typeLabel));
  const boardLine = [
    hasVal(student.board) ? `${formatBoard(student.board)} Education Board` : '',
    isSupplementary ? student.supplementaryYear : student.previousYear,
  ].filter(Boolean).join(' · ');
  if (boardLine) headingGroup.appendChild(el('div', 'marksheet-board-line', boardLine));
  header.appendChild(headingGroup);
  inner.appendChild(header);

  const body = el('div', 'marksheet-body');

  // Clearly separated Student Information section (only real values from DB)
  body.appendChild(el('div', 'marksheet-section-label', currentLang === 'bn' ? 'শিক্ষার্থীর তথ্য' : 'Student Information'));
  const infoRows = [
    [t(currentLang, 'fieldName'), student.name, false, true],
    [t(currentLang, 'fieldRoll'), student.roll, true, false],
    [t(currentLang, 'fieldReg'), student.registration, true, false],
    [t(currentLang, 'fieldBoard'), formatBoard(student.board), false, false],
    [t(currentLang, 'fieldYear'), isSupplementary ? student.supplementaryYear : student.previousYear, true, false],
    [t(currentLang, 'fieldGroup'), formatGroup(student.group), false, false],
    [t(currentLang, 'fieldInstitution'), isSupplementary ? (student.supplementaryInstitution || student.institution) : student.institution, false, true],
    [t(currentLang, 'fieldEiin'), student.eiin, true, false],
    [t(currentLang, 'fieldSession'), student.session, true, false],
    [t(currentLang, 'fieldFather'), student.fatherName, false, false],
    [t(currentLang, 'fieldMother'), student.motherName, false, false],
    [t(currentLang, 'fieldCandidateType'), student.candidateType, false, false],
    [t(currentLang, 'fieldFourthSubject'), isSupplementary ? student.supplementaryFourthSubject : student.previousFourthSubject, false, false],
  ];
  body.appendChild(buildInfoGrid(infoRows));

  // Subjects Table (Strictly individual student's actual subjects)
  const rawSubjects = isSupplementary ? student.supplementarySubjects : student.previousSubjects;
  const subjectsTable = buildSubjectsTable(rawSubjects, compareMap, isSupplementary);
  if (subjectsTable) {
    body.appendChild(el('div', 'marksheet-section-label', t(currentLang, 'subjectsHeading')));
    body.appendChild(subjectsTable);
  }

  // GPA & Result Summary
  const gpa = isSupplementary ? student.latestGPA : student.previousGPA;
  const letterGrade = isSupplementary ? student.supplementaryLetterGrade : student.previousLetterGrade;
  const totalMarks = isSupplementary
    ? (student.supplementaryOfficialTotalMarks || student.supplementaryTotalMarks)
    : (student.previousOfficialTotalMarks || student.previousTotalMarks);
  const resStatus = isSupplementary
    ? (student.supplementaryResultStatus || student.resultStatus)
    : (student.previousResultStatus || student.resultStatus);

  const summary = buildSummaryRow([
    { label: t(currentLang, 'summaryGPA'), value: gpa, highlight: true },
    { label: t(currentLang, 'summaryGrade'), value: letterGrade },
    { label: t(currentLang, 'summaryTotal'), value: totalMarks },
    { label: t(currentLang, 'summaryStatus'), value: resStatus, tone: statusTone(resStatus) },
  ]);
  if (summary) body.appendChild(summary);

  // Print-only result-status notice when printing an unchanged student's previous marksheet
  if (!isSupplementary && category === 'UNCHANGED') {
    const notice = el('div', 'print-status-notice');
    notice.appendChild(el('strong', '', `${t(currentLang, 'unchangedTitle')}: `));
    notice.appendChild(el('span', '', t(currentLang, 'unchangedDesc')));
    body.appendChild(notice);
  }

  // Footer
  const footer = el('div', 'marksheet-footer');
  footer.appendChild(el('span', 'mono', `ROLL: ${student.roll}`));
  const srcDate = isSupplementary ? student.supplementaryCollectionDate : student.previousCollectionDate;
  footer.appendChild(el('span', '', srcDate ? `${t(currentLang, 'marksheetVerified')} · ${srcDate}` : t(currentLang, 'marksheetVerified')));
  body.appendChild(footer);

  // Print-only official disclaimer
  body.appendChild(el('div', 'print-doc-meta', t(currentLang, 'printFooterNote')));

  inner.appendChild(body);
  card.appendChild(inner);
  return card;
}

function buildInfoPanel(isMismatch, student) {
  const panel = el('article', isMismatch ? 'no-update-panel mismatch-panel' : 'no-update-panel');
  panel.id = 'supplementaryMarksheetCard';

  panel.appendChild(
    el('h3', 'no-update-title', t(currentLang, isMismatch ? 'mismatchPanelTitle' : 'noSuppPanelTitle')),
  );
  panel.appendChild(
    el('p', 'no-update-body', t(currentLang, isMismatch ? 'mismatchPanelBody' : 'noSuppPanelBody')),
  );

  const facts = el('div', 'no-update-facts');
  facts.appendChild(el('div', 'mono', `${t(currentLang, 'fieldRoll')}: ${student.roll}`));
  if (hasVal(student.group)) {
    facts.appendChild(el('div', '', `${t(currentLang, 'fieldGroup')}: ${formatGroup(student.group)}`));
  }
  if (hasVal(student.previousGPA)) {
    facts.appendChild(el('div', 'mono', `${t(currentLang, 'prevGpaLabel')}: ${student.previousGPA}`));
  }
  if (hasVal(student.previousResultStatus)) {
    facts.appendChild(el('div', '', `${t(currentLang, 'summaryPrevRef')}: ${student.previousResultStatus}`));
  }
  if (isMismatch && hasVal(student.dataMismatchNote)) {
    facts.appendChild(el('div', '', student.dataMismatchNote));
  }
  panel.appendChild(facts);
  return panel;
}

function renderResult(payload) {
  const resultSection = document.getElementById('resultSection');
  const guidanceSection = document.getElementById('guidanceSection');
  const banner = document.getElementById('resultStatusBanner');
  const grid = document.getElementById('marksheetsGrid');
  const btnPrev = document.getElementById('btnPrintPrevious');
  const btnSupp = document.getElementById('btnPrintSupplementary');
  const btnBoth = document.getElementById('btnPrintBoth');

  if (!payload || !payload.student) {
    resultSection.classList.add('hidden');
    guidanceSection.classList.remove('hidden');
    return;
  }

  const { category, student } = payload;
  const prevSubjs = filterActualSubjects(student.previousSubjects);
  const hasPrev = Boolean(student.hasPrevious || hasVal(student.previousGPA) || prevSubjs.length > 0);
  const hasValidSupp = category === 'CHANGED' && Boolean(student.hasSupplementary);

  // Banner
  banner.innerHTML = '';
  banner.className = `result-status-banner ${
    category === 'CHANGED' ? 'changed' : (category === 'MISMATCH' ? 'mismatch' : 'unchanged')
  }`;

  const bannerLeft = el('div', '');
  const titleKey = category === 'CHANGED'
    ? 'changedTitle'
    : (category === 'MISMATCH' ? 'mismatchTitle' : 'unchangedTitle');
  const descKey = category === 'CHANGED'
    ? 'changedDesc'
    : (category === 'MISMATCH' ? 'mismatchDesc' : 'unchangedDesc');
  const glyph = category === 'CHANGED' ? '✓' : (category === 'MISMATCH' ? '⚠' : 'ℹ');

  bannerLeft.appendChild(el('div', 'status-banner-title', `${glyph} ${t(currentLang, titleKey)}`));
  bannerLeft.appendChild(el('div', 'status-banner-desc', t(currentLang, descKey)));
  banner.appendChild(bannerLeft);

  if (category === 'CHANGED' && (hasVal(student.previousGPA) || hasVal(student.latestGPA))) {
    const strip = el('div', 'gpa-compare-strip');
    if (hasVal(student.previousGPA)) {
      const m1 = el('div', 'gpa-metric');
      m1.appendChild(el('span', 'gpa-metric-label', t(currentLang, 'prevGpaLabel')));
      m1.appendChild(el('span', 'gpa-metric-value', student.previousGPA));
      strip.appendChild(m1);
    }
    if (hasVal(student.previousGPA) && hasVal(student.latestGPA)) {
      strip.appendChild(el('span', 'gpa-arrow', '→'));
    }
    if (hasVal(student.latestGPA)) {
      const m2 = el('div', 'gpa-metric');
      m2.appendChild(el('span', 'gpa-metric-label', t(currentLang, 'latestGpaLabel')));
      m2.appendChild(el('span', 'gpa-metric-value', student.latestGPA));
      strip.appendChild(m2);
    }
    banner.appendChild(strip);
  }

  // Build subject comparison map for changed highlighting
  const compareMap = new Map();
  for (const s of prevSubjs) {
    if (s && s.code) compareMap.set(String(s.code), s);
  }

  // Marksheets grid
  grid.innerHTML = '';
  if (hasPrev) {
    grid.appendChild(
      buildMarksheetCard(
        'previousMarksheetCard',
        t(currentLang, 'leftTitle'),
        student,
        false,
        null,
        category,
      ),
    );
  } else {
    grid.appendChild(
      buildMarksheetCard(
        'previousMarksheetCard',
        t(currentLang, 'rightTitle'),
        student,
        true,
        null,
        category,
      ),
    );
  }

  if (hasValidSupp && hasPrev) {
    grid.appendChild(
      buildMarksheetCard(
        'supplementaryMarksheetCard',
        t(currentLang, 'rightTitle'),
        student,
        true,
        compareMap,
        category,
      ),
    );
  } else {
    grid.appendChild(buildInfoPanel(category === 'MISMATCH', student));
  }

  // Dedicated Print Buttons State & Event Handlers
  btnPrev.disabled = !hasPrev;
  btnSupp.disabled = !hasValidSupp;
  btnBoth.disabled = !(hasPrev && hasValidSupp);

  btnSupp.title = hasValidSupp ? '' : t(currentLang, 'noSuppPanelTitle');
  btnBoth.title = hasValidSupp ? '' : t(currentLang, 'noSuppPanelTitle');

  btnPrev.onclick = () => printPreviousMarksheet(student.roll, btnPrev);
  btnSupp.onclick = () => printSupplementaryMarksheet(student.roll, btnSupp);
  btnBoth.onclick = () => printBothMarksheets(student.roll, btnBoth);

  guidanceSection.classList.add('hidden');
  resultSection.classList.remove('hidden');
  resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showSearchError(msg) {
  const errEl = document.getElementById('searchError');
  errEl.textContent = msg;
  errEl.classList.remove('hidden');
}

function clearSearchError() {
  const errEl = document.getElementById('searchError');
  errEl.textContent = '';
  errEl.classList.add('hidden');
}

function normalizeDigits(value) {
  return String(value || '').replace(/[০-৯]/g, (ch) => String(ch.charCodeAt(0) - 0x09E6));
}

let htmlArchiveDocPromise = null;

function parseSubjectsFromHtmlBlock(article, kind) {
  const block = article.querySelector(`.html-subj-block[data-kind="${kind}"]`);
  if (!block) return [];
  const rows = Array.from(block.querySelectorAll('tbody tr'));
  return rows.map((tr) => {
    const item = {
      code: tr.dataset.code || '',
      name: tr.dataset.name || '',
    };
    if (tr.dataset.nameBn) item.nameBn = tr.dataset.nameBn;
    if (tr.dataset.marks) item.marks = tr.dataset.marks;
    if (tr.dataset.grade) item.grade = tr.dataset.grade;
    if (tr.dataset.gp) item.gp = tr.dataset.gp;
    if (tr.dataset.status) item.status = tr.dataset.status;
    if (tr.dataset.opt === '1') item.isOptional = true;
    if (tr.dataset.prevGrade) item.previousGrade = tr.dataset.prevGrade;
    if (tr.dataset.updatedGrade) item.updatedGrade = tr.dataset.updatedGrade;
    return item;
  });
}

async function lookupFromHtmlArchive(cleanRoll) {
  if (!htmlArchiveDocPromise) {
    htmlArchiveDocPromise = fetch('/results.html', { method: 'GET' })
      .then((r) => (r.ok ? r.text() : null))
      .then((html) => (html ? new DOMParser().parseFromString(html, 'text/html') : null))
      .catch(() => null);
  }
  const doc = await htmlArchiveDocPromise;
  if (!doc) return null;
  const article = doc.getElementById(`roll-${cleanRoll}`);
  if (!article) return null;
  const d = article.dataset;
  const student = {
    roll: d.roll || cleanRoll,
    name: d.name || '',
    registration: d.reg || '',
    board: d.board || 'Chattogram',
    group: d.group || 'N/A',
    institution: d.institution || "Cox's Bazar City College, Cox's Bazar",
    eiin: d.eiin || '',
    fatherName: d.father || '',
    motherName: d.mother || '',
    session: d.session || '',
    candidateType: d.candidateType || '',
    hasPrevious: d.hasPrev === '1',
    hasSupplementary: d.hasSupp === '1',
    resultChanged: d.resultChanged === '1',
    resultStatus: d.resultStatus || 'NOT_AVAILABLE',
    dataMismatchFlag: d.mismatchFlag === '1',
    dataMismatchNote: d.mismatchNote || '',
    previousYear: d.prevYear || '',
    previousExamName: d.prevExam || '',
    previousGPA: d.prevGpa || '',
    previousLetterGrade: d.prevLetter || '',
    previousTotalMarks: d.prevTotal || '',
    previousOfficialTotalMarks: d.prevOfficialTotal || '',
    previousResultStatus: d.prevStatus || '',
    previousFourthSubject: d.prevFourth || '',
    previousCollectionDate: d.prevDate || '',
    previousVerificationStatus: d.prevVerify || '',
    previousSubjects: parseSubjectsFromHtmlBlock(article, 'prev'),
    supplementaryYear: d.suppYear || '',
    supplementaryExamName: d.suppExam || '',
    supplementaryInstitution: d.suppInstitution || '',
    supplementaryRegistration: d.suppReg || '',
    supplementaryName: d.suppName || '',
    latestGPA: d.suppGpa || '',
    supplementaryLetterGrade: d.suppLetter || '',
    supplementaryTotalMarks: d.suppTotal || '',
    supplementaryOfficialTotalMarks: d.suppOfficialTotal || '',
    supplementaryResultStatus: d.suppStatus || '',
    supplementaryFourthSubject: d.suppFourth || '',
    supplementaryCollectionDate: d.suppDate || '',
    supplementaryVerificationStatus: d.suppVerify || '',
    supplementarySubjects: parseSubjectsFromHtmlBlock(article, 'supp'),
  };
  return {
    category: d.category || (student.dataMismatchFlag ? 'MISMATCH' : (student.resultChanged ? 'CHANGED' : 'UNCHANGED')),
    student,
    source: 'HTML_ARCHIVE',
  };
}

async function handleSearchSubmit(event) {
  event.preventDefault();
  clearSearchError();

  const input = document.getElementById('rollInput');
  const submitBtn = document.getElementById('searchBtn');
  const rawRoll = normalizeDigits(input.value).trim();
  const cleanRoll = rawRoll.replace(/\s+/g, '');

  if (!/^\d{5,10}$/.test(cleanRoll)) {
    showSearchError(t(currentLang, 'invalidRoll'));
    input.focus();
    return;
  }

  submitBtn.disabled = true;
  const origLabel = t(currentLang, 'viewMyResult');
  submitBtn.textContent = t(currentLang, 'searching');

  try {
    const res = await fetch(`/api/result/${encodeURIComponent(cleanRoll)}?log=1`, {
      method: 'GET',
      cache: 'no-store',
    });

    if (res.ok) {
      const data = await res.json().catch(() => null);
      if (data && data.student) {
        currentPayload = data;
        renderResult(currentPayload);
        return;
      }
    }

    // Fallback directly to the complete embedded HTML archive (/results.html)
    const fallback = await lookupFromHtmlArchive(cleanRoll);
    if (fallback && fallback.student) {
      currentPayload = fallback;
      renderResult(currentPayload);
      return;
    }

    currentPayload = null;
    renderResult(null);
    if (res.status === 404) {
      showSearchError(t(currentLang, 'notFound'));
    } else {
      const data = await res.json().catch(() => null);
      showSearchError((data && data.error) || t(currentLang, 'lookupError'));
    }
  } catch {
    const fallback = await lookupFromHtmlArchive(cleanRoll);
    if (fallback && fallback.student) {
      currentPayload = fallback;
      renderResult(currentPayload);
      return;
    }
    currentPayload = null;
    renderResult(null);
    showSearchError(t(currentLang, 'lookupError'));
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = origLabel;
  }
}

function boot() {
  applyTranslations(currentLang);

  document.querySelectorAll('[data-lang-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-lang-btn') === 'bn' ? 'bn' : 'en';
      currentLang = next;
      setSavedLang(next);
      applyTranslations(next);
      if (currentPayload) {
        renderResult(currentPayload);
      }
    });
  });

  const rollInput = document.getElementById('rollInput');
  rollInput.addEventListener('input', () => {
    const digits = normalizeDigits(rollInput.value).replace(/\D/g, '').slice(0, 10);
    if (rollInput.value !== digits) rollInput.value = digits;
    if (digits.length > 0) clearSearchError();
  });

  const form = document.getElementById('resultSearchForm');
  form.addEventListener('submit', handleSearchSubmit);

  const params = new URLSearchParams(window.location.search);
  const prefill = normalizeDigits(params.get('roll')).replace(/\D/g, '');
  if (/^\d{5,10}$/.test(prefill)) {
    rollInput.value = prefill;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
  }
}

document.addEventListener('DOMContentLoaded', boot);
