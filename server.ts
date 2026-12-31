import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import multer from 'multer';
import * as XLSX from 'xlsx';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ADMIN_BOOTSTRAP_EMAIL = (process.env.ADMIN_BOOTSTRAP_EMAIL || 'sajondey102@gmail.com').toLowerCase();

interface FirebaseConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  messagingSenderId: string;
}

function loadFirebaseConfig(): FirebaseConfig {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = fs.readFileSync(cfgPath, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseConfig;
  return {
    ...parsed,
    projectId: process.env.FIREBASE_PROJECT_ID || parsed.projectId,
    firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || parsed.firestoreDatabaseId,
  };
}

const firebaseConfig = loadFirebaseConfig();
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents`;

const SUBJECT_DEFS = [
  { key: 'BANGLA (101)', name: 'Bangla', nameBn: 'বাংলা', code: '101' },
  { key: 'ENGLISH (107)', name: 'English', nameBn: 'ইংরেজি', code: '107' },
  { key: 'ECONOMICS (109)', name: 'Economics', nameBn: 'অর্থনীতি', code: '109' },
  { key: 'SOCIOLOGY (117)', name: 'Sociology', nameBn: 'সমাজবিজ্ঞান', code: '117' },
  { key: 'LOGIC (121)', name: 'Logic', nameBn: 'যুক্তিবিদ্যা', code: '121' },
  { key: 'GEOGRAPHY (125)', name: 'Geography', nameBn: 'ভূগোল', code: '125' },
  { key: 'STATISTICS (129)', name: 'Statistics', nameBn: 'পরিসংখ্যান', code: '129' },
  { key: 'PHYSICS (174)', name: 'Physics', nameBn: 'পদার্থবিজ্ঞান', code: '174' },
  { key: 'CHEMISTRY (176)', name: 'Chemistry', nameBn: 'রসায়ন', code: '176' },
  { key: 'BIOLOGY (178)', name: 'Biology', nameBn: 'জীববিজ্ঞান', code: '178' },
  { key: 'ACCOUNTING (253)', name: 'Accounting', nameBn: 'হিসাববিজ্ঞান', code: '253' },
  { key: 'HIGHER MATHEMATICS (265)', name: 'Higher Mathematics', nameBn: 'উচ্চতর গণিত', code: '265' },
  { key: 'ISLAMIC HISTORY & CULTURE (267)', name: 'Islamic History & Culture', nameBn: 'ইসলামের ইতিহাস ও সংস্কৃতি', code: '267' },
  { key: 'CIVICS & GOOD GOVERNCE (269)', name: 'Civics & Good Governance', nameBn: 'পৌরনীতি ও সুশাসন', code: '269' },
  { key: 'SOCIAL WORK (271)', name: 'Social Work', nameBn: 'সমাজকর্ম', code: '271' },
  { key: 'INFORMATION & COMMUNICATION TECHNOLOGY (275)', name: 'Information & Communication Technology', nameBn: 'তথ্য ও যোগাযোগ প্রযুক্তি (ICT)', code: '275' },
  { key: 'BUSINESS ORGANIZATION & MANAGEMENT (277)', name: 'Business Organization & Management', nameBn: 'ব্যবসায় সংগঠন ও ব্যবস্থাপনা', code: '277' },
  { key: 'PRODUCTION MANAGEMENT & MARKETING (286)', name: 'Production Management & Marketing', nameBn: 'উৎপাদন ব্যবস্থাপনা ও বিপণন', code: '286' },
  { key: 'FINANCE, BANKING & INSURANCE (292)', name: 'Finance, Banking & Insurance', nameBn: 'ফিন্যান্স, ব্যাংকিং ও বিমা', code: '292' },
  { key: 'HISTORY (304)', name: 'History', nameBn: 'ইতিহাস', code: '304' },
];

const SUBJECT_BY_CODE = new Map(SUBJECT_DEFS.map((d) => [d.code, d]));

// ---------------------------------------------------------------------------
// Firestore REST Value Decoding Helpers
// ---------------------------------------------------------------------------
function decodeFsValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Record<string, unknown>[] }).values || [];
    return arr.map((item) => decodeFsValue(item));
  }
  if ('mapValue' in val) {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> }).fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFsValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFsDocument(doc: { name?: string; fields?: Record<string, Record<string, unknown>> }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (doc.fields) {
    for (const [k, v] of Object.entries(doc.fields)) {
      out[k] = decodeFsValue(v);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Security & Validation Helpers
// ---------------------------------------------------------------------------
const ROLL_REGEX = /^\d{5,10}$/;
const recentLogDedup = new Map<string, number>();

const PLACEHOLDER_REGEX = /^(-+|—+|–+|n\/a|na|null|undefined|not[_\s]?taken|none)$/i;

function cleanText(val: unknown, maxLen = 180): string {
  if (val === null || val === undefined) return '';
  const s = String(val).replace(/\s+/g, ' ').trim();
  if (!s || PLACEHOLDER_REGEX.test(s)) return '';
  return s.slice(0, maxLen);
}

function normalizeGroup(raw: string): string {
  const s = cleanText(raw, 60).toLowerCase();
  if (!s) return '';
  if (s.includes('science') || s.includes('বিজ্ঞান')) return 'Science';
  if (s.includes('business') || s.includes('commerce') || s.includes('ব্যবসায়') || s.includes('ব্যবসায়')) {
    return 'Business Studies';
  }
  if (s.includes('humanit') || s.includes('arts') || s.includes('মানবিক')) return 'Humanities';
  return cleanText(raw, 40);
}

function normalizeStatus(raw: string): 'PASSED' | 'FAILED' | 'ABSENT' | 'WITHHELD' | 'NOT_AVAILABLE' {
  const s = raw.toUpperCase().trim();
  if (s.includes('PASS')) return 'PASSED';
  if (s.includes('FAIL')) return 'FAILED';
  if (s.includes('ABS')) return 'ABSENT';
  if (s.includes('WITHHELD')) return 'WITHHELD';
  return 'NOT_AVAILABLE';
}

function isExpectedCollege(institution: string): boolean {
  if (!institution) return true;
  const low = institution.toLowerCase();
  return low.includes("cox's bazar city college") || low.includes('coxs bazar city college');
}

function isOptionalSubject(fourthSubjectRaw: string, code: string, name: string, nameBn: string): boolean {
  const f = cleanText(fourthSubjectRaw, 120).toLowerCase();
  if (!f) return false;
  if (code && f.includes(code)) return true;
  if (name && f.includes(name.toLowerCase())) return true;
  if (nameBn && f.includes(nameBn.toLowerCase())) return true;
  return false;
}

interface ParsedSubjectEntry {
  code: string;
  name: string;
  nameBn?: string;
  marks?: string;
  grade?: string;
  gp?: string;
  status?: string;
  isOptional?: boolean;
  previousGrade?: string;
  updatedGrade?: string;
}

function buildSubjectEntry(
  code: string,
  name: string,
  nameBn: string | undefined,
  marks: string,
  grade: string,
  gp: string,
  status: string,
  isOpt: boolean,
): ParsedSubjectEntry {
  const entry: ParsedSubjectEntry = { code, name };
  if (nameBn) entry.nameBn = nameBn;
  if (marks) entry.marks = marks;
  if (grade) entry.grade = grade;
  if (gp) entry.gp = gp;
  if (status) entry.status = status;
  if (isOpt) entry.isOptional = true;
  return entry;
}

function parseSubjectsFromRow(row: Record<string, unknown>, fourthSubjectRaw: string): {
  subjects: ParsedSubjectEntry[];
  duplicateCodes: string[];
} {
  const subjects: ParsedSubjectEntry[] = [];
  const seenCodes = new Set<string>();
  const duplicateCodes: string[] = [];

  const pushSubject = (entry: ParsedSubjectEntry) => {
    const key = entry.code || entry.name.toLowerCase();
    if (seenCodes.has(key)) {
      if (entry.code && !duplicateCodes.includes(entry.code)) {
        duplicateCodes.push(entry.code);
      }
      return;
    }
    seenCodes.add(key);
    subjects.push(entry);
  };

  // Strategy 1: Standard board TSV / Excel columns (`NAME (CODE) Marks|Grade|GP|Status|Code`)
  const usedCodes = new Set<string>();
  for (const [colKey] of Object.entries(row)) {
    const match = colKey.match(/^(.+?)\s*\((\d{3})\)\s*(?:Marks|Grade|GP|Status|Code)$/i);
    if (!match) continue;
    const rawPrefix = colKey.replace(/\s+(?:Marks|Grade|GP|Status|Code)$/i, '').trim();
    const rawName = match[1].trim();
    const fallbackCode = match[2];
    if (usedCodes.has(fallbackCode)) continue;
    usedCodes.add(fallbackCode);

    const statusRaw = String(row[`${rawPrefix} Status`] ?? '').trim().toUpperCase();
    if (statusRaw === 'NOT_TAKEN' || statusRaw === 'NOT TAKEN') {
      continue; // Explicitly untaken subject — never include!
    }

    const marks = cleanText(row[`${rawPrefix} Marks`], 16);
    const grade = cleanText(row[`${rawPrefix} Grade`], 14);
    const gp = cleanText(row[`${rawPrefix} GP`], 10);
    const status = cleanText(row[`${rawPrefix} Status`], 24);
    const code = cleanText(row[`${rawPrefix} Code`], 10) || fallbackCode;

    if (!marks && !grade && !gp && !status) {
      continue; // Empty / em-dash placeholder — never include!
    }

    const known = SUBJECT_BY_CODE.get(code) || SUBJECT_BY_CODE.get(fallbackCode);
    const cleanName = known ? known.name : rawName;
    const nameBn = known ? known.nameBn : undefined;
    const isOpt = isOptionalSubject(fourthSubjectRaw, code, cleanName, nameBn || '');

    pushSubject(buildSubjectEntry(code, cleanName, nameBn, marks, grade, gp, status, isOpt));
  }

  // Strategy 2: Simplified template (`Subject_1_Code`, `Subject_1_Name`, `Subject_1_Grade`, `Subject_1_Marks`, `Subject_1_Optional`)
  if (subjects.length === 0) {
    for (let i = 1; i <= 20; i += 1) {
      const name = cleanText(row[`Subject_${i}_Name`] ?? row[`Subject ${i} Name`] ?? row[`subject_${i}_name`], 80);
      const code = cleanText(row[`Subject_${i}_Code`] ?? row[`Subject ${i} Code`] ?? row[`subject_${i}_code`], 10);
      const marks = cleanText(row[`Subject_${i}_Marks`] ?? row[`Subject ${i} Marks`] ?? row[`subject_${i}_marks`], 16);
      const grade = cleanText(row[`Subject_${i}_Grade`] ?? row[`Subject ${i} Grade`] ?? row[`subject_${i}_grade`], 14);
      const gp = cleanText(row[`Subject_${i}_GP`] ?? row[`Subject ${i} GP`] ?? row[`subject_${i}_gp`], 10);
      const status = cleanText(row[`Subject_${i}_Status`] ?? row[`Subject ${i} Status`] ?? row[`subject_${i}_status`], 24);
      const optFlag = String(row[`Subject_${i}_Optional`] ?? row[`Subject ${i} Optional`] ?? '').trim().toLowerCase();

      if (!name && !code) continue;
      if (status.toUpperCase() === 'NOT_TAKEN' || (!marks && !grade && !gp && !status)) continue;

      const known = code ? SUBJECT_BY_CODE.get(code) : undefined;
      const finalName = name || (known ? known.name : `Subject ${code}`);
      const isOpt = optFlag === 'true' || optFlag === 'yes' || optFlag === '1' || isOptionalSubject(fourthSubjectRaw, code, finalName, known?.nameBn || '');
      pushSubject(buildSubjectEntry(code, finalName, known?.nameBn, marks, grade, gp, status, isOpt));
    }
  }

  return {
    subjects: subjects.slice(0, 20),
    duplicateCodes,
  };
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
  for (const c of candidates) {
    if (c in row && row[c] !== undefined && row[c] !== null && String(row[c]).trim() !== '') {
      return cleanText(row[c], 200);
    }
  }
  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.toLowerCase().trim(), v);
  }
  for (const c of candidates) {
    const val = lowerMap.get(c.toLowerCase().trim());
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return cleanText(val, 200);
    }
  }
  return '';
}

interface ParsedRowRecord {
  roll: string;
  name: string;
  registration: string;
  examName: string;
  year: string;
  board: string;
  institution: string;
  eiin: string;
  group: string;
  gpa: string;
  letterGrade: string;
  resultStatus: string;
  calculatedTotalMarks: string;
  officialTotalMarks: string;
  fourthSubject: string;
  collectionDate: string;
  verificationStatus: string;
  fatherName: string;
  motherName: string;
  session: string;
  candidateType: string;
  subjects: ParsedSubjectEntry[];
  duplicateSubjectCodes: string[];
  missingFields: string[];
  isOtherInstitution: boolean;
}

function parseRowsToRecords(rawRows: Record<string, unknown>[]) {
  const seenRolls = new Map<string, number>();
  const duplicates: string[] = [];
  const missingInfoRolls: Array<{ roll: string; missing: string[] }> = [];
  const duplicateSubjectRolls: Array<{ roll: string; codes: string[] }> = [];
  const missingSubjectRolls: string[] = [];
  const missingGroupRolls: string[] = [];
  const otherInstitutionRows: Array<{ roll: string; name: string; institution: string }> = [];
  const records: ParsedRowRecord[] = [];

  for (const row of rawRows) {
    const roll = getField(row, ['Roll Number', 'Roll', 'HSC Roll', 'HSC Roll Number', 'roll']).replace(/\D/g, '');
    if (!roll && !getField(row, ['Student Name', 'Name', 'name'])) {
      continue; // skip empty trailing lines
    }

    const name = getField(row, ['Student Name', 'Name', 'studentName', 'name']);
    const registration = getField(row, ['Registration Number', 'Registration', 'Reg No', 'registration']);
    const examName = getField(row, ['Examination Name', 'Exam Name', 'examName']);
    const year = getField(row, ['Examination Year', 'Year', 'Exam Year', 'year']);
    const board = getField(row, ['Education Board', 'Board', 'board']);
    const institution = getField(row, ['Institution Name', 'Institution', 'College', 'institution']);
    const eiin = getField(row, ['EIIN', 'eiin']);
    const groupRaw = getField(row, ['Group', 'Academic Group', 'group', 'বিভাগ']);
    const group = normalizeGroup(groupRaw); // Never guess missing group!
    const gpa = getField(row, ['GPA', 'gpa']);
    const letterGrade = getField(row, ['Letter Grade', 'Grade', 'letterGrade']);
    const resultStatus = getField(row, ['Result Status', 'Status', 'resultStatus']);
    const calculatedTotalMarks = getField(row, ['Calculated Total Marks', 'Total Marks', 'totalMarks']);
    const officialTotalMarks = getField(row, ['Official Total Marks', 'officialTotalMarks']);
    const fourthSubject = getField(row, ['Fourth Subject', '4th Subject', 'Optional Subject', 'fourthSubject']);
    const collectionDate = getField(row, ['Collection Date', 'collectionDate']);
    const verificationStatus = getField(row, ['Verification Status', 'verificationStatus']);
    const fatherName = getField(row, ['Father Name', "Father's Name", 'fatherName']);
    const motherName = getField(row, ['Mother Name', "Mother's Name", 'motherName']);
    const session = getField(row, ['Session', 'session']);
    const candidateType = getField(row, ['Candidate Type', 'Type', 'candidateType']);
    const { subjects, duplicateCodes } = parseSubjectsFromRow(row, fourthSubject);

    const missingFields: string[] = [];
    if (!ROLL_REGEX.test(roll)) missingFields.push('Valid HSC Roll Number');
    if (!name) missingFields.push('Student Name');
    if (!board) missingFields.push('Education Board');
    if (!group) {
      missingFields.push('Academic Group');
      if (roll) missingGroupRolls.push(roll);
    }
    if (!registration) missingFields.push('Registration Number');
    if (subjects.length === 0) {
      missingFields.push('Subjects');
      if (roll) missingSubjectRolls.push(roll);
    }
    if (duplicateCodes.length > 0 && roll) {
      duplicateSubjectRolls.push({ roll, codes: duplicateCodes });
    }

    const count = (seenRolls.get(roll) || 0) + 1;
    if (roll) {
      seenRolls.set(roll, count);
      if (count === 2) duplicates.push(roll);
    }

    if (missingFields.length > 0) {
      missingInfoRolls.push({ roll: roll || '(blank)', missing: missingFields });
    }

    const otherInst = Boolean(institution && !isExpectedCollege(institution));
    if (otherInst) {
      otherInstitutionRows.push({ roll, name, institution });
    }

    records.push({
      roll,
      name,
      registration,
      examName,
      year,
      board,
      institution,
      eiin,
      group, // Keep empty if missing so admin maps it explicitly
      gpa,
      letterGrade,
      resultStatus: normalizeStatus(resultStatus),
      calculatedTotalMarks,
      officialTotalMarks,
      fourthSubject,
      collectionDate,
      verificationStatus,
      fatherName,
      motherName,
      session,
      candidateType,
      subjects,
      duplicateSubjectCodes: duplicateCodes,
      missingFields,
      isOtherInstitution: otherInst,
    });
  }

  return {
    records,
    summary: {
      totalRows: records.length,
      uniqueRolls: seenRolls.size,
      duplicateCount: duplicates.length,
      duplicateRolls: duplicates.slice(0, 100),
      missingInfoCount: missingInfoRolls.length,
      missingInfoSamples: missingInfoRolls.slice(0, 50),
      missingGroupCount: missingGroupRolls.length,
      missingSubjectCount: missingSubjectRolls.length,
      duplicateSubjectCodeCount: duplicateSubjectRolls.length,
      duplicateSubjectRolls: duplicateSubjectRolls.slice(0, 50),
      otherInstitutionCount: otherInstitutionRows.length,
      otherInstitutionRows: otherInstitutionRows.slice(0, 50),
    },
  };
}

// ---------------------------------------------------------------------------
// Private Server-Side HSC 2026 Dataset Index (Never exposed as a list API)
// ---------------------------------------------------------------------------
const BUNDLED_PREVIOUS_CANDIDATES = [
  path.resolve(__dirname, 'public/assets/aistudio/Paste_December_31__2026_-_3_46PM_ebe6280e'),
  path.resolve(__dirname, 'dist/assets/aistudio/Paste_December_31__2026_-_3_46PM_ebe6280e'),
  path.resolve(process.cwd(), 'public/assets/aistudio/Paste_December_31__2026_-_3_46PM_ebe6280e'),
  path.resolve(process.cwd(), 'dist/assets/aistudio/Paste_December_31__2026_-_3_46PM_ebe6280e'),
];
const BUNDLED_SUPPLEMENTARY_CANDIDATES = [
  path.resolve(__dirname, 'public/assets/aistudio/Paste_December_31__2026_-_3_47PM_4379479c'),
  path.resolve(__dirname, 'dist/assets/aistudio/Paste_December_31__2026_-_3_47PM_4379479c'),
  path.resolve(process.cwd(), 'public/assets/aistudio/Paste_December_31__2026_-_3_47PM_4379479c'),
  path.resolve(process.cwd(), 'dist/assets/aistudio/Paste_December_31__2026_-_3_47PM_4379479c'),
  path.resolve(__dirname, 'public/assets/aistudio/Paste_December_31__2026_-_3_21PM_4379479c'),
  path.resolve(__dirname, 'dist/assets/aistudio/Paste_December_31__2026_-_3_21PM_4379479c'),
];

function resolveBundledPreviousPath(): string | null {
  for (const candidate of BUNDLED_PREVIOUS_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function resolveBundledSupplementaryPath(): string | null {
  for (const candidate of BUNDLED_SUPPLEMENTARY_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function readTsvFileToParsed(filePath: string) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return parseRowsToRecords([]);
  }
  const headers = lines[0].split('\t').map((h) => h.trim());
  const rows: Record<string, unknown>[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split('\t');
    const obj: Record<string, unknown> = {};
    for (let j = 0; j < headers.length; j += 1) {
      obj[headers[j]] = cols[j] !== undefined ? cols[j].trim() : '';
    }
    rows.push(obj);
  }
  return parseRowsToRecords(rows);
}

function hasRealValue(val: unknown): boolean {
  if (val === undefined || val === null) return false;
  const s = String(val).trim();
  return s.length > 0 && !PLACEHOLDER_REGEX.test(s);
}

function subjectsDiffer(
  prevSubjs: ParsedRowRecord['subjects'] = [],
  suppSubjs: ParsedRowRecord['subjects'] = [],
): boolean {
  if (!Array.isArray(suppSubjs) || suppSubjs.length === 0) return false;
  const prevMap = new Map(prevSubjs.map((s) => [String(s.code), s]));
  for (const s of suppSubjs) {
    const p = prevMap.get(String(s.code));
    if (!p) return true;
    if (
      (hasRealValue(s.grade) && s.grade !== p.grade) ||
      (hasRealValue(s.marks) && s.marks !== p.marks) ||
      (hasRealValue(s.status) && s.status !== p.status)
    ) {
      return true;
    }
  }
  return false;
}

interface BundledEntry {
  category: 'CHANGED' | 'UNCHANGED' | 'MISMATCH';
  student: Record<string, unknown>;
}

function buildBundledDatasetIndex(): Map<string, BundledEntry> {
  const index = new Map<string, BundledEntry>();
  try {
    const prevPath = resolveBundledPreviousPath();
    const suppPath = resolveBundledSupplementaryPath();
    if (!prevPath && !suppPath) {
      console.warn('Warning: Bundled HSC 2026 dataset files were not found in public/ or dist/.');
      return index;
    }

    const prevMap = new Map<string, ParsedRowRecord>();
    const suppMap = new Map<string, ParsedRowRecord>();

    if (prevPath) {
      const parsedPrev = readTsvFileToParsed(prevPath);
      for (const r of parsedPrev.records) {
        if (ROLL_REGEX.test(r.roll) && !prevMap.has(r.roll)) prevMap.set(r.roll, r);
      }
    }
    if (suppPath) {
      const parsedSupp = readTsvFileToParsed(suppPath);
      for (const r of parsedSupp.records) {
        if (ROLL_REGEX.test(r.roll) && !suppMap.has(r.roll)) suppMap.set(r.roll, r);
      }
    }

    const allRolls = new Set([...prevMap.keys(), ...suppMap.keys()]);
    let changedCount = 0;
    let unchangedCount = 0;
    let mismatchCount = 0;

    for (const roll of allRolls) {
      const p = prevMap.get(roll) || null;
      const s = suppMap.get(roll) || null;

      let dataMismatchFlag = false;
      let dataMismatchNote = '';

      if (p && s) {
        const regMismatch =
          hasRealValue(p.registration) &&
          hasRealValue(s.registration) &&
          p.registration !== s.registration;
        const nameMismatch =
          hasRealValue(p.name) &&
          hasRealValue(s.name) &&
          p.name.toLowerCase() !== s.name.toLowerCase();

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

      let resultChanged = false;
      if (p && s && !dataMismatchFlag) {
        const gpaChanged = hasRealValue(s.gpa) && s.gpa !== p.gpa;
        const statusChanged = Boolean(s.resultStatus && s.resultStatus !== p.resultStatus);
        const totalChanged =
          hasRealValue(s.calculatedTotalMarks) &&
          hasRealValue(p.calculatedTotalMarks) &&
          s.calculatedTotalMarks !== p.calculatedTotalMarks;
        resultChanged =
          gpaChanged || statusChanged || totalChanged || subjectsDiffer(p.subjects, s.subjects);
      } else if (!p && s && !dataMismatchFlag) {
        resultChanged = true;
      }

      const student: Record<string, unknown> = {
        roll,
        name: (p?.name || s?.name || '').slice(0, 140),
        board: (p?.board || s?.board || 'Chattogram').slice(0, 60),
        group: (p?.group || s?.group || 'N/A').slice(0, 40),
        hasPrevious: Boolean(p),
        hasSupplementary: Boolean(s),
        resultChanged,
        resultStatus: s && !dataMismatchFlag ? s.resultStatus : p?.resultStatus || 'NOT_AVAILABLE',
        dataMismatchFlag,
      };

      const setOpt = (key: string, val: unknown, maxLen = 180) => {
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          student[key] = String(val).trim().slice(0, maxLen);
        }
      };

      setOpt('registration', p?.registration || s?.registration, 30);
      setOpt('institution', p?.institution || s?.institution || "Cox's Bazar City College, Cox's Bazar", 180);
      setOpt('eiin', p?.eiin || s?.eiin, 20);
      setOpt('fatherName', p?.fatherName || s?.fatherName, 140);
      setOpt('motherName', p?.motherName || s?.motherName, 140);
      setOpt('session', p?.session || s?.session, 30);
      setOpt('candidateType', p?.candidateType || s?.candidateType, 40);
      setOpt('dataMismatchNote', dataMismatchNote, 300);

      if (p) {
        setOpt('previousYear', p.year, 10);
        setOpt('previousExamName', p.examName, 100);
        setOpt('previousGPA', p.gpa, 10);
        setOpt('previousLetterGrade', p.letterGrade, 10);
        setOpt('previousTotalMarks', p.calculatedTotalMarks, 20);
        setOpt('previousOfficialTotalMarks', p.officialTotalMarks, 20);
        setOpt('previousResultStatus', p.resultStatus, 30);
        setOpt('previousFourthSubject', p.fourthSubject, 80);
        setOpt('previousCollectionDate', p.collectionDate, 40);
        setOpt('previousVerificationStatus', p.verificationStatus, 30);
        student.previousSubjects = p.subjects.slice(0, 20);
      }

      if (s && !dataMismatchFlag) {
        setOpt('supplementaryYear', s.year, 10);
        setOpt('supplementaryExamName', s.examName, 100);
        setOpt('supplementaryInstitution', s.institution, 180);
        setOpt('supplementaryRegistration', s.registration, 30);
        setOpt('supplementaryName', s.name, 140);
        setOpt('latestGPA', s.gpa, 10);
        setOpt('supplementaryLetterGrade', s.letterGrade, 10);
        setOpt('supplementaryTotalMarks', s.calculatedTotalMarks, 20);
        setOpt('supplementaryOfficialTotalMarks', s.officialTotalMarks, 20);
        setOpt('supplementaryResultStatus', s.resultStatus, 30);
        setOpt('supplementaryFourthSubject', s.fourthSubject, 80);
        setOpt('supplementaryCollectionDate', s.collectionDate, 40);
        setOpt('supplementaryVerificationStatus', s.verificationStatus, 30);
        const prevSubjMap = new Map((p?.subjects || []).map((ps) => [String(ps.code), ps]));
        student.supplementarySubjects = s.subjects.slice(0, 20).map((ss) => {
          const prevSubj = prevSubjMap.get(String(ss.code));
          const enriched: ParsedSubjectEntry = { ...ss };
          if (prevSubj?.grade) enriched.previousGrade = prevSubj.grade;
          if (ss.grade) enriched.updatedGrade = ss.grade;
          return enriched;
        });
      }

      const category: BundledEntry['category'] = dataMismatchFlag
        ? 'MISMATCH'
        : resultChanged
          ? 'CHANGED'
          : 'UNCHANGED';

      if (category === 'MISMATCH') mismatchCount += 1;
      else if (category === 'CHANGED') changedCount += 1;
      else unchangedCount += 1;

      index.set(roll, { category, student });
    }

    console.log(
      `Indexed HSC 2026 datasets: ${index.size} students (${changedCount} changed, ${unchangedCount} unchanged, ${mismatchCount} mismatch flagged)`,
    );
  } catch (err) {
    console.warn('Could not build bundled HSC 2026 dataset index:', err);
  }
  return index;
}

const bundledStudentsByRoll = buildBundledDatasetIndex();

// ---------------------------------------------------------------------------
// Server-Side Admin User ID Auth, Session Cookies & Firestore Helpers
// (Zero firebase-admin IAM needed; zero admin email/password exposed in client JS)
// ---------------------------------------------------------------------------
interface AdminSession {
  sessionId: string;
  uid: string;
  email: string;
  userId: string;
  displayName: string;
  role: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
  createdAt: number;
}

const ADMIN_SESSION_COOKIE = 'cbcc_admin_session';
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const adminSessions = new Map<string, AdminSession>();

const ADMIN_ID_MAP = new Map<string, { email: string; displayName: string; role: string; userId: string }>([
  [
    'CBCCHSC-SAJON-001',
    {
      email: ADMIN_BOOTSTRAP_EMAIL,
      displayName: process.env.ADMIN_DISPLAY_NAME || 'Sajon Dey',
      role: 'RESULT MONITORING ADMIN',
      userId: 'CBCCHSC-SAJON-001',
    },
  ],
]);

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || proto === 'https';
}

function setAdminSessionCookie(req: Request, res: Response, sessionId: string) {
  const maxAge = Math.floor(ADMIN_SESSION_TTL_MS / 1000);
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`,
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`,
    );
  }
}

function clearAdminSessionCookie(req: Request, res: Response) {
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${ADMIN_SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`,
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${ADMIN_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    );
  }
}

