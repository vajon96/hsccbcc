/**
 * Cox's Bazar City College — Administrator Monitoring Dashboard (READ-ONLY for Results)
 * Pure Vanilla JavaScript (Zero Frameworks)
 *
 * Security:
 * - Protected server-side (redirects to /admin.html if unauthenticated) and verified via /api/admin/me.
 * - Uses HttpOnly session cookie + X-Requested-With CSRF header for mutating API calls.
 * - Zero administrator emails, passwords, or tokens stored in client JS or localStorage.
 */

const PAGE_SIZE = 15;
const EMPTY_PLACEHOLDER_RE = /^(-+|—+|–+|n\/a|na|null|undefined|not[_\s]?taken|none)$/i;

let allLogs = [];
let filteredLogs = [];
let currentPage = 1;

// Excel Upload staging state
let prevDataset = null;
let suppDataset = null;
let mergedPreview = [];
let previewFilter = 'all';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function showMsg(containerId, text, tone = 'warning') {
  const box = document.getElementById(containerId);
  if (!box) return;
  box.className = `alert-box ${tone}`;
  box.textContent = text;
  box.classList.remove('hidden');
}

function hideMsg(containerId) {
  const box = document.getElementById(containerId);
  if (!box) return;
  box.textContent = '';
  box.classList.add('hidden');
}

function hasRealVal(v) {
  if (v === undefined || v === null) return false;
  const s = String(v).trim();
  return s.length > 0 && !EMPTY_PLACEHOLDER_RE.test(s);
}

function toDateObj(ts) {
  if (!ts) return null;
  if (typeof ts.toDate === 'function') return ts.toDate();
  if (ts instanceof Date) return ts;
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtDate(d) {
  if (!d) return '—';
  return d.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: '2-digit' });
}

function fmtTime(d) {
  if (!d) return '—';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function isoDay(d) {
  if (!d) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function apiFetch(url, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };
  if (method !== 'GET' && method !== 'HEAD') {
    headers['X-Requested-With'] = 'XMLHttpRequest';
  }
  const res = await fetch(url, {
    ...options,
    method,
    credentials: 'same-origin',
    headers,
  });
  if (res.status === 401 || res.status === 403) {
    window.location.replace('/admin.html');
    throw new Error('Administrator session expired. Redirecting to login.');
  }
  return res;
}

// ---------------------------------------------------------------------------
// Tab Navigation
// ---------------------------------------------------------------------------
function switchTab(tabId) {
  document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
    const active = btn.getAttribute('data-tab') === tabId;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.admin-tab-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== tabId);
  });
  if (tabId === 'tabBackups') {
    void loadBackupHistory();
  } else if (tabId === 'tabUpload') {
    void loadImportBatches();
  }
}

