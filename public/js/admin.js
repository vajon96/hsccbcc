/**
 * Cox's Bazar City College — Admin Monitoring Dashboard (READ-ONLY for Results)
 * Pure Vanilla JavaScript (Zero Frameworks)
 *
 * Modules:
 * 1. Firebase Auth Login (Email/Password & Admin User ID CBCCHSC-SAJON-001)
 * 2. Student Result Access History (KPIs, search, date/status filters, sort, pagination)
 * 3. Excel Upload System (.xlsx/.xls/.csv/.tsv) with matching, duplicate/mismatch detection,
 *    and explicit overwrite confirmation before writing to Firestore.
 * 4. Monthly Cloud Backups history + authorized JSON/CSV snapshot download.
 */
import {
  initFirebase,
  handleFirestoreError,
  OperationType,
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  orderBy,
  limit,
  writeBatch,
  setDoc,
  serverTimestamp,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from './firebase-client.js';

const ADMIN_BOOTSTRAP_EMAIL = 'sajondey102@gmail.com';
const ADMIN_ID_ALIAS = 'CBCCHSC-SAJON-001';
const PAGE_SIZE = 15;

let fb = null;
let currentUser = null;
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

async function verifyIsAuthorizedAdmin(user) {
  if (!user || !user.emailVerified || !user.email) return false;
  if (user.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL) return true;
  try {
    const snap = await getDoc(doc(fb.db, 'admins', user.uid));
    return snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `admins/${user.uid}`);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Tab Navigation
// ---------------------------------------------------------------------------
function switchTab(tabId) {
  document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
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
// TAB 1: STUDENT RESULT ACCESS HISTORY (STRICT READ-ONLY)
// ---------------------------------------------------------------------------
async function loadAccessHistory() {
  const tbody = document.getElementById('accessLogsTbody');
  tbody.innerHTML = '';
  const tr = el('tr');
  const td = el('td', '', 'Loading access history...');
  td.colSpan = 6;
  tr.appendChild(td);
  tbody.appendChild(tr);

  try {
    const q = query(
      collection(fb.db, 'resultAccessLogs'),
      orderBy('accessedAt', 'desc'),
      limit(500),
    );
    const snap = await getDocs(q);
    allLogs = snap.docs.map((d) => {
      const data = d.data();
      const dt = toDateObj(data.accessedAt);
      return {
        id: d.id,
        roll: data.roll || '—',
        studentName: data.studentName || '—',
        resultChanged: Boolean(data.resultChanged),
        resultType: data.resultType || 'PREVIOUS',
        resultStatus: data.resultStatus || 'NOT_AVAILABLE',
        accessedAt: dt,
        isoDay: isoDay(dt),
      };
    });

    updateAccessKpis(allLogs);
    applyLogFilters();
  } catch (err) {
    tbody.innerHTML = '';
    const errRow = el('tr');
    const errTd = el('td', 'status-text danger', 'Unable to load access history. Verify administrator permissions and Firestore rules.');
    errTd.colSpan = 6;
    errRow.appendChild(errTd);
    tbody.appendChild(errRow);
    handleFirestoreError(err, OperationType.LIST, 'resultAccessLogs');
  }
}

function updateAccessKpis(logs) {
  const total = logs.length;
  const uniqueRolls = new Set(logs.map((l) => l.roll)).size;
  const changed = logs.filter((l) => l.resultChanged).length;
  const unchanged = logs.filter((l) => !l.resultChanged).length;
  const prevViews = logs.filter((l) => l.resultType === 'PREVIOUS' || l.resultType === 'BOTH').length;
  const suppViews = logs.filter((l) => l.resultType === 'SUPPLEMENTARY' || l.resultType === 'BOTH').length;

  document.getElementById('kpiTotalSearches').textContent = String(total);
  document.getElementById('kpiUniqueRolls').textContent = String(uniqueRolls);
  document.getElementById('kpiChangedViewed').textContent = String(changed);
  document.getElementById('kpiUnchangedViewed').textContent = String(unchanged);
  document.getElementById('kpiPrevViews').textContent = String(prevViews);
  document.getElementById('kpiSuppViews').textContent = String(suppViews);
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
const EMPTY_PLACEHOLDER_RE = /^(-+|—+|–+|n\/a|na|null|undefined|not[_\s]?taken|none)$/i;

function hasRealVal(v) {
  if (v === undefined || v === null) return false;
  const s = String(v).trim();
  return s.length > 0 && !EMPTY_PLACEHOLDER_RE.test(s);
}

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
    prevDataset.summary.duplicateRolls.forEach((r) => dupSet.add(r));
    for (const r of prevDataset.records) {
      if (r.roll && !prevMap.has(r.roll)) prevMap.set(r.roll, r);
    }
  }

  if (suppDataset) {
    suppDataset.summary.duplicateRolls.forEach((r) => dupSet.add(r));
    for (const r of suppDataset.records) {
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
      // Supplementary-only upload before previous sheet is imported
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

    // Inline group mapping dropdown if Group is missing (never guess automatically)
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
    const token = await currentUser.getIdToken();
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch('/api/admin/parse-dataset', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const data = await res.json();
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
    const token = await currentUser.getIdToken();
    const res = await fetch('/api/admin/load-bundled-supplementary', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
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
    const token = await currentUser.getIdToken();
    const headers = { Authorization: `Bearer ${token}` };
    const [prevRes, suppRes] = await Promise.all([
      fetch('/api/admin/load-bundled-previous', { method: 'POST', headers }),
      fetch('/api/admin/load-bundled-supplementary', { method: 'POST', headers }),
    ]);

    const [prevData, suppData] = await Promise.all([prevRes.json(), suppRes.json()]);
    if (!prevRes.ok) throw new Error(prevData.error || 'Could not load attached previous dataset.');
    if (!suppRes.ok) throw new Error(suppData.error || 'Could not load attached supplementary dataset.');

    prevDataset = prevData;
    suppDataset = suppData;
    prevStatus.textContent = `Loaded ${prevData.summary.totalRows} rows (${prevData.fileName})`;
    suppStatus.textContent = `Loaded ${suppData.summary.totalRows} rows (${suppData.fileName}) · ${suppData.summary.otherInstitutionCount} institution mismatch(es) flagged`;
    buildMergedPreview();
    showMsg('uploadAlert', `Matched ${prevData.summary.totalRows} previous records with ${suppData.summary.totalRows} supplementary records. Review mismatches and click "Review & Publish to Firestore" to save permanently.`, 'success');
  } catch (err) {
    prevStatus.textContent = '';
    suppStatus.textContent = '';
    showMsg('uploadAlert', err.message || 'Failed to load attached HSC 2026 datasets.', 'danger');
  } finally {
    if (bothBtn) bothBtn.disabled = false;
  }
}

function buildStudentDocPayload(r) {
  const payload = {
    roll: r.roll,
    name: r.name,
    board: r.board || 'Chattogram',
    group: r.group || 'N/A',
    hasPrevious: Boolean(r.hasPrevious),
    hasSupplementary: Boolean(r.hasSupplementary),
    resultChanged: Boolean(r.resultChanged),
    resultStatus: ['PASSED', 'FAILED', 'ABSENT', 'WITHHELD', 'NOT_AVAILABLE'].includes(r.resultStatus)
      ? r.resultStatus
      : 'NOT_AVAILABLE',
    dataMismatchFlag: Boolean(r.dataMismatchFlag),
    updatedAt: serverTimestamp(),
    updatedBy: currentUser.uid,
  };

  const optAssign = (key, val, maxLen = 180) => {
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      payload[key] = String(val).trim().slice(0, maxLen);
    }
  };

  optAssign('registration', r.registration, 30);
  optAssign('institution', r.institution, 180);
  optAssign('eiin', r.eiin, 20);
  optAssign('fatherName', r.fatherName, 140);
  optAssign('motherName', r.motherName, 140);
  optAssign('session', r.session, 30);
  optAssign('candidateType', r.candidateType, 40);
  optAssign('dataMismatchNote', r.dataMismatchNote, 300);

  if (r.previous) {
    optAssign('previousYear', r.previous.year, 10);
    optAssign('previousExamName', r.previous.examName, 100);
    optAssign('previousGPA', r.previous.gpa, 10);
    optAssign('previousLetterGrade', r.previous.letterGrade, 10);
    optAssign('previousTotalMarks', r.previous.calculatedTotalMarks, 20);
    optAssign('previousOfficialTotalMarks', r.previous.officialTotalMarks, 20);
    optAssign('previousResultStatus', r.previous.resultStatus, 30);
    optAssign('previousFourthSubject', r.previous.fourthSubject, 80);
    optAssign('previousCollectionDate', r.previous.collectionDate, 40);
    optAssign('previousVerificationStatus', r.previous.verificationStatus, 30);
    if (Array.isArray(r.previous.subjects)) {
      payload.previousSubjects = r.previous.subjects.slice(0, 20);
    }
  }

  if (r.supplementary) {
    optAssign('supplementaryYear', r.supplementary.year, 10);
    optAssign('supplementaryExamName', r.supplementary.examName, 100);
    optAssign('supplementaryInstitution', r.supplementary.institution, 180);
    optAssign('supplementaryRegistration', r.supplementary.registration, 30);
    optAssign('supplementaryName', r.supplementary.name, 140);
    optAssign('latestGPA', r.supplementary.gpa, 10);
    optAssign('supplementaryLetterGrade', r.supplementary.letterGrade, 10);
    optAssign('supplementaryTotalMarks', r.supplementary.calculatedTotalMarks, 20);
    optAssign('supplementaryOfficialTotalMarks', r.supplementary.officialTotalMarks, 20);
    optAssign('supplementaryResultStatus', r.supplementary.resultStatus, 30);
    optAssign('supplementaryFourthSubject', r.supplementary.fourthSubject, 80);
    optAssign('supplementaryCollectionDate', r.supplementary.collectionDate, 40);
    optAssign('supplementaryVerificationStatus', r.supplementary.verificationStatus, 30);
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
  hideMsg('uploadAlert');

  const CHUNK = 200;
  let written = 0;

  try {
    for (let i = 0; i < validRows.length; i += CHUNK) {
      const slice = validRows.slice(i, i + CHUNK);
      const batch = writeBatch(fb.db);
      for (const r of slice) {
        batch.set(doc(fb.db, 'students', r.roll), buildStudentDocPayload(r));
      }
      await batch.commit();
      written += slice.length;
      const pct = Math.round((written / validRows.length) * 100);
      progressFill.style.width = `${pct}%`;
      progressLabel.textContent = `Published ${written} of ${validRows.length} records (${pct}%)`;
    }

    const batchId = `imp_${Date.now()}`;
    const datasetLabel = [prevDataset?.fileName, suppDataset?.fileName].filter(Boolean).join(' + ') || 'Excel Import';
    await setDoc(doc(fb.db, 'importBatches', batchId), {
      uploadedAt: serverTimestamp(),
      uploadedBy: currentUser.uid,
      datasetLabel: datasetLabel.slice(0, 160),
      totalRecords: validRows.length,
      changedCount: validRows.filter((r) => r.resultChanged && !r.dataMismatchFlag).length,
      unchangedCount: validRows.filter((r) => !r.resultChanged && !r.dataMismatchFlag).length,
      duplicateCount: validRows.filter((r) => r.isDuplicate).length,
      mismatchCount: validRows.filter((r) => r.dataMismatchFlag).length,
      overwriteConfirmed: true,
    });

    showMsg('uploadAlert', `Successfully published ${written} student records to Firestore.`, 'success');
    await loadImportBatches();
  } catch (err) {
    showMsg('uploadAlert', 'Publishing failed. Verify your admin role and Firestore rules.', 'danger');
    handleFirestoreError(err, OperationType.WRITE, 'students');
  }
}

async function loadImportBatches() {
  const tbody = document.getElementById('importHistoryTbody');
  tbody.innerHTML = '';
  try {
    const q = query(collection(fb.db, 'importBatches'), orderBy('uploadedAt', 'desc'), limit(20));
    const snap = await getDocs(q);
    if (snap.empty) {
      const tr = el('tr');
      const td = el('td', '', 'No import batches recorded yet.');
      td.colSpan = 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    for (const d of snap.docs) {
      const data = d.data();
      const dt = toDateObj(data.uploadedAt);
      const tr = el('tr');
      tr.appendChild(el('td', 'mono', dt ? `${fmtDate(dt)} ${fmtTime(dt)}` : '—'));
      tr.appendChild(el('td', '', data.datasetLabel || '—'));
      tr.appendChild(el('td', 'mono', String(data.totalRecords ?? 0)));
      tr.appendChild(el('td', 'mono', String(data.changedCount ?? 0)));
      tr.appendChild(el('td', 'mono', String(data.unchangedCount ?? 0)));
      tr.appendChild(el('td', 'mono', String(data.mismatchCount ?? 0)));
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
    const q = query(collection(fb.db, 'systemBackups'), orderBy('backupDate', 'desc'), limit(30));
    const snap = await getDocs(q);
    if (snap.empty) {
      const tr = el('tr');
      const td = el('td', '', 'No backup history recorded yet. Scheduled monthly backups run automatically once Cloud Functions are deployed.');
      td.colSpan = 6;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    for (const d of snap.docs) {
      const data = d.data();
      const dt = toDateObj(data.backupDate);
      const tr = el('tr');
      tr.appendChild(el('td', 'mono', dt ? `${fmtDate(dt)} ${fmtTime(dt)}` : '—'));
      tr.appendChild(el('td', 'mono', String(data.totalRecords ?? 0)));
      const st = String(data.backupStatus || 'COMPLETED');
      const stTd = el('td', '');
      stTd.appendChild(el('span', `status-text ${st === 'COMPLETED' ? 'changed' : 'danger'}`, st));
      tr.appendChild(stTd);
      tr.appendChild(el('td', 'mono', data.format || 'JSON+CSV'));
      tr.appendChild(el('td', '', data.triggeredBy || 'SCHEDULED'));
      tr.appendChild(el('td', 'mono', data.storageLocation || '—'));
      tbody.appendChild(tr);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'systemBackups');
  }
}

function downloadBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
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
    const snap = await getDocs(query(collection(fb.db, 'students'), limit(5000)));
    const records = snap.docs.map((d) => {
      const data = d.data();
      return {
        ...data,
        updatedAt: data.updatedAt && typeof data.updatedAt.toDate === 'function'
          ? data.updatedAt.toDate().toISOString()
          : null,
      };
    });

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    if (format === 'json') {
      downloadBlob(
        JSON.stringify({ institution: "Cox's Bazar City College", exportedAt: new Date().toISOString(), totalRecords: records.length, records }, null, 2),
        `cbcc-students-backup-${stamp}.json`,
        'application/json; charset=utf-8',
      );
    } else {
      const cols = ['roll', 'name', 'registration', 'board', 'group', 'previousYear', 'previousGPA', 'hasSupplementary', 'supplementaryYear', 'latestGPA', 'resultChanged', 'resultStatus', 'dataMismatchFlag'];
      const esc = (v) => {
        const s = v === null || v === undefined ? '' : String(v);
        const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
        return `"${safe.replace(/"/g, '""')}"`;
      };
      const lines = [cols.join(',')];
      for (const r of records) lines.push(cols.map((c) => esc(r[c])).join(','));
      downloadBlob(lines.join('\n'), `cbcc-students-backup-${stamp}.csv`, 'text/csv; charset=utf-8');
    }

    const backupId = `bkp_manual_${Date.now()}`;
    await setDoc(doc(fb.db, 'systemBackups', backupId), {
      backupDate: serverTimestamp(),
      totalRecords: records.length,
      backupStatus: 'COMPLETED',
      storageLocation: `admin-local-download/cbcc-students-backup-${stamp}.${format}`,
      format: format.toUpperCase(),
      triggeredBy: 'MANUAL_ADMIN',
    });

    showMsg('backupAlert', `Exported ${records.length} student records as ${format.toUpperCase()} and logged the backup record.`, 'success');
    await loadBackupHistory();
  } catch (err) {
    showMsg('backupAlert', 'Failed to export backup snapshot.', 'danger');
    handleFirestoreError(err, OperationType.LIST, 'students');
  } finally {
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// Auth & Bootstrap
// ---------------------------------------------------------------------------
function showLoginView(message) {
  document.getElementById('adminLoginView').classList.remove('hidden');
  document.getElementById('adminDashboardView').classList.add('hidden');
  document.getElementById('signOutBtn').classList.add('hidden');
  if (message) showMsg('loginError', message, 'danger');
  else hideMsg('loginError');
}

function showDashboardView(user) {
  document.getElementById('adminLoginView').classList.add('hidden');
  document.getElementById('adminDashboardView').classList.remove('hidden');
  document.getElementById('signOutBtn').classList.remove('hidden');
  document.getElementById('adminIdentityLabel').textContent = user.email || user.uid;
}

async function bootAdmin() {
  fb = await initFirebase();

  onAuthStateChanged(fb.auth, async (user) => {
    if (!user) {
      currentUser = null;
      showLoginView();
      return;
    }

    const isAllowed = await verifyIsAuthorizedAdmin(user);
    if (!isAllowed) {
      await signOut(fb.auth);
      currentUser = null;
      showLoginView('This account is not authorized to access the Cox\'s Bazar City College Admin Panel.');
      return;
    }

    currentUser = user;
    showDashboardView(user);
    void loadAccessHistory();
  });

  // Email/Password or Admin User ID Sign-In (CBCCHSC-SAJON-001 resolves to the bootstrap admin email)
  document.getElementById('emailLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    hideMsg('loginError');
    const rawId = (document.getElementById('adminEmailInput').value || '').trim();
    const password = document.getElementById('adminPasswordInput').value || '';
    if (!rawId || !password) {
      showMsg('loginError', 'Please enter your Admin User ID (CBCCHSC-SAJON-001) or email and password.', 'danger');
      return;
    }
    const resolvedEmail = rawId.toUpperCase() === ADMIN_ID_ALIAS ? ADMIN_BOOTSTRAP_EMAIL : rawId;
    try {
      await signInWithEmailAndPassword(fb.auth, resolvedEmail, password);
    } catch (err) {
      const code = err && err.code ? String(err.code) : '';
      if (code === 'auth/operation-not-allowed') {
        showMsg('loginError', 'Email/Password sign-in is not enabled yet in Firebase Authentication.', 'danger');
      } else if (code === 'auth/invalid-email') {
        showMsg('loginError', 'Enter a valid administrator email or Admin User ID (CBCCHSC-SAJON-001).', 'danger');
      } else {
        showMsg('loginError', 'Invalid Admin User ID/email or password. Make sure the administrator account is created in Firebase Authentication with a verified email.', 'danger');
      }
    }
  });

  document.getElementById('signOutBtn').addEventListener('click', () => signOut(fb.auth));

  // Tabs
  document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  // Access log filters
  ['filterRoll', 'filterDate', 'filterStatus', 'filterSort'].forEach((id) => {
    document.getElementById(id).addEventListener('input', applyLogFilters);
    document.getElementById(id).addEventListener('change', applyLogFilters);
  });
  document.getElementById('refreshLogsBtn').addEventListener('click', () => loadAccessHistory());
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
  const loadBothBtn = document.getElementById('loadBothBundledBtn');
  if (loadBothBtn) loadBothBtn.addEventListener('click', () => loadBothBundledDatasets());
  document.getElementById('loadBundledBtn').addEventListener('click', () => loadBundledSupplementary());
  document.getElementById('previewFilterSelect').addEventListener('change', (e) => {
    previewFilter = e.target.value;
    renderUploadPreview();
  });
  document.getElementById('publishDatasetBtn').addEventListener('click', openOverwriteModal);
  document.getElementById('modalCancelBtn').addEventListener('click', closeOverwriteModal);
  document.getElementById('confirmOverwriteCheckbox').addEventListener('change', (e) => {
    document.getElementById('modalConfirmPublishBtn').disabled = !e.target.checked;
  });
  document.getElementById('modalConfirmPublishBtn').addEventListener('click', () => commitPublishedDataset());

  // Backups
  document.getElementById('exportJsonBtn').addEventListener('click', () => runAuthorizedSnapshotExport('json'));
  document.getElementById('exportCsvBtn').addEventListener('click', () => runAuthorizedSnapshotExport('csv'));
}

document.addEventListener('DOMContentLoaded', () => {
  void bootAdmin();
});