function passesCsrfCheck(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  if (String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest') return true;
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

function encodeFsValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeFsValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

async function refreshSessionToken(session: AdminSession): Promise<boolean> {
  try {
    const res = await fetch(
      `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: session.refreshToken,
        }).toString(),
      },
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { id_token?: string; refresh_token?: string; expires_in?: string };
    if (!data.id_token) return false;
    session.idToken = data.id_token;
    if (data.refresh_token) session.refreshToken = data.refresh_token;
    session.expiresAt = Date.now() + Number(data.expires_in || 3600) * 1000;
    return true;
  } catch {
    return false;
  }
}

async function verifyIdTokenAndRole(idToken: string): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  uid?: string;
  email?: string;
  role?: string;
  displayName?: string;
  userId?: string;
}> {
  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  );
  if (!lookupRes.ok) {
    return { ok: false, status: 401, error: 'Authentication session expired or invalid.' };
  }
  const lookupJson = (await lookupRes.json()) as {
    users?: Array<{ localId: string; email?: string; emailVerified?: boolean; disabled?: boolean }>;
  };
  const user = lookupJson.users && lookupJson.users[0];
  if (!user || !user.localId || !user.email || user.disabled) {
    return { ok: false, status: 403, error: 'Access denied. You are not authorized to access the Admin Dashboard.' };
  }
  if (!user.emailVerified) {
    return { ok: false, status: 403, error: 'Access denied. A verified administrator email is required.' };
  }

  let authorized = user.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL;
  let role = 'RESULT MONITORING ADMIN';
  let displayName = process.env.ADMIN_DISPLAY_NAME || 'Sajon Dey';
  let userId = 'CBCCHSC-SAJON-001';

  if (!authorized) {
    const adminDocRes = await fetch(`${FIRESTORE_BASE}/admins/${encodeURIComponent(user.localId)}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (adminDocRes.ok) {
      authorized = true;
      const docJson = (await adminDocRes.json()) as { fields?: Record<string, Record<string, unknown>> };
      const decoded = decodeFsDocument(docJson);
      role = String(decoded.role || 'RESULT MONITORING ADMIN');
      displayName = String(decoded.displayName || decoded.name || user.email.split('@')[0]);
      userId = String(decoded.adminId || user.localId);
    }
  }

  if (!authorized) {
    return { ok: false, status: 403, error: 'Access denied. You are not authorized to access the Admin Dashboard.' };
  }

  return { ok: true, status: 200, uid: user.localId, email: user.email, role, displayName, userId };
}

async function resolveAdminSession(req: Request): Promise<AdminSession | null> {
  const cookies = parseCookies(req);
  const sessionId = cookies[ADMIN_SESSION_COOKIE];
  if (!sessionId) return null;
  const session = adminSessions.get(sessionId);
  if (!session) return null;
  if (Date.now() - session.createdAt > ADMIN_SESSION_TTL_MS) {
    adminSessions.delete(sessionId);
    return null;
  }
  if (Date.now() > session.expiresAt - 120_000) {
    const refreshed = await refreshSessionToken(session);
    if (!refreshed) {
      adminSessions.delete(sessionId);
      return null;
    }
  }
  return session;
}

interface AuthedRequest extends Request {
  adminUser?: {
    uid: string;
    email: string;
    idToken: string;
    userId: string;
    displayName: string;
    role: string;
  };
}

async function requireVerifiedAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const idToken = authHeader.slice(7).trim();
      if (!idToken || idToken.length > 4096) {
        res.status(401).json({ error: 'Invalid authentication token.' });
        return;
      }
      const verified = await verifyIdTokenAndRole(idToken);
      if (!verified.ok || !verified.uid || !verified.email) {
        res.status(verified.status).json({ error: verified.error || 'Unauthorized.' });
        return;
      }
      req.adminUser = {
        uid: verified.uid,
        email: verified.email,
        idToken,
        userId: verified.userId || 'CBCCHSC-SAJON-001',
        displayName: verified.displayName || 'Sajon Dey',
        role: verified.role || 'RESULT MONITORING ADMIN',
      };
      next();
      return;
    }

    const session = await resolveAdminSession(req);
    if (!session) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }
    if (!passesCsrfCheck(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    req.adminUser = {
      uid: session.uid,
      email: session.email,
      idToken: session.idToken,
      userId: session.userId,
      displayName: session.displayName,
      role: session.role,
    };
    next();
  } catch (err) {
    console.error('Admin verification error:', err);
    res.status(500).json({ error: 'Unable to connect to the authentication service. Please try again.' });
  }
}

// ---------------------------------------------------------------------------
// Express App Setup
// ---------------------------------------------------------------------------
const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    frameguard: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://www.gstatic.com',
          'https://apis.google.com',
        ],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://lh3.googleusercontent.com'],
        connectSrc: [
          "'self'",
          'https://www.gstatic.com',
          'https://apis.google.com',
          'https://*.googleapis.com',
          'https://*.firebaseio.com',
          'https://*.firebaseapp.com',
          'https://identitytoolkit.googleapis.com',
          'https://securetoken.googleapis.com',
          'wss://*.firebaseio.com',
        ],
        frameSrc: [
          "'self'",
          'https://*.firebaseapp.com',
          'https://accounts.google.com',
        ],
        frameAncestors: [
          "'self'",
          'https://aistudio.google.com',
          'https://*.google.com',
          'https://*.googleusercontent.com',
          'https://*.run.app',
        ],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false,
  }),
);