// ---------------------------------------------------------------------------
// Dashboard KPIs (Imported Firestore Dataset + Access Monitoring)
// ---------------------------------------------------------------------------
async function loadDashboardStats() {
  try {
    const res = await apiFetch('/api/admin/stats', { headers: { Accept: 'application/json' } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showMsg('dashboardAlert', data.error || 'Unable to load dashboard statistics.', 'danger');
      return;
    }

    const fs = data.firestore || {};
    const acc = data.access || {};
    const totalImported = Number(fs.totalImportedStudents || 0);
    const datasetIndexCount = Number(data.datasetIndexCount || 0);

    document.getElementById('kpiImportedTotal').textContent = String(totalImported);
    document.getElementById('kpiImportedPrev').textContent = String(fs.previousResultsCount ?? 0);
    document.getElementById('kpiImportedSupp').textContent = String(fs.supplementaryResultsCount ?? 0);
    document.getElementById('kpiImportedSplit').textContent = `${fs.changedResultsCount ?? 0} / ${fs.unchangedResultsCount ?? 0}`;

    const hintEl = document.getElementById('kpiDatasetHint');
    if (hintEl) {
      if (totalImported === 0 && datasetIndexCount > 0) {
        hintEl.textContent = `Fallback index active (${datasetIndexCount}). Use Excel Upload to publish to Firestore.`;
        hintEl.classList.remove('hidden');
      } else {
        hintEl.textContent = fs.mismatchCount ? `${fs.mismatchCount} mismatch(es) flagged` : 'Synced with Firestore';
        hintEl.classList.remove('hidden');
      }
    }

    document.getElementById('kpiTotalViews').textContent = String(acc.totalResultViews ?? 0);
    document.getElementById('kpiUniqueStudents').textContent = String(acc.uniqueStudentsViewed ?? 0);
    document.getElementById('kpiChangedViewed').textContent = String(acc.changedViews ?? 0);
    document.getElementById('kpiUnchangedViewed').textContent = String(acc.unchangedViews ?? 0);
  } catch (err) {
    if (!String(err?.message || '').includes('Redirecting')) {
      showMsg('dashboardAlert', 'Unable to load dashboard statistics from Firestore.', 'danger');
    }
  }
}

// ---------------------------------------------------------------------------
// TAB 1: STUDENT RESULT ACCESS HISTORY (STRICT READ-ONLY)
// ---------------------------------------------------------------------------
async function loadAccessHistory() {
  const tbody = document.getElementById('accessLogsTbody');
  tbody.innerHTML = '';
  const loadingTr = el('tr');
  const loadingTd = el('td', '', 'Loading access history...');
  loadingTd.colSpan = 6;
  loadingTr.appendChild(loadingTd);
  tbody.appendChild(loadingTr);

  try {
    const res = await apiFetch('/api/admin/access-logs', { headers: { Accept: 'application/json' } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to load access history.');

    allLogs = (data.logs || []).map((row) => {
      const dt = toDateObj(row.accessedAt);
      return {
        id: row.id,
        roll: row.roll || '—',
        studentName: row.studentName || '—',
        resultChanged: Boolean(row.resultChanged),
        resultType: row.resultType || 'PREVIOUS',
        resultStatus: row.resultStatus || 'NOT_AVAILABLE',
        accessedAt: dt,
        isoDay: isoDay(dt),
      };
    });

    applyLogFilters();
  } catch (err) {
    tbody.innerHTML = '';
    const errRow = el('tr');
    const errTd = el('td', 'status-text danger', err.message || 'Unable to load access history.');
    errTd.colSpan = 6;
    errRow.appendChild(errTd);
    tbody.appendChild(errRow);
  }
}

function applyLogFilters() {
  const rollQuery = (document.getElementById('filterRoll').value || '').trim();
  const dateFilter = document.getElementById('filterDate').value || '';
  const statusFilter = document.getElementById('filterStatus').value || 'all';
  const sortOrder = document.getElementById('filterSort').value || 'desc';

  filteredLogs = allLogs.filter((item) => {
    if (rollQuery && !String(item.roll).includes(rollQuery)) return false;
    if (dateFilter && item.isoDay !== dateFilter) return false;
    if (statusFilter === 'changed' && !item.resultChanged) return false;
    if (statusFilter === 'unchanged' && item.resultChanged) return false;
    return true;
  });

  filteredLogs.sort((a, b) => {
    const ta = a.accessedAt ? a.accessedAt.getTime() : 0;
    const tb = b.accessedAt ? b.accessedAt.getTime() : 0;
    return sortOrder === 'asc' ? ta - tb : tb - ta;
  });

  currentPage = 1;
  renderLogsTable();
}

function renderLogsTable() {
  const tbody = document.getElementById('accessLogsTbody');
  const info = document.getElementById('paginationInfo');
  const btnPrev = document.getElementById('pagePrevBtn');
  const btnNext = document.getElementById('pageNextBtn');

  tbody.innerHTML = '';

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;

  if (filteredLogs.length === 0) {
    const tr = el('tr');
    const td = el('td', '', 'No result view logs match your current filters.');
    td.colSpan = 6;
    tr.appendChild(td);
    tbody.appendChild(tr);
    info.textContent = '0 records';
    btnPrev.disabled = true;
    btnNext.disabled = true;
    return;
  }

  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredLogs.slice(start, start + PAGE_SIZE);

  for (const row of pageItems) {
    const tr = el('tr');
    tr.appendChild(el('td', '', row.studentName));
    tr.appendChild(el('td', 'mono', row.roll));

    const statusTd = el('td', '');
    statusTd.appendChild(
      el('span', `status-text ${row.resultChanged ? 'changed' : 'unchanged'}`,
        row.resultChanged ? 'CHANGED' : 'NOT CHANGED'),
    );
    tr.appendChild(statusTd);

    const viewLabel = row.resultType === 'BOTH'
      ? 'Previous & Supplementary'
      : (row.resultType === 'SUPPLEMENTARY' ? 'Supplementary Marksheet' : 'Previous Marksheet');
    tr.appendChild(el('td', '', viewLabel));
    tr.appendChild(el('td', 'mono', fmtDate(row.accessedAt)));
    tr.appendChild(el('td', 'mono', fmtTime(row.accessedAt)));
    tbody.appendChild(tr);
  }

  info.textContent = `Showing ${start + 1}–${Math.min(start + PAGE_SIZE, filteredLogs.length)} of ${filteredLogs.length} · Page ${currentPage} of ${totalPages}`;
  btnPrev.disabled = currentPage <= 1;
  btnNext.disabled = currentPage >= totalPages;
}

// ---------------------------------------------------------------------------
// TAB 2: EXCEL UPLOAD SYSTEM (Matching, Duplicate & Mismatch Detection)
// ---------------------------------------------------------------------------
function subjectsDiffer(prevSubjs = [], suppSubjs = []) {
  if (!Array.isArray(suppSubjs) || suppSubjs.length === 0) return false;
  const prevMap = new Map(prevSubjs.map((s) => [String(s.code), s]));
  for (const s of suppSubjs) {
    const p = prevMap.get(String(s.code));
    if (!p) return true;
    if ((hasRealVal(s.grade) && s.grade !== p.grade) ||
        (hasRealVal(s.marks) && s.marks !== p.marks) ||
        (hasRealVal(s.status) && s.status !== p.status)) {
      return true;
    }
  }
  return false;
}

function buildMergedPreview() {
  hideMsg('uploadAlert');
  const prevMap = new Map();
  const suppMap = new Map();
  const dupSet = new Set();

  if (prevDataset) {
    (prevDataset.summary?.duplicateRolls || []).forEach((r) => dupSet.add(r));
    for (const r of prevDataset.records || []) {
      if (r.roll && !prevMap.has(r.roll)) prevMap.set(r.roll, r);
    }
  }

  if (suppDataset) {
    (suppDataset.summary?.duplicateRolls || []).forEach((r) => dupSet.add(r));
    for (const r of suppDataset.records || []) {
      if (r.roll && !suppMap.has(r.roll)) suppMap.set(r.roll, r);
    }
  }

  const allRolls = new Set([...prevMap.keys(), ...suppMap.keys()]);
  mergedPreview = [];

  for (const roll of Array.from(allRolls).sort((a, b) => Number(a) - Number(b))) {
    const p = prevMap.get(roll) || null;
    const s = suppMap.get(roll) || null;

    let dataMismatchFlag = false;
    let dataMismatchNote = '';

    if (p && s) {
      const regMismatch = hasRealVal(p.registration) && hasRealVal(s.registration) && p.registration !== s.registration;
      const nameMismatch = hasRealVal(p.name) && hasRealVal(s.name) && p.name.toLowerCase() !== s.name.toLowerCase();
      if (s.isOtherInstitution || regMismatch) {
        dataMismatchFlag = true;
        dataMismatchNote = s.isOtherInstitution
          ? `Supplementary row belongs to different institution: ${s.institution}.`
          : `Registration mismatch: Previous (${p.registration}) vs Supplementary (${s.registration}).`;
      } else if (nameMismatch) {
        dataMismatchFlag = true;
        dataMismatchNote = `Student name mismatch: Previous (${p.name}) vs Supplementary (${s.name}).`;
      }
    } else if (s && s.isOtherInstitution) {
      dataMismatchFlag = true;
      dataMismatchNote = `Record belongs to another institution: ${s.institution}.`;
    }

    const validRoll = /^\d{5,10}$/.test(roll);
    const resolvedGroup = hasRealVal(p?.group) ? p.group : (hasRealVal(s?.group) ? s.group : '');
    const dupSubjCodes = Array.from(new Set([...(p?.duplicateSubjectCodes || []), ...(s?.duplicateSubjectCodes || [])]));
    const actualPrevSubjs = Array.isArray(p?.subjects) ? p.subjects : [];
    const actualSuppSubjs = Array.isArray(s?.subjects) ? s.subjects : [];

    const missingFields = [];
    if (!validRoll) missingFields.push('Invalid roll');
    if (!(p?.name || s?.name)) missingFields.push('Name');
    if (!(p?.board || s?.board)) missingFields.push('Board');
    if (!resolvedGroup) missingFields.push('Group');
    if (actualPrevSubjs.length === 0 && actualSuppSubjs.length === 0) missingFields.push('Subjects');

    let resultChanged = false;
    if (p && s && !dataMismatchFlag) {
      const gpaChanged = hasRealVal(s.gpa) && s.gpa !== p.gpa;
      const statusChanged = s.resultStatus && s.resultStatus !== p.resultStatus;
      const totalChanged = hasRealVal(s.calculatedTotalMarks) && hasRealVal(p.calculatedTotalMarks) && s.calculatedTotalMarks !== p.calculatedTotalMarks;
      resultChanged = gpaChanged || statusChanged || totalChanged || subjectsDiffer(actualPrevSubjs, actualSuppSubjs);
    } else if (!p && s && !dataMismatchFlag) {
      resultChanged = true;
    }

    mergedPreview.push({
      roll,
      name: (p?.name || s?.name || '').slice(0, 140),
      registration: (p?.registration || s?.registration || '').slice(0, 30),
      board: (p?.board || s?.board || 'Chattogram').slice(0, 60),
      institution: (p?.institution || s?.institution || "Cox's Bazar City College, Cox's Bazar").slice(0, 180),
      eiin: (p?.eiin || s?.eiin || '').slice(0, 20),
      group: resolvedGroup.slice(0, 40),
      fatherName: (p?.fatherName || s?.fatherName || '').slice(0, 140),
      motherName: (p?.motherName || s?.motherName || '').slice(0, 140),
      session: (p?.session || s?.session || '').slice(0, 30),
      candidateType: (p?.candidateType || s?.candidateType || '').slice(0, 40),
      hasPrevious: Boolean(p),
      hasSupplementary: Boolean(s),
      previous: p,
      supplementary: s,
      resultChanged,
      resultStatus: (s && !dataMismatchFlag ? s.resultStatus : (p?.resultStatus || 'NOT_AVAILABLE')),
      dataMismatchFlag,
      dataMismatchNote,
      isDuplicate: dupSet.has(roll),
      duplicateSubjectCodes: dupSubjCodes,
      missingFields,
    });
  }

  renderUploadPreview();
}

function renderUploadPreview() {
  const wrap = document.getElementById('uploadPreviewWrap');
  const summaryEl = document.getElementById('previewSummary');
  const tbody = document.getElementById('previewTbody');
  const publishBtn = document.getElementById('publishDatasetBtn');

  if (mergedPreview.length === 0) {
    wrap.classList.add('hidden');
    publishBtn.disabled = true;
    return;
  }

  wrap.classList.remove('hidden');

  const changedCount = mergedPreview.filter((r) => r.resultChanged && !r.dataMismatchFlag).length;
  const unchangedCount = mergedPreview.filter((r) => !r.resultChanged && !r.dataMismatchFlag).length;
  const mismatchCount = mergedPreview.filter((r) => r.dataMismatchFlag).length;
  const dupCount = mergedPreview.filter((r) => r.isDuplicate).length;
  const missingCount = mergedPreview.filter((r) => r.missingFields.length > 0).length;
  const dupSubjCount = mergedPreview.filter((r) => r.duplicateSubjectCodes.length > 0).length;

  summaryEl.textContent = `Total: ${mergedPreview.length} · Changed: ${changedCount} · Unchanged: ${unchangedCount} · Mismatches: ${mismatchCount} · Duplicates: ${dupCount} · Missing info: ${missingCount}${dupSubjCount ? ` · Dup Subject Codes: ${dupSubjCount}` : ''}`;

  const rowsToShow = mergedPreview.filter((r) => {
    if (previewFilter === 'changed') return r.resultChanged && !r.dataMismatchFlag;
    if (previewFilter === 'unchanged') return !r.resultChanged && !r.dataMismatchFlag;
    if (previewFilter === 'mismatch') return r.dataMismatchFlag;
    if (previewFilter === 'issues') return r.isDuplicate || r.missingFields.length > 0 || r.duplicateSubjectCodes.length > 0;
    return true;
  }).slice(0, 120);

  tbody.innerHTML = '';
  for (const r of rowsToShow) {
    const tr = el('tr');
    tr.appendChild(el('td', 'mono', r.roll));
    tr.appendChild(el('td', '', r.name || '—'));

    const groupTd = el('td', '');
    if (hasRealVal(r.group)) {
      groupTd.textContent = r.group;
    } else {
      const sel = document.createElement('select');
      sel.className = 'form-input';
      sel.style.height = '30px';
      sel.style.fontSize = '0.78rem';
      sel.setAttribute('aria-label', `Select group for roll ${r.roll}`);
      const placeholderOpt = el('option', '', 'Select Group...');
      placeholderOpt.value = '';
      sel.appendChild(placeholderOpt);
      for (const g of ['Science', 'Business Studies', 'Humanities']) {
        const opt = el('option', '', g);
        opt.value = g;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        r.group = sel.value;
        r.missingFields = r.missingFields.filter((f) => f !== 'Group');
        if (!sel.value) r.missingFields.push('Group');
        renderUploadPreview();
      });
      groupTd.appendChild(sel);
    }
    tr.appendChild(groupTd);

    const prevCount = r.previous?.subjects?.length || 0;
    const suppCount = r.supplementary?.subjects?.length || 0;
    const subjLabel = suppCount > 0 ? `${prevCount} / ${suppCount}` : String(prevCount);
    tr.appendChild(el('td', 'mono', subjLabel));

    tr.appendChild(el('td', 'mono', r.previous?.gpa || '—'));
    tr.appendChild(el('td', 'mono', r.supplementary?.gpa || '—'));

    const statusTd = el('td', '');
    if (r.dataMismatchFlag) {
      statusTd.appendChild(el('span', 'status-text warning', 'MISMATCH'));
    } else if (r.missingFields.length > 0) {
      statusTd.appendChild(el('span', 'status-text danger', 'MISSING INFO'));
    } else if (r.duplicateSubjectCodes.length > 0) {
      statusTd.appendChild(el('span', 'status-text warning', 'DUP SUBJ CODE'));
    } else if (r.isDuplicate) {
      statusTd.appendChild(el('span', 'status-text warning', 'DUPLICATE'));
    } else if (r.resultChanged) {
      statusTd.appendChild(el('span', 'status-text changed', 'CHANGED'));
    } else {
      statusTd.appendChild(el('span', 'status-text unchanged', 'NOT CHANGED'));
    }
    tr.appendChild(statusTd);

    const noteParts = [];
    if (r.dataMismatchNote) noteParts.push(r.dataMismatchNote);
    if (r.missingFields.length) noteParts.push(`Missing: ${r.missingFields.join(', ')}`);
    if (r.duplicateSubjectCodes.length) noteParts.push(`Dup codes: ${r.duplicateSubjectCodes.join(', ')}`);
    if (r.isDuplicate) noteParts.push('Duplicate roll in file');
    tr.appendChild(el('td', '', noteParts.length ? noteParts.join(' · ') : 'Ready'));
    tbody.appendChild(tr);
  }

  const validCount = mergedPreview.filter((r) => /^\d{5,10}$/.test(r.roll) && r.name && r.board && hasRealVal(r.group)).length;
  publishBtn.disabled = validCount === 0;
}

async function uploadFileForParse(file, target) {
  hideMsg('uploadAlert');
  const statusEl = document.getElementById(target === 'previous' ? 'prevUploadStatus' : 'suppUploadStatus');
  statusEl.textContent = 'Parsing file...';

  try {
    const formData = new FormData();
    formData.append('file', file);

    const res = await apiFetch('/api/admin/parse-dataset', {
      method: 'POST',
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to parse spreadsheet.');

    if (target === 'previous') {
      prevDataset = data;
      statusEl.textContent = `Loaded ${data.summary.totalRows} rows (${data.fileName})`;
    } else {
      suppDataset = data;
      statusEl.textContent = `Loaded ${data.summary.totalRows} rows (${data.fileName})`;
    }
    buildMergedPreview();
  } catch (err) {
    statusEl.textContent = '';
    showMsg('uploadAlert', err.message || 'Could not parse uploaded file.', 'danger');
  }
}

async function loadBundledSupplementary() {
  hideMsg('uploadAlert');
  const statusEl = document.getElementById('suppUploadStatus');
  statusEl.textContent = 'Loading attached supplementary dataset...';

  try {
    const res = await apiFetch('/api/admin/load-bundled-supplementary', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not load attached dataset.');
    suppDataset = data;
    statusEl.textContent = `Loaded ${data.summary.totalRows} rows (${data.fileName}) · ${data.summary.otherInstitutionCount} institution mismatch(es) flagged`;
    buildMergedPreview();
  } catch (err) {
    statusEl.textContent = '';
    showMsg('uploadAlert', err.message || 'Failed to load attached dataset.', 'danger');
  }
}

async function loadBothBundledDatasets() {
  hideMsg('uploadAlert');
  const prevStatus = document.getElementById('prevUploadStatus');
  const suppStatus = document.getElementById('suppUploadStatus');
  const bothBtn = document.getElementById('loadBothBundledBtn');
  if (bothBtn) bothBtn.disabled = true;
  prevStatus.textContent = 'Loading attached previous HSC 2026 dataset...';
  suppStatus.textContent = 'Loading attached supplementary HSC 2026 dataset...';

  try {
    const [prevRes, suppRes] = await Promise.all([
      apiFetch('/api/admin/load-bundled-previous', { method: 'POST' }),
      apiFetch('/api/admin/load-bundled-supplementary', { method: 'POST' }),
    ]);

    const [prevData, suppData] = await Promise.all([prevRes.json(), suppRes.json()]);
    if (!prevRes.ok) throw new Error(prevData.error || 'Could not load attached previous dataset.');
    if (!suppRes.ok) throw new Error(suppData.error || 'Could not load attached supplementary dataset.');

    prevDataset = prevData;
    suppDataset = suppData;
    prevStatus.textContent = `Loaded ${prevData.summary.totalRows} rows (${prevData.fileName})`;
    suppStatus.textContent = `Loaded ${suppData.summary.totalRows} rows (${suppData.fileName}) · ${suppData.summary.otherInstitutionCount} institution mismatch(es) flagged`;
    buildMergedPreview();
    showMsg(
      'uploadAlert',
      `Matched ${prevData.summary.totalRows} previous records with ${suppData.summary.totalRows} supplementary records. Review mismatches and click "Review & Publish to Firestore" to save permanently.`,
      'success',
    );
  } catch (err) {
    prevStatus.textContent = '';
    suppStatus.textContent = '';
    showMsg('uploadAlert', err.message || 'Failed to load attached HSC 2026 datasets.', 'danger');
  } finally {
    if (bothBtn) bothBtn.disabled = false;
  }
}

function buildFlattenedPublishRecord(r) {
  const payload = {
    roll: r.roll,
    name: r.name,
    board: r.board || 'Chattogram',
    group: r.group,
    registration: r.registration,
    institution: r.institution,
    eiin: r.eiin,
    fatherName: r.fatherName,
    motherName: r.motherName,
    session: r.session,
    candidateType: r.candidateType,
    hasPrevious: Boolean(r.hasPrevious),
    hasSupplementary: Boolean(r.hasSupplementary),
    resultChanged: Boolean(r.resultChanged),
    resultStatus: ['PASSED', 'FAILED', 'ABSENT', 'WITHHELD', 'NOT_AVAILABLE'].includes(r.resultStatus)
      ? r.resultStatus
      : 'NOT_AVAILABLE',
    dataMismatchFlag: Boolean(r.dataMismatchFlag),
    dataMismatchNote: r.dataMismatchNote || '',
    isDuplicate: Boolean(r.isDuplicate),
  };

  if (r.previous) {
    payload.previousYear = r.previous.year;
    payload.previousExamName = r.previous.examName;
    payload.previousGPA = r.previous.gpa;
    payload.previousLetterGrade = r.previous.letterGrade;
    payload.previousTotalMarks = r.previous.calculatedTotalMarks;
    payload.previousOfficialTotalMarks = r.previous.officialTotalMarks;
    payload.previousResultStatus = r.previous.resultStatus;
    payload.previousFourthSubject = r.previous.fourthSubject;
    payload.previousCollectionDate = r.previous.collectionDate;
    payload.previousVerificationStatus = r.previous.verificationStatus;
    if (Array.isArray(r.previous.subjects)) {
      payload.previousSubjects = r.previous.subjects.slice(0, 20);
    }
  }

  if (r.supplementary) {
    payload.supplementaryYear = r.supplementary.year;
    payload.supplementaryExamName = r.supplementary.examName;
    payload.supplementaryInstitution = r.supplementary.institution;
    payload.supplementaryRegistration = r.supplementary.registration;
    payload.supplementaryName = r.supplementary.name;
    payload.latestGPA = r.supplementary.gpa;
    payload.supplementaryLetterGrade = r.supplementary.letterGrade;
    payload.supplementaryTotalMarks = r.supplementary.calculatedTotalMarks;
    payload.supplementaryOfficialTotalMarks = r.supplementary.officialTotalMarks;
    payload.supplementaryResultStatus = r.supplementary.resultStatus;
    payload.supplementaryFourthSubject = r.supplementary.fourthSubject;
    payload.supplementaryCollectionDate = r.supplementary.collectionDate;
    payload.supplementaryVerificationStatus = r.supplementary.verificationStatus;
    if (Array.isArray(r.supplementary.subjects)) {
      const prevMap = new Map((r.previous?.subjects || []).map((ps) => [String(ps.code), ps]));
      payload.supplementarySubjects = r.supplementary.subjects.slice(0, 20).map((ss) => {
        const ps = prevMap.get(String(ss.code));
        const item = { ...ss };
        if (ps?.grade) item.previousGrade = ps.grade;
        if (ss.grade) item.updatedGrade = ss.grade;
        return item;
      });
    }
  }

  return payload;
}

function openOverwriteModal() {
  const validRows = mergedPreview.filter((r) => /^\d{5,10}$/.test(r.roll) && r.name && r.board && hasRealVal(r.group));
  const mismatchCount = validRows.filter((r) => r.dataMismatchFlag).length;
  document.getElementById('modalSummaryText').textContent =
    `You are about to publish ${validRows.length} validated student records to Firestore (${mismatchCount} flagged for verification review). Existing records with matching HSC Roll Numbers will ONLY be overwritten if you confirm below.`;
  document.getElementById('confirmOverwriteCheckbox').checked = false;
  document.getElementById('modalConfirmPublishBtn').disabled = true;
  document.getElementById('overwriteModal').classList.remove('hidden');
}

function closeOverwriteModal() {
  document.getElementById('overwriteModal').classList.add('hidden');
}

async function commitPublishedDataset() {
  const confirmed = document.getElementById('confirmOverwriteCheckbox').checked;
  if (!confirmed) return;

  const validRows = mergedPreview.filter((r) => /^\d{5,10}$/.test(r.roll) && r.name && r.board && hasRealVal(r.group));
  const publishBtn = document.getElementById('modalConfirmPublishBtn');
  const progressWrap = document.getElementById('publishProgressWrap');
  const progressFill = document.getElementById('publishProgressFill');
  const progressLabel = document.getElementById('publishProgressLabel');

  publishBtn.disabled = true;
  closeOverwriteModal();
  progressWrap.classList.remove('hidden');
  progressFill.style.width = '35%';
  progressLabel.textContent = `Publishing ${validRows.length} validated student records to Firestore...`;
  hideMsg('uploadAlert');

  try {
    const datasetLabel = [prevDataset?.fileName, suppDataset?.fileName].filter(Boolean).join(' + ') || 'Excel Import';
    const res = await apiFetch('/api/admin/publish-dataset', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        records: validRows.map(buildFlattenedPublishRecord),
        datasetLabel,
        overwriteConfirmed: true,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Publishing failed. Please verify administrator permissions and try again.');
    }

    progressFill.style.width = '100%';
    progressLabel.textContent = `Published ${data.written} records (100%)`;
    showMsg(
      'uploadAlert',
      `Successfully published ${data.written} student records to Firestore (${data.changedCount} changed, ${data.unchangedCount} unchanged, ${data.mismatchCount} mismatch flagged).`,
      'success',
    );
    await Promise.all([loadImportBatches(), loadDashboardStats()]);
  } catch (err) {
    progressFill.style.width = '0%';
    progressLabel.textContent = 'Publication failed.';
    showMsg('uploadAlert', err.message || 'Publishing failed. Verify your admin role and Firestore rules.', 'danger');
  }
}

async function loadImportBatches() {
  const tbody = document.getElementById('importHistoryTbody');
  tbody.innerHTML = '';
  try {
    const res = await apiFetch('/api/admin/import-batches', { headers: { Accept: 'application/json' } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not load import batch history.');

    const batches = data.batches || [];
    if (batches.length === 0) {
      const tr = el('tr');
      const td = el('td', '', 'No import batches recorded yet.');
      td.colSpan = 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const row of batches) {
      const dt = toDateObj(row.uploadedAt);
      const tr = el('tr');
      tr.appendChild(el('td', 'mono', dt ? `${fmtDate(dt)} ${fmtTime(dt)}` : '—'));
      tr.appendChild(el('td', '', row.datasetLabel || '—'));
      tr.appendChild(el('td', 'mono', String(row.totalRecords ?? 0)));
      tr.appendChild(el('td', 'mono', String(row.changedCount ?? 0)));
      tr.appendChild(el('td', 'mono', String(row.unchangedCount ?? 0)));
      tr.appendChild(el('td', 'mono', String(row.mismatchCount ?? 0)));
      tbody.appendChild(tr);
    }
  } catch {
    const tr = el('tr');
    const td = el('td', '', 'Could not load import batch history.');
    td.colSpan = 6;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }
}

// ---------------------------------------------------------------------------
// TAB 3: MONTHLY CLOUD BACKUPS & AUTHORIZED EXPORT
// ---------------------------------------------------------------------------
async function loadBackupHistory() {
  const tbody = document.getElementById('backupHistoryTbody');
  tbody.innerHTML = '';
  try {
    const res = await apiFetch('/api/admin/backups', { headers: { Accept: 'application/json' } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not load backup history.');

    const backups = data.backups || [];
    if (backups.length === 0) {
      const tr = el('tr');
      const td = el('td', '', 'No backup history recorded yet. Scheduled monthly backups run automatically once Cloud Functions are deployed.');
      td.colSpan = 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const row of backups) {
      const dt = toDateObj(row.backupDate);
      const tr = el('tr');
      tr.appendChild(el('td', 'mono', dt ? `${fmtDate(dt)} ${fmtTime(dt)}` : '—'));
      tr.appendChild(el('td', 'mono', String(row.totalRecords ?? 0)));
      const st = String(row.backupStatus || 'COMPLETED');
      const stTd = el('td', '');
      stTd.appendChild(el('span', `status-text ${st === 'COMPLETED' ? 'changed' : 'danger'}`, st));
      tr.appendChild(stTd);
      tr.appendChild(el('td', 'mono', row.format || 'JSON+CSV'));
      tr.appendChild(el('td', '', row.triggeredBy || 'SCHEDULED'));
      tr.appendChild(el('td', 'mono', row.storageLocation || '—'));
      tbody.appendChild(tr);
    }
  } catch {
    const tr = el('tr');
    const td = el('td', '', 'Could not load backup history.');
    td.colSpan = 6;
    tr.appendChild(td);
    tbody.appendChild(tr);
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function runAuthorizedSnapshotExport(format) {
  hideMsg('backupAlert');
  const btn = document.getElementById(format === 'csv' ? 'exportCsvBtn' : 'exportJsonBtn');
  btn.disabled = true;

  try {
    const res = await apiFetch(`/api/admin/export-backup?format=${encodeURIComponent(format)}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to export backup snapshot.');
    }

    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename="?([^";]+)"?/i);
    const filename = match ? match[1] : `cbcc-students-backup.${format}`;
    const blob = await res.blob();
    downloadBlob(blob, filename);

    showMsg('backupAlert', `Downloaded ${filename} and logged the backup record.`, 'success');
    setTimeout(() => { void loadBackupHistory(); }, 400);
  } catch (err) {
    showMsg('backupAlert', err.message || 'Failed to export backup snapshot.', 'danger');
  } finally {
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// Logout & Bootstrap
// ---------------------------------------------------------------------------
async function handleSignOut() {
  const btn = document.getElementById('signOutBtn');
  if (btn) btn.disabled = true;
  try {
    await fetch('/api/auth/admin-logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
  } finally {
    window.location.replace('/admin.html');
  }
}

async function bootDashboard() {
  try {
    const res = await apiFetch('/api/admin/me', { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      window.location.replace('/admin.html');
      return;
    }
    const data = await res.json();
    const user = data.user || {};
    const displayName = String(user.displayName || 'Sajon Dey').toUpperCase();
    const role = String(user.role || 'RESULT MONITORING ADMIN').toUpperCase();
    const userId = String(user.userId || 'CBCCHSC-SAJON-001');

    document.getElementById('welcomeHeading').textContent = `WELCOME, ${displayName}`;
    document.getElementById('adminRoleLabel').textContent = role;
    document.getElementById('adminUserIdLabel').textContent = userId;
  } catch {
    window.location.replace('/admin.html');
    return;
  }

  document.getElementById('signOutBtn').addEventListener('click', () => {
    void handleSignOut();
  });

  // Tabs
  document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  // Access log filters
  ['filterRoll', 'filterDate', 'filterStatus', 'filterSort'].forEach((id) => {
    document.getElementById(id).addEventListener('input', applyLogFilters);
    document.getElementById(id).addEventListener('change', applyLogFilters);
  });
  document.getElementById('refreshLogsBtn').addEventListener('click', () => {
    void Promise.all([loadDashboardStats(), loadAccessHistory()]);
  });
  document.getElementById('clearFiltersBtn').addEventListener('click', () => {
    document.getElementById('filterRoll').value = '';
    document.getElementById('filterDate').value = '';
    document.getElementById('filterStatus').value = 'all';
    document.getElementById('filterSort').value = 'desc';
    applyLogFilters();
  });
  document.getElementById('pagePrevBtn').addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage -= 1;
      renderLogsTable();
    }
  });
  document.getElementById('pageNextBtn').addEventListener('click', () => {
    const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
    if (currentPage < totalPages) {
      currentPage += 1;
      renderLogsTable();
    }
  });

  // Excel upload
  document.getElementById('prevFileInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) void uploadFileForParse(f, 'previous');
  });
  document.getElementById('suppFileInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) void uploadFileForParse(f, 'supplementary');
  });
  document.getElementById('loadBothBundledBtn')?.addEventListener('click', () => {
    void loadBothBundledDatasets();
  });
  document.getElementById('loadBundledBtn')?.addEventListener('click', () => {
    void loadBundledSupplementary();
  });
  document.getElementById('previewFilterSelect').addEventListener('change', (e) => {
    previewFilter = e.target.value;
    renderUploadPreview();
  });
  document.getElementById('publishDatasetBtn').addEventListener('click', openOverwriteModal);
  document.getElementById('modalCancelBtn').addEventListener('click', closeOverwriteModal);
  document.getElementById('confirmOverwriteCheckbox').addEventListener('change', (e) => {
    document.getElementById('modalConfirmPublishBtn').disabled = !e.target.checked;
  });
  document.getElementById('modalConfirmPublishBtn').addEventListener('click', () => {
    void commitPublishedDataset();
  });

  // Backups
  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    void runAuthorizedSnapshotExport('json');
  });
  document.getElementById('exportCsvBtn').addEventListener('click', () => {
    void runAuthorizedSnapshotExport('csv');
  });

  await Promise.all([loadDashboardStats(), loadAccessHistory()]);
}

document.addEventListener('DOMContentLoaded', () => {
  void bootDashboard();
});