app.use(express.json({ limit: '2mb' }));

// Explicitly block direct public access to raw datasets, rules, blueprints, and server files
app.use((req, res, next) => {
  const blockedPrefixes = [
    '/assets/aistudio',
    '/firebase-blueprint.json',
    '/firestore.rules',
    '/firestore.indexes.json',
    '/storage.rules',
    '/functions',
    '/server.ts',
    '/server.js',
    '/security_spec.md',
    '/data',
  ];
  const reqPath = decodeURIComponent(req.path || '').toLowerCase();
  if (blockedPrefixes.some((p) => reqPath === p || reqPath.startsWith(`${p}/`))) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  next();
});

const resultLookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many roll lookups from this address. Please wait a few minutes and try again.' },
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api', apiLimiter);

// Safe public web Firebase configuration (non-secret browser client keys)
app.get('/api/config/public', (_req, res) => {
  res.json({
    projectId: firebaseConfig.projectId,
    appId: firebaseConfig.appId,
    apiKey: firebaseConfig.apiKey,
    authDomain: firebaseConfig.authDomain,
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
    storageBucket: firebaseConfig.storageBucket,
    messagingSenderId: firebaseConfig.messagingSenderId,
  });
});

// Log a successful result view to Firestore `resultAccessLogs` using REST commit
// with server REQUEST_TIME timestamp (never logs failed lookups or homepage visits).
async function logSuccessfulAccess(
  student: Record<string, unknown>,
  resultType: 'PREVIOUS' | 'SUPPLEMENTARY' | 'BOTH',
  clientIp: string,
) {
  const roll = String(student.roll || '');
  if (!ROLL_REGEX.test(roll)) return;

  const dedupKey = `${clientIp}:${roll}:${resultType}`;
  const now = Date.now();
  const last = recentLogDedup.get(dedupKey);
  if (last && now - last < 30_000) return;
  recentLogDedup.set(dedupKey, now);

  // Prune old dedup entries occasionally
  if (recentLogDedup.size > 5000) {
    for (const [k, t] of recentLogDedup.entries()) {
      if (now - t > 60_000) recentLogDedup.delete(k);
    }
  }

  const logId = `log_${now}_${crypto.randomBytes(6).toString('hex')}`;
  const docPath = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/resultAccessLogs/${logId}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents:commit`;

  const commitBody = {
    writes: [
      {
        update: {
          name: docPath,
          fields: {
            roll: { stringValue: roll },
            studentName: { stringValue: cleanText(student.name, 140) || 'Student' },
            resultType: { stringValue: resultType },
            resultChanged: { booleanValue: Boolean(student.resultChanged) },
            resultStatus: { stringValue: cleanText(student.resultStatus, 30) || 'NOT_AVAILABLE' },
            accessStatus: { stringValue: 'VIEWED' },
          },
        },
        updateTransforms: [
          {
            fieldPath: 'accessedAt',
            setToServerValue: 'REQUEST_TIME',
          },
        ],
      },
    ],
  };

  try {
    await fetch(commitUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(commitBody),
    });
  } catch (err) {
    console.warn('Access log write skipped:', err);
  }
}

// Secure single-record student lookup endpoint
app.get('/api/result/:roll', resultLookupLimiter, async (req, res) => {
  const roll = String(req.params.roll || '').trim();
  if (!ROLL_REGEX.test(roll)) {
    res.status(400).json({
      error: 'Please enter a valid HSC Roll Number (5 to 10 digits).',
      code: 'INVALID_ROLL',
    });
    return;
  }

  try {
    const fsRes = await fetch(`${FIRESTORE_BASE}/students/${encodeURIComponent(roll)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (fsRes.status === 404) {
      const bundled = bundledStudentsByRoll.get(roll);
      if (bundled) {
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          category: bundled.category,
          student: bundled.student,
          source: 'DATASET_INDEX',
        });
        return;
      }
      res.status(404).json({
        error: 'No result record found for this HSC Roll Number.',
        code: 'NOT_FOUND',
      });
      return;
    }

    if (!fsRes.ok) {
      const bundled = bundledStudentsByRoll.get(roll);
      if (bundled) {
        res.setHeader('Cache-Control', 'no-store');
        res.json({
          category: bundled.category,
          student: bundled.student,
          source: 'DATASET_INDEX',
        });
        return;
      }
      res.status(502).json({
        error: 'Unable to reach the result database right now. Please try again shortly.',
        code: 'DB_ERROR',
      });
      return;
    }

    const rawDoc = (await fsRes.json()) as { fields?: Record<string, Record<string, unknown>> };
    const student = decodeFsDocument(rawDoc);

    const hasSupplementary = Boolean(student.hasSupplementary);
    const dataMismatchFlag = Boolean(student.dataMismatchFlag);
    const resultChanged = Boolean(student.resultChanged) && hasSupplementary && !dataMismatchFlag;

    const category = dataMismatchFlag
      ? 'MISMATCH'
      : (resultChanged ? 'CHANGED' : 'UNCHANGED');

    if (req.query.log === '1') {
      const requestedType = String(req.query.type || '').toUpperCase();
      const resultType: 'PREVIOUS' | 'SUPPLEMENTARY' | 'BOTH' =
        requestedType === 'PREVIOUS' || requestedType === 'SUPPLEMENTARY' || requestedType === 'BOTH'
          ? requestedType
          : (resultChanged ? 'BOTH' : 'PREVIOUS');
      void logSuccessfulAccess(student, resultType, req.ip || 'unknown');
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      category,
      student,
      source: 'FIRESTORE',
    });
  } catch (err) {
    console.error('Result lookup error:', err);
    const bundled = bundledStudentsByRoll.get(roll);
    if (bundled) {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        category: bundled.category,
        student: bundled.student,
        source: 'DATASET_INDEX',
      });
      return;
    }
    res.status(500).json({
      error: 'An unexpected error occurred while retrieving your result.',
      code: 'SERVER_ERROR',
    });
  }
});

// Log print/view action for an existing roll
app.post('/api/result/:roll/log', resultLookupLimiter, async (req, res) => {
  const roll = String(req.params.roll || '').trim();
  if (!ROLL_REGEX.test(roll)) {
    res.status(400).json({ error: 'Invalid roll number.' });
    return;
  }
  const resultTypeRaw = String(req.body?.resultType || '').toUpperCase();
  if (resultTypeRaw !== 'PREVIOUS' && resultTypeRaw !== 'SUPPLEMENTARY' && resultTypeRaw !== 'BOTH') {
    res.status(400).json({ error: 'Invalid result type.' });
    return;
  }

  try {
    const fsRes = await fetch(`${FIRESTORE_BASE}/students/${encodeURIComponent(roll)}`);
    if (!fsRes.ok) {
      if (bundledStudentsByRoll.has(roll)) {
        res.json({ ok: true, skipped: true });
        return;
      }
      res.status(404).json({ error: 'Student record not found.' });
      return;
    }
    const rawDoc = (await fsRes.json()) as { fields?: Record<string, Record<string, unknown>> };
    const student = decodeFsDocument(rawDoc);
    await logSuccessfulAccess(student, resultTypeRaw, req.ip || 'unknown');
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Could not log view.' });
  }
});

// In-memory Excel/CSV/TSV parser (Admin only)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (['.xlsx', '.xls', '.csv', '.tsv'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only .xlsx, .xls, .csv, or .tsv files are supported.'));
    }
  },
});

app.post(
  '/api/admin/parse-dataset',
  requireVerifiedAdmin,
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Invalid uploaded file.' });
        return;
      }
      next();
    });
  },
  (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please select an Excel (.xlsx/.xls) or CSV/TSV file.' });
        return;
      }
      const ext = path.extname(req.file.originalname || '').toLowerCase();
      let workbook: XLSX.WorkBook;
      if (ext === '.tsv') {
        workbook = XLSX.read(req.file.buffer.toString('utf8'), { type: 'string', FS: '\t' });
      } else {
        workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
      }
      if (workbook.SheetNames.length === 0) {
        res.status(400).json({ error: 'The uploaded workbook contains no sheets.' });
        return;
      }
      // Read ALL worksheets in the workbook and attach sheet group fallback if worksheet name indicates a group
      const allRows: Record<string, unknown>[] = [];
      for (const sName of workbook.SheetNames) {
        const sheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sName], {
          defval: '',
          raw: false,
        });
        const inferredSheetGroup = normalizeGroup(sName);
        const isValidSheetGroup = ['Science', 'Business Studies', 'Humanities'].includes(inferredSheetGroup);
        for (const r of sheetRows) {
          if (isValidSheetGroup && !getField(r, ['Group', 'Academic Group', 'group', 'বিভাগ'])) {
            r.Group = inferredSheetGroup;
          }
          allRows.push(r);
        }
      }
      const parsed = parseRowsToRecords(allRows);
      res.json({
        fileName: path.basename(req.file.originalname || 'upload.xlsx'),
        sheetName: workbook.SheetNames.join(', '),
        sheetCount: workbook.SheetNames.length,
        ...parsed,
      });
    } catch (err) {
      console.error('Excel parse error:', err);
      res.status(400).json({ error: 'Could not read the uploaded spreadsheet. Please verify the file format.' });
    }
  },
);

// Admin-only helper to load the uploaded previous HSC 2026 attachment for review & import
app.post('/api/admin/load-bundled-previous', requireVerifiedAdmin, (_req, res) => {
  try {
    const filePath = resolveBundledPreviousPath();
    if (!filePath) {
      res.status(404).json({ error: 'Bundled previous HSC 2026 dataset attachment was not found.' });
      return;
    }
    const parsed = readTsvFileToParsed(filePath);
    if (parsed.records.length === 0) {
      res.status(400).json({ error: 'Previous dataset file is empty.' });
      return;
    }
    res.json({
      fileName: 'HSC_2026_Previous_955_Records.tsv',
      sheetName: 'Previous',
      ...parsed,
    });
  } catch (err) {
    console.error('Bundled previous dataset read error:', err);
    res.status(500).json({ error: 'Unable to load the bundled previous dataset.' });
  }
});

// Admin-only helper to load the uploaded supplementary HSC 2026 attachment for review & import
app.post('/api/admin/load-bundled-supplementary', requireVerifiedAdmin, (_req, res) => {
  try {
    const filePath = resolveBundledSupplementaryPath();
    if (!filePath) {
      res.status(404).json({ error: 'Bundled supplementary dataset attachment was not found.' });
      return;
    }
    const parsed = readTsvFileToParsed(filePath);
    if (parsed.records.length === 0) {
      res.status(400).json({ error: 'Dataset file is empty.' });
      return;
    }
    res.json({
      fileName: 'HSC_2026_Supplementary_445_Records.tsv',
      sheetName: 'Supplementary',
      ...parsed,
    });
  } catch (err) {
    console.error('Bundled dataset read error:', err);
    res.status(500).json({ error: 'Unable to load the bundled supplementary dataset.' });
  }
});

// ---------------------------------------------------------------------------
// Secure Admin Authentication Endpoints (Backend User ID -> Firebase Auth)
// ---------------------------------------------------------------------------
const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait a few minutes and try again.' },
});

const adminResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Please try again later.' },
});

app.post('/api/auth/admin-login', adminLoginLimiter, async (req, res) => {
  const rawUserId = String(req.body?.userId || '').trim();
  const password = String(req.body?.password || '');

  if (!rawUserId || !password) {
    res.status(400).json({ error: 'Please enter both User ID and Password.' });
    return;
  }

  // Server-side mapping: never expose administrator email mapping in public JS
  const mapped = ADMIN_ID_MAP.get(rawUserId.toUpperCase());
  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawUserId);
  if (!mapped && !looksLikeEmail) {
    res.status(404).json({ error: 'Administrator account not found.' });
    return;
  }

  const emailToVerify = mapped ? mapped.email : rawUserId;

  try {
    const authRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailToVerify,
          password,
          returnSecureToken: true,
        }),
      },
    );

    const authJson = (await authRes.json().catch(() => ({}))) as {
      idToken?: string;
      refreshToken?: string;
      expiresIn?: string;
      localId?: string;
      error?: { message?: string };
    };

    if (!authRes.ok || !authJson.idToken || !authJson.refreshToken) {
      const code = String(authJson.error?.message || '').toUpperCase();
      if (code.includes('EMAIL_NOT_FOUND')) {
        res.status(404).json({ error: 'Administrator account not found.' });
        return;
      }
      if (code.includes('INVALID_PASSWORD') || code.includes('INVALID_LOGIN_CREDENTIALS')) {
        res.status(401).json({ error: 'Incorrect password. Please try again.' });
        return;
      }
      if (code.includes('USER_DISABLED')) {
        res.status(403).json({ error: 'Access denied. You are not authorized to access the Admin Dashboard.' });
        return;
      }
      if (code.includes('TOO_MANY_ATTEMPTS_TRY_LATER')) {
        res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes and try again.' });
        return;
      }
      if (code.includes('OPERATION_NOT_ALLOWED') || code.includes('CONFIGURATION_NOT_FOUND')) {
        res.status(503).json({
          error: 'Email/Password sign-in is not enabled yet in Firebase Authentication. Enable it in Firebase Console for this project and add the administrator account.',
        });
        return;
      }
      res.status(401).json({ error: 'Incorrect password. Please try again.' });
      return;
    }

    const roleCheck = await verifyIdTokenAndRole(authJson.idToken);
    if (!roleCheck.ok || !roleCheck.uid || !roleCheck.email) {
      res.status(roleCheck.status).json({
        error: roleCheck.error || 'Access denied. You are not authorized to access the Admin Dashboard.',
      });
      return;
    }

    // Create opaque server-side session stored inside HttpOnly cookie
    const sessionId = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const session: AdminSession = {
      sessionId,
      uid: roleCheck.uid,
      email: roleCheck.email,
      userId: mapped ? mapped.userId : (roleCheck.userId || rawUserId.toUpperCase()),
      displayName: mapped ? mapped.displayName : (roleCheck.displayName || 'Administrator'),
      role: mapped ? mapped.role : (roleCheck.role || 'RESULT MONITORING ADMIN'),
      idToken: authJson.idToken,
      refreshToken: authJson.refreshToken,
      expiresAt: now + Number(authJson.expiresIn || 3600) * 1000,
      createdAt: now,
    };

    // Prune expired sessions opportunistically
    if (adminSessions.size > 500) {
      for (const [k, v] of adminSessions.entries()) {
        if (now - v.createdAt > ADMIN_SESSION_TTL_MS) adminSessions.delete(k);
      }
    }

    adminSessions.set(sessionId, session);
    setAdminSessionCookie(req, res, sessionId);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      redirect: '/admin-dashboard.html',
      user: {
        userId: session.userId,
        displayName: session.displayName,
        role: session.role,
        uid: session.uid,
      },
    });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(502).json({ error: 'Unable to connect to the authentication service. Please try again.' });
  }
});

app.post('/api/auth/admin-forgot-password', adminResetLimiter, async (req, res) => {
  const rawUserId = String(req.body?.userId || '').trim();
  if (!rawUserId) {
    res.status(400).json({ error: 'Please enter your Admin User ID first.' });
    return;
  }

  const mapped = ADMIN_ID_MAP.get(rawUserId.toUpperCase());
  if (!mapped) {
    // Generic safe response without confirming non-existent accounts or revealing emails
    res.status(404).json({ error: 'Administrator account not found.' });
    return;
  }

  try {
    const resetRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestType: 'PASSWORD_RESET',
          email: mapped.email,
        }),
      },
    );

    if (!resetRes.ok) {
      const errJson = (await resetRes.json().catch(() => ({}))) as { error?: { message?: string } };
      const code = String(errJson.error?.message || '').toUpperCase();
      if (code.includes('EMAIL_NOT_FOUND')) {
        res.status(404).json({
          error: 'The administrator account has not been provisioned in Firebase Authentication yet. Contact the Firebase project owner to create it.',
        });
        return;
      }
      res.status(502).json({ error: 'Unable to send a password reset email right now. Please contact the Firebase project owner.' });
      return;
    }

    res.json({
      ok: true,
      message: 'A password reset link has been sent to the authorized administrator email registered in Firebase Authentication.',
    });
  } catch {
    res.status(502).json({ error: 'Unable to connect to the authentication service. Please try again.' });
  }
});

app.post('/api/auth/admin-logout', (req, res) => {
  const cookies = parseCookies(req);
  const sessionId = cookies[ADMIN_SESSION_COOKIE];
  if (sessionId) adminSessions.delete(sessionId);
  clearAdminSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/admin/me', requireVerifiedAdmin, (req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    user: {
      userId: req.adminUser!.userId,
      displayName: req.adminUser!.displayName,
      role: req.adminUser!.role,
      uid: req.adminUser!.uid,
    },
  });
});

// Helper to query Firestore collection via REST using authenticated admin's ID token
async function firestoreListCollection(
  idToken: string,
  collectionId: string,
  pageSize = 300,
  orderByField?: string,
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
  let pageToken = '';
  const maxPages = collectionId === 'students' ? 10 : 3;

  for (let i = 0; i < maxPages; i += 1) {
    const params = new URLSearchParams({ pageSize: String(pageSize) });
    if (orderByField) params.set('orderBy', `${orderByField} desc`);
    if (pageToken) params.set('pageToken', pageToken);
    if (collectionId === 'students') {
      params.append('mask.fieldPaths', 'hasPrevious');
      params.append('mask.fieldPaths', 'hasSupplementary');
      params.append('mask.fieldPaths', 'resultChanged');
      params.append('mask.fieldPaths', 'dataMismatchFlag');
    }

    const r = await fetch(`${FIRESTORE_BASE}/${encodeURIComponent(collectionId)}?${params.toString()}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!r.ok) {
      if (r.status === 404) break;
      throw new Error(`Firestore list failed (${r.status}) on ${collectionId}`);
    }
    const json = (await r.json()) as {
      documents?: Array<{ name?: string; fields?: Record<string, Record<string, unknown>> }>;
      nextPageToken?: string;
    };
    for (const d of json.documents || []) {
      const id = String(d.name || '').split('/').pop() || '';
      docs.push({ id, data: decodeFsDocument(d) });
    }
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return docs;
}

app.get('/api/admin/stats', requireVerifiedAdmin, async (req: AuthedRequest, res) => {
  try {
    const idToken = req.adminUser!.idToken;
    const [studentDocs, logDocs] = await Promise.all([
      firestoreListCollection(idToken, 'students', 300),
      firestoreListCollection(idToken, 'resultAccessLogs', 300, 'accessedAt'),
    ]);

    const totalImportedStudents = studentDocs.length;
    const previousResultsCount = studentDocs.filter((d) => Boolean(d.data.hasPrevious)).length;
    const supplementaryResultsCount = studentDocs.filter(
      (d) => Boolean(d.data.hasSupplementary) && !Boolean(d.data.dataMismatchFlag),
    ).length;
    const changedResultsCount = studentDocs.filter(
      (d) => Boolean(d.data.resultChanged) && !Boolean(d.data.dataMismatchFlag),
    ).length;
    const unchangedResultsCount = studentDocs.filter(
      (d) => !Boolean(d.data.resultChanged) && !Boolean(d.data.dataMismatchFlag),
    ).length;
    const mismatchCount = studentDocs.filter((d) => Boolean(d.data.dataMismatchFlag)).length;

    const totalResultViews = logDocs.length;
    const uniqueStudentsViewed = new Set(logDocs.map((l) => String(l.data.roll || ''))).size;
    const changedViews = logDocs.filter((l) => Boolean(l.data.resultChanged)).length;
    const unchangedViews = logDocs.filter((l) => !Boolean(l.data.resultChanged)).length;
    const prevViews = logDocs.filter(
      (l) => l.data.resultType === 'PREVIOUS' || l.data.resultType === 'BOTH',
    ).length;
    const suppViews = logDocs.filter(
      (l) => l.data.resultType === 'SUPPLEMENTARY' || l.data.resultType === 'BOTH',
    ).length;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      firestore: {
        totalImportedStudents,
        previousResultsCount,
        supplementaryResultsCount,
        changedResultsCount,
        unchangedResultsCount,
        mismatchCount,
      },
      access: {
        totalResultViews,
        uniqueStudentsViewed,
        changedViews,
        unchangedViews,
        prevViews,
        suppViews,
      },
      datasetIndexCount: bundledStudentsByRoll.size,
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    res.status(502).json({ error: 'Unable to load dashboard statistics from Firestore.' });
  }
});

app.get('/api/admin/access-logs', requireVerifiedAdmin, async (req: AuthedRequest, res) => {
  try {
    const docs = await firestoreListCollection(req.adminUser!.idToken, 'resultAccessLogs', 300, 'accessedAt');
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      logs: docs.map(({ id, data }) => ({
        id,
        roll: data.roll || '—',
        studentName: data.studentName || '—',
        resultChanged: Boolean(data.resultChanged),
        resultType: data.resultType || 'PREVIOUS',
        resultStatus: data.resultStatus || 'NOT_AVAILABLE',
        accessedAt: data.accessedAt || null,
      })),
    });
  } catch (err) {
    console.error('Access logs fetch error:', err);
    res.status(502).json({ error: 'Unable to load result access history.' });
  }
});

app.get('/api/admin/import-batches', requireVerifiedAdmin, async (req: AuthedRequest, res) => {
  try {
    const docs = await firestoreListCollection(req.adminUser!.idToken, 'importBatches', 30, 'uploadedAt');
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      batches: docs.map(({ id, data }) => ({ id, ...data })),
    });
  } catch (err) {
    console.error('Import batches error:', err);
    res.status(502).json({ error: 'Unable to load import batch history.' });
  }
});

app.get('/api/admin/backups', requireVerifiedAdmin, async (req: AuthedRequest, res) => {
  try {
    const docs = await firestoreListCollection(req.adminUser!.idToken, 'systemBackups', 30, 'backupDate');
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      backups: docs.map(({ id, data }) => ({ id, ...data })),
    });
  } catch (err) {
    console.error('Backups list error:', err);
    res.status(502).json({ error: 'Unable to load backup history.' });
  }
});

// Publish validated student records permanently into Firestore (explicit confirmation required)
app.post(
  '/api/admin/publish-dataset',
  express.json({ limit: '15mb' }),
  requireVerifiedAdmin,
  async (req: AuthedRequest, res) => {
    try {
      const { records, datasetLabel, overwriteConfirmed } = req.body || {};
      if (overwriteConfirmed !== true) {
        res.status(400).json({ error: 'Explicit overwrite confirmation is required before publishing.' });
        return;
      }
      if (!Array.isArray(records) || records.length === 0 || records.length > 5000) {
        res.status(400).json({ error: 'Please provide between 1 and 5,000 validated student records.' });
        return;
      }

      const idToken = req.adminUser!.idToken;
      const uid = req.adminUser!.uid;
      const dbDocPrefix = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
      const commitUrl = `https://firestore.googleapis.com/v1/${dbDocPrefix}:commit`;

      const CHUNK = 150;
      let written = 0;
      let changedCount = 0;
      let unchangedCount = 0;
      let mismatchCount = 0;
      let duplicateCount = 0;

      for (let i = 0; i < records.length; i += CHUNK) {
        const slice = records.slice(i, i + CHUNK);
        const writes = [];

        for (const rec of slice) {
          const roll = String(rec?.roll || '').trim();
          const name = cleanText(rec?.name, 140);
          const board = cleanText(rec?.board, 60) || 'Chattogram';
          const group = cleanText(rec?.group, 40);
          if (!ROLL_REGEX.test(roll) || !name || !group) continue;

          const dataMismatchFlag = Boolean(rec?.dataMismatchFlag);
          const resultChanged = Boolean(rec?.resultChanged);
          if (dataMismatchFlag) mismatchCount += 1;
          else if (resultChanged) changedCount += 1;
          else unchangedCount += 1;
          if (rec?.isDuplicate) duplicateCount += 1;

          const fieldsObj: Record<string, unknown> = {
            roll,
            name,
            board,
            group,
            hasPrevious: Boolean(rec?.hasPrevious),
            hasSupplementary: Boolean(rec?.hasSupplementary),
            resultChanged,
            resultStatus: ['PASSED', 'FAILED', 'ABSENT', 'WITHHELD', 'NOT_AVAILABLE'].includes(rec?.resultStatus)
              ? rec.resultStatus
              : 'NOT_AVAILABLE',
            dataMismatchFlag,
            updatedBy: uid,
          };

          const optStr = (k: string, val: unknown, maxLen = 180) => {
            if (val !== undefined && val !== null && String(val).trim() !== '') {
              fieldsObj[k] = String(val).trim().slice(0, maxLen);
            }
          };

          optStr('registration', rec.registration, 30);
          optStr('institution', rec.institution, 180);
          optStr('eiin', rec.eiin, 20);
          optStr('fatherName', rec.fatherName, 140);
          optStr('motherName', rec.motherName, 140);
          optStr('session', rec.session, 30);
          optStr('candidateType', rec.candidateType, 40);
          optStr('dataMismatchNote', rec.dataMismatchNote, 300);

          if (rec.previousYear !== undefined) optStr('previousYear', rec.previousYear, 10);
          if (rec.previousExamName !== undefined) optStr('previousExamName', rec.previousExamName, 100);
          if (rec.previousGPA !== undefined) optStr('previousGPA', rec.previousGPA, 10);
          if (rec.previousLetterGrade !== undefined) optStr('previousLetterGrade', rec.previousLetterGrade, 10);
          if (rec.previousTotalMarks !== undefined) optStr('previousTotalMarks', rec.previousTotalMarks, 20);
          if (rec.previousOfficialTotalMarks !== undefined) optStr('previousOfficialTotalMarks', rec.previousOfficialTotalMarks, 20);
          if (rec.previousResultStatus !== undefined) optStr('previousResultStatus', rec.previousResultStatus, 30);
          if (rec.previousFourthSubject !== undefined) optStr('previousFourthSubject', rec.previousFourthSubject, 80);
          if (rec.previousCollectionDate !== undefined) optStr('previousCollectionDate', rec.previousCollectionDate, 40);
          if (rec.previousVerificationStatus !== undefined) optStr('previousVerificationStatus', rec.previousVerificationStatus, 30);
          if (Array.isArray(rec.previousSubjects)) {
            fieldsObj.previousSubjects = rec.previousSubjects.slice(0, 20);
          }

          if (rec.supplementaryYear !== undefined) optStr('supplementaryYear', rec.supplementaryYear, 10);
          if (rec.supplementaryExamName !== undefined) optStr('supplementaryExamName', rec.supplementaryExamName, 100);
          if (rec.supplementaryInstitution !== undefined) optStr('supplementaryInstitution', rec.supplementaryInstitution, 180);
          if (rec.supplementaryRegistration !== undefined) optStr('supplementaryRegistration', rec.supplementaryRegistration, 30);
          if (rec.supplementaryName !== undefined) optStr('supplementaryName', rec.supplementaryName, 140);
          if (rec.latestGPA !== undefined) optStr('latestGPA', rec.latestGPA, 10);
          if (rec.supplementaryLetterGrade !== undefined) optStr('supplementaryLetterGrade', rec.supplementaryLetterGrade, 10);
          if (rec.supplementaryTotalMarks !== undefined) optStr('supplementaryTotalMarks', rec.supplementaryTotalMarks, 20);
          if (rec.supplementaryOfficialTotalMarks !== undefined) optStr('supplementaryOfficialTotalMarks', rec.supplementaryOfficialTotalMarks, 20);
          if (rec.supplementaryResultStatus !== undefined) optStr('supplementaryResultStatus', rec.supplementaryResultStatus, 30);
          if (rec.supplementaryFourthSubject !== undefined) optStr('supplementaryFourthSubject', rec.supplementaryFourthSubject, 80);
          if (rec.supplementaryCollectionDate !== undefined) optStr('supplementaryCollectionDate', rec.supplementaryCollectionDate, 40);
          if (rec.supplementaryVerificationStatus !== undefined) optStr('supplementaryVerificationStatus', rec.supplementaryVerificationStatus, 30);
          if (Array.isArray(rec.supplementarySubjects)) {
            fieldsObj.supplementarySubjects = rec.supplementarySubjects.slice(0, 20);
          }

          const fsFields: Record<string, Record<string, unknown>> = {};
          for (const [k, v] of Object.entries(fieldsObj)) {
            fsFields[k] = encodeFsValue(v);
          }

          writes.push({
            update: {
              name: `${dbDocPrefix}/students/${roll}`,
              fields: fsFields,
            },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          });
        }

        if (writes.length === 0) continue;

        const commitRes = await fetch(commitUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ writes }),
        });

        if (!commitRes.ok) {
          const errText = await commitRes.text().catch(() => '');
          console.error('Firestore batch commit failed:', commitRes.status, errText.slice(0, 400));
          res.status(502).json({
            error: `Firestore rejected batch write (${commitRes.status}). Published ${written} records before error.`,
          });
          return;
        }
        written += writes.length;
      }

      // Write import batch audit record
      const batchId = `imp_${Date.now()}`;
      await fetch(commitUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: `${dbDocPrefix}/importBatches/${batchId}`,
                fields: {
                  uploadedBy: encodeFsValue(uid),
                  datasetLabel: encodeFsValue(cleanText(datasetLabel, 160) || 'Excel Import'),
                  totalRecords: encodeFsValue(written),
                  changedCount: encodeFsValue(changedCount),
                  unchangedCount: encodeFsValue(unchangedCount),
                  duplicateCount: encodeFsValue(duplicateCount),
                  mismatchCount: encodeFsValue(mismatchCount),
                  overwriteConfirmed: encodeFsValue(true),
                },
              },
              updateTransforms: [{ fieldPath: 'uploadedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
        }),
      });

      res.json({ ok: true, written, changedCount, unchangedCount, mismatchCount, batchId });
    } catch (err) {
      console.error('Publish dataset error:', err);
      res.status(500).json({ error: 'An error occurred while publishing records to Firestore.' });
    }
  },
);

// Authorized manual JSON/CSV snapshot backup export (Admin only)
app.get('/api/admin/export-backup', requireVerifiedAdmin, async (req: AuthedRequest, res) => {
  const format = String(req.query.format || 'json').toLowerCase() === 'csv' ? 'csv' : 'json';
  const idToken = req.adminUser!.idToken;

  try {
    const records: Record<string, unknown>[] = [];
    let pageToken = '';
    for (let i = 0; i < 15; i += 1) {
      const params = new URLSearchParams({ pageSize: '300' });
      if (pageToken) params.set('pageToken', pageToken);
      const r = await fetch(`${FIRESTORE_BASE}/students?${params.toString()}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!r.ok) throw new Error(`Firestore read failed (${r.status})`);
      const json = (await r.json()) as {
        documents?: Array<{ fields?: Record<string, Record<string, unknown>> }>;
        nextPageToken?: string;
      };
      for (const d of json.documents || []) records.push(decodeFsDocument(d));
      if (!json.nextPageToken) break;
      pageToken = json.nextPageToken;
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `cbcc-students-backup-${stamp}.${format}`;
    const dbDocPrefix = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;

    // Record backup audit log
    void fetch(`https://firestore.googleapis.com/v1/${dbDocPrefix}:commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${dbDocPrefix}/systemBackups/bkp_manual_${Date.now()}`,
              fields: {
                totalRecords: encodeFsValue(records.length),
                backupStatus: encodeFsValue('COMPLETED'),
                storageLocation: encodeFsValue(`admin-local-download/${filename}`),
                format: encodeFsValue(format.toUpperCase()),
                triggeredBy: encodeFsValue('MANUAL_ADMIN'),
              },
            },
            updateTransforms: [{ fieldPath: 'backupDate', setToServerValue: 'REQUEST_TIME' }],
          },
        ],
      }),
    });

    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.send(JSON.stringify({
        institution: "Cox's Bazar City College",
        exportedAt: new Date().toISOString(),
        totalRecords: records.length,
        records,
      }, null, 2));
      return;
    }

    const cols = ['roll', 'name', 'registration', 'board', 'group', 'previousYear', 'previousGPA', 'hasSupplementary', 'supplementaryYear', 'latestGPA', 'resultChanged', 'resultStatus', 'dataMismatchFlag'];
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? '' : String(v);
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [cols.join(',')];
    for (const r of records) lines.push(cols.map((c) => esc(r[c])).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.send(lines.join('\n'));
  } catch (err) {
    console.error('Export backup error:', err);
    res.status(502).json({ error: 'Failed to export backup snapshot.' });
  }
});

// Serve static pure HTML5/CSS3/Vanilla JS assets
const distDir = path.resolve(__dirname, 'dist');
const publicDir = path.resolve(__dirname, 'public');
const useDist = fs.existsSync(path.join(distDir, 'index.html'));

app.use('/css', express.static(path.join(publicDir, 'css')));
app.use('/js', express.static(path.join(publicDir, 'js')));
app.use('/images', express.static(path.join(publicDir, 'images')));
app.use('/vendor', express.static(path.join(publicDir, 'vendor')));

app.get(['/', '/index.html'], (_req, res) => {
  const target = useDist ? path.join(distDir, 'index.html') : path.join(__dirname, 'index.html');
  res.sendFile(target);
});

app.get(['/results', '/results/', '/results.html'], (_req, res) => {
  const target = useDist ? path.join(distDir, 'results.html') : path.join(__dirname, 'results.html');
  res.sendFile(target);
});

app.get(['/admin', '/admin/', '/admin.html'], (_req, res) => {
  const target = useDist ? path.join(distDir, 'admin.html') : path.join(__dirname, 'admin.html');
  res.sendFile(target);
});

// Server-side protection: unauthenticated direct access redirects to login page
app.get(['/admin-dashboard', '/admin-dashboard/', '/admin-dashboard.html'], async (req, res) => {
  const session = await resolveAdminSession(req);
  if (!session) {
    res.redirect(302, '/admin.html');
    return;
  }
  const target = useDist
    ? path.join(distDir, 'admin-dashboard.html')
    : path.join(__dirname, 'admin-dashboard.html');
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(target);
});

if (useDist) {
  app.use(express.static(distDir, { index: false }));
}

app.use((_req, res) => {
  res.status(404).send('Page not found');
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Cox's Bazar City College Result Portal running on http://0.0.0.0:${PORT}`);
});
