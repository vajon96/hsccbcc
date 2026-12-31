// server.ts
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import multer from "multer";
import * as XLSX from "xlsx";
import dotenv from "dotenv";
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var ADMIN_BOOTSTRAP_EMAIL = (process.env.ADMIN_BOOTSTRAP_EMAIL || "sajondey102@gmail.com").toLowerCase();
function loadFirebaseConfig() {
  const cfgPath = path.resolve(__dirname, "firebase-applet-config.json");
  const raw = fs.readFileSync(cfgPath, "utf8");
  const parsed = JSON.parse(raw);
  return {
    ...parsed,
    projectId: process.env.FIREBASE_PROJECT_ID || parsed.projectId,
    firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || parsed.firestoreDatabaseId
  };
}
var firebaseConfig = loadFirebaseConfig();
var FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents`;
var SUBJECT_DEFS = [
  { key: "BANGLA (101)", name: "Bangla", nameBn: "\u09AC\u09BE\u0982\u09B2\u09BE", code: "101" },
  { key: "ENGLISH (107)", name: "English", nameBn: "\u0987\u0982\u09B0\u09C7\u099C\u09BF", code: "107" },
  { key: "ECONOMICS (109)", name: "Economics", nameBn: "\u0985\u09B0\u09CD\u09A5\u09A8\u09C0\u09A4\u09BF", code: "109" },
  { key: "SOCIOLOGY (117)", name: "Sociology", nameBn: "\u09B8\u09AE\u09BE\u099C\u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09A8", code: "117" },
  { key: "LOGIC (121)", name: "Logic", nameBn: "\u09AF\u09C1\u0995\u09CD\u09A4\u09BF\u09AC\u09BF\u09A6\u09CD\u09AF\u09BE", code: "121" },
  { key: "GEOGRAPHY (125)", name: "Geography", nameBn: "\u09AD\u09C2\u0997\u09CB\u09B2", code: "125" },
  { key: "STATISTICS (129)", name: "Statistics", nameBn: "\u09AA\u09B0\u09BF\u09B8\u0982\u0996\u09CD\u09AF\u09BE\u09A8", code: "129" },
  { key: "PHYSICS (174)", name: "Physics", nameBn: "\u09AA\u09A6\u09BE\u09B0\u09CD\u09A5\u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09A8", code: "174" },
  { key: "CHEMISTRY (176)", name: "Chemistry", nameBn: "\u09B0\u09B8\u09BE\u09DF\u09A8", code: "176" },
  { key: "BIOLOGY (178)", name: "Biology", nameBn: "\u099C\u09C0\u09AC\u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09A8", code: "178" },
  { key: "ACCOUNTING (253)", name: "Accounting", nameBn: "\u09B9\u09BF\u09B8\u09BE\u09AC\u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09A8", code: "253" },
  { key: "HIGHER MATHEMATICS (265)", name: "Higher Mathematics", nameBn: "\u0989\u099A\u09CD\u099A\u09A4\u09B0 \u0997\u09A3\u09BF\u09A4", code: "265" },
  { key: "ISLAMIC HISTORY & CULTURE (267)", name: "Islamic History & Culture", nameBn: "\u0987\u09B8\u09B2\u09BE\u09AE\u09C7\u09B0 \u0987\u09A4\u09BF\u09B9\u09BE\u09B8 \u0993 \u09B8\u0982\u09B8\u09CD\u0995\u09C3\u09A4\u09BF", code: "267" },
  { key: "CIVICS & GOOD GOVERNCE (269)", name: "Civics & Good Governance", nameBn: "\u09AA\u09CC\u09B0\u09A8\u09C0\u09A4\u09BF \u0993 \u09B8\u09C1\u09B6\u09BE\u09B8\u09A8", code: "269" },
  { key: "SOCIAL WORK (271)", name: "Social Work", nameBn: "\u09B8\u09AE\u09BE\u099C\u0995\u09B0\u09CD\u09AE", code: "271" },
  { key: "INFORMATION & COMMUNICATION TECHNOLOGY (275)", name: "Information & Communication Technology", nameBn: "\u09A4\u09A5\u09CD\u09AF \u0993 \u09AF\u09CB\u0997\u09BE\u09AF\u09CB\u0997 \u09AA\u09CD\u09B0\u09AF\u09C1\u0995\u09CD\u09A4\u09BF (ICT)", code: "275" },
  { key: "BUSINESS ORGANIZATION & MANAGEMENT (277)", name: "Business Organization & Management", nameBn: "\u09AC\u09CD\u09AF\u09AC\u09B8\u09BE\u09DF \u09B8\u0982\u0997\u09A0\u09A8 \u0993 \u09AC\u09CD\u09AF\u09AC\u09B8\u09CD\u09A5\u09BE\u09AA\u09A8\u09BE", code: "277" },
  { key: "PRODUCTION MANAGEMENT & MARKETING (286)", name: "Production Management & Marketing", nameBn: "\u0989\u09CE\u09AA\u09BE\u09A6\u09A8 \u09AC\u09CD\u09AF\u09AC\u09B8\u09CD\u09A5\u09BE\u09AA\u09A8\u09BE \u0993 \u09AC\u09BF\u09AA\u09A3\u09A8", code: "286" },
  { key: "FINANCE, BANKING & INSURANCE (292)", name: "Finance, Banking & Insurance", nameBn: "\u09AB\u09BF\u09A8\u09CD\u09AF\u09BE\u09A8\u09CD\u09B8, \u09AC\u09CD\u09AF\u09BE\u0982\u0995\u09BF\u0982 \u0993 \u09AC\u09BF\u09AE\u09BE", code: "292" },
  { key: "HISTORY (304)", name: "History", nameBn: "\u0987\u09A4\u09BF\u09B9\u09BE\u09B8", code: "304" }
];
var SUBJECT_BY_CODE = new Map(SUBJECT_DEFS.map((d) => [d.code, d]));
function decodeFsValue(val) {
  if (!val || typeof val !== "object") return void 0;
  if ("stringValue" in val) return val.stringValue;
  if ("booleanValue" in val) return val.booleanValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("timestampValue" in val) return val.timestampValue;
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) {
    const arr = val.arrayValue.values || [];
    return arr.map((item) => decodeFsValue(item));
  }
  if ("mapValue" in val) {
    const fields = val.mapValue.fields || {};
    const out = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFsValue(v);
    }
    return out;
  }
  return void 0;
}
function decodeFsDocument(doc) {
  const out = {};
  if (doc.fields) {
    for (const [k, v] of Object.entries(doc.fields)) {
      out[k] = decodeFsValue(v);
    }
  }
  return out;
}
var ROLL_REGEX = /^\d{5,10}$/;
var recentLogDedup = /* @__PURE__ */ new Map();
var PLACEHOLDER_REGEX = /^(-+|—+|–+|n\/a|na|null|undefined|not[_\s]?taken|none)$/i;
function cleanText(val, maxLen = 180) {
  if (val === null || val === void 0) return "";
  const s = String(val).replace(/\s+/g, " ").trim();
  if (!s || PLACEHOLDER_REGEX.test(s)) return "";
  return s.slice(0, maxLen);
}
function normalizeGroup(raw) {
  const s = cleanText(raw, 60).toLowerCase();
  if (!s) return "";
  if (s.includes("science") || s.includes("\u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09A8")) return "Science";
  if (s.includes("business") || s.includes("commerce") || s.includes("\u09AC\u09CD\u09AF\u09AC\u09B8\u09BE\u09DF") || s.includes("\u09AC\u09CD\u09AF\u09AC\u09B8\u09BE\u09AF\u09BC")) {
    return "Business Studies";
  }
  if (s.includes("humanit") || s.includes("arts") || s.includes("\u09AE\u09BE\u09A8\u09AC\u09BF\u0995")) return "Humanities";
  return cleanText(raw, 40);
}
function normalizeStatus(raw) {
  const s = raw.toUpperCase().trim();
  if (s.includes("PASS")) return "PASSED";
  if (s.includes("FAIL")) return "FAILED";
  if (s.includes("ABS")) return "ABSENT";
  if (s.includes("WITHHELD")) return "WITHHELD";
  return "NOT_AVAILABLE";
}
function isExpectedCollege(institution) {
  if (!institution) return true;
  const low = institution.toLowerCase();
  return low.includes("cox's bazar city college") || low.includes("coxs bazar city college");
}
function isOptionalSubject(fourthSubjectRaw, code, name, nameBn) {
  const f = cleanText(fourthSubjectRaw, 120).toLowerCase();
  if (!f) return false;
  if (code && f.includes(code)) return true;
  if (name && f.includes(name.toLowerCase())) return true;
  if (nameBn && f.includes(nameBn.toLowerCase())) return true;
  return false;
}
function buildSubjectEntry(code, name, nameBn, marks, grade, gp, status, isOpt) {
  const entry = { code, name };
  if (nameBn) entry.nameBn = nameBn;
  if (marks) entry.marks = marks;
  if (grade) entry.grade = grade;
  if (gp) entry.gp = gp;
  if (status) entry.status = status;
  if (isOpt) entry.isOptional = true;
  return entry;
}
function parseSubjectsFromRow(row, fourthSubjectRaw) {
  const subjects = [];
  const seenCodes = /* @__PURE__ */ new Set();
  const duplicateCodes = [];
  const pushSubject = (entry) => {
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
  const usedCodes = /* @__PURE__ */ new Set();
  for (const [colKey] of Object.entries(row)) {
    const match = colKey.match(/^(.+?)\s*\((\d{3})\)\s*(?:Marks|Grade|GP|Status|Code)$/i);
    if (!match) continue;
    const rawPrefix = colKey.replace(/\s+(?:Marks|Grade|GP|Status|Code)$/i, "").trim();
    const rawName = match[1].trim();
    const fallbackCode = match[2];
    if (usedCodes.has(fallbackCode)) continue;
    usedCodes.add(fallbackCode);
    const statusRaw = String(row[`${rawPrefix} Status`] ?? "").trim().toUpperCase();
    if (statusRaw === "NOT_TAKEN" || statusRaw === "NOT TAKEN") {
      continue;
    }
    const marks = cleanText(row[`${rawPrefix} Marks`], 16);
    const grade = cleanText(row[`${rawPrefix} Grade`], 14);
    const gp = cleanText(row[`${rawPrefix} GP`], 10);
    const status = cleanText(row[`${rawPrefix} Status`], 24);
    const code = cleanText(row[`${rawPrefix} Code`], 10) || fallbackCode;
    if (!marks && !grade && !gp && !status) {
      continue;
    }
    const known = SUBJECT_BY_CODE.get(code) || SUBJECT_BY_CODE.get(fallbackCode);
    const cleanName = known ? known.name : rawName;
    const nameBn = known ? known.nameBn : void 0;
    const isOpt = isOptionalSubject(fourthSubjectRaw, code, cleanName, nameBn || "");
    pushSubject(buildSubjectEntry(code, cleanName, nameBn, marks, grade, gp, status, isOpt));
  }
  if (subjects.length === 0) {
    for (let i = 1; i <= 20; i += 1) {
      const name = cleanText(row[`Subject_${i}_Name`] ?? row[`Subject ${i} Name`] ?? row[`subject_${i}_name`], 80);
      const code = cleanText(row[`Subject_${i}_Code`] ?? row[`Subject ${i} Code`] ?? row[`subject_${i}_code`], 10);
      const marks = cleanText(row[`Subject_${i}_Marks`] ?? row[`Subject ${i} Marks`] ?? row[`subject_${i}_marks`], 16);
      const grade = cleanText(row[`Subject_${i}_Grade`] ?? row[`Subject ${i} Grade`] ?? row[`subject_${i}_grade`], 14);
      const gp = cleanText(row[`Subject_${i}_GP`] ?? row[`Subject ${i} GP`] ?? row[`subject_${i}_gp`], 10);
      const status = cleanText(row[`Subject_${i}_Status`] ?? row[`Subject ${i} Status`] ?? row[`subject_${i}_status`], 24);
      const optFlag = String(row[`Subject_${i}_Optional`] ?? row[`Subject ${i} Optional`] ?? "").trim().toLowerCase();
      if (!name && !code) continue;
      if (status.toUpperCase() === "NOT_TAKEN" || !marks && !grade && !gp && !status) continue;
      const known = code ? SUBJECT_BY_CODE.get(code) : void 0;
      const finalName = name || (known ? known.name : `Subject ${code}`);
      const isOpt = optFlag === "true" || optFlag === "yes" || optFlag === "1" || isOptionalSubject(fourthSubjectRaw, code, finalName, known?.nameBn || "");
      pushSubject(buildSubjectEntry(code, finalName, known?.nameBn, marks, grade, gp, status, isOpt));
    }
  }
  return {
    subjects: subjects.slice(0, 20),
    duplicateCodes
  };
}
function getField(row, candidates) {
  for (const c of candidates) {
    if (c in row && row[c] !== void 0 && row[c] !== null && String(row[c]).trim() !== "") {
      return cleanText(row[c], 200);
    }
  }
  const lowerMap = /* @__PURE__ */ new Map();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.toLowerCase().trim(), v);
  }
  for (const c of candidates) {
    const val = lowerMap.get(c.toLowerCase().trim());
    if (val !== void 0 && val !== null && String(val).trim() !== "") {
      return cleanText(val, 200);
    }
  }
  return "";
}
function parseRowsToRecords(rawRows) {
  const seenRolls = /* @__PURE__ */ new Map();
  const duplicates = [];
  const missingInfoRolls = [];
  const duplicateSubjectRolls = [];
  const missingSubjectRolls = [];
  const missingGroupRolls = [];
  const otherInstitutionRows = [];
  const records = [];
  for (const row of rawRows) {
    const roll = getField(row, ["Roll Number", "Roll", "HSC Roll", "HSC Roll Number", "roll"]).replace(/\D/g, "");
    if (!roll && !getField(row, ["Student Name", "Name", "name"])) {
      continue;
    }
    const name = getField(row, ["Student Name", "Name", "studentName", "name"]);
    const registration = getField(row, ["Registration Number", "Registration", "Reg No", "registration"]);
    const examName = getField(row, ["Examination Name", "Exam Name", "examName"]);
    const year = getField(row, ["Examination Year", "Year", "Exam Year", "year"]);
    const board = getField(row, ["Education Board", "Board", "board"]);
    const institution = getField(row, ["Institution Name", "Institution", "College", "institution"]);
    const eiin = getField(row, ["EIIN", "eiin"]);
    const groupRaw = getField(row, ["Group", "Academic Group", "group", "\u09AC\u09BF\u09AD\u09BE\u0997"]);
    const group = normalizeGroup(groupRaw);
    const gpa = getField(row, ["GPA", "gpa"]);
    const letterGrade = getField(row, ["Letter Grade", "Grade", "letterGrade"]);
    const resultStatus = getField(row, ["Result Status", "Status", "resultStatus"]);
    const calculatedTotalMarks = getField(row, ["Calculated Total Marks", "Total Marks", "totalMarks"]);
    const officialTotalMarks = getField(row, ["Official Total Marks", "officialTotalMarks"]);
    const fourthSubject = getField(row, ["Fourth Subject", "4th Subject", "Optional Subject", "fourthSubject"]);
    const collectionDate = getField(row, ["Collection Date", "collectionDate"]);
    const verificationStatus = getField(row, ["Verification Status", "verificationStatus"]);
    const fatherName = getField(row, ["Father Name", "Father's Name", "fatherName"]);
    const motherName = getField(row, ["Mother Name", "Mother's Name", "motherName"]);
    const session = getField(row, ["Session", "session"]);
    const candidateType = getField(row, ["Candidate Type", "Type", "candidateType"]);
    const { subjects, duplicateCodes } = parseSubjectsFromRow(row, fourthSubject);
    const missingFields = [];
    if (!ROLL_REGEX.test(roll)) missingFields.push("Valid HSC Roll Number");
    if (!name) missingFields.push("Student Name");
    if (!board) missingFields.push("Education Board");
    if (!group) {
      missingFields.push("Academic Group");
      if (roll) missingGroupRolls.push(roll);
    }
    if (!registration) missingFields.push("Registration Number");
    if (subjects.length === 0) {
      missingFields.push("Subjects");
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
      missingInfoRolls.push({ roll: roll || "(blank)", missing: missingFields });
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
      group,
      // Keep empty if missing so admin maps it explicitly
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
      isOtherInstitution: otherInst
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
      otherInstitutionRows: otherInstitutionRows.slice(0, 50)
    }
  };
}
var BUNDLED_PREVIOUS_PATH = path.resolve(
  __dirname,
  "public/assets/aistudio/Paste_December_31__2026_-_3_46PM_ebe6280e"
);
var BUNDLED_SUPPLEMENTARY_CANDIDATES = [
  path.resolve(__dirname, "public/assets/aistudio/Paste_December_31__2026_-_3_47PM_4379479c"),
  path.resolve(__dirname, "public/assets/aistudio/Paste_December_31__2026_-_3_21PM_4379479c")
];
function resolveBundledSupplementaryPath() {
  for (const candidate of BUNDLED_SUPPLEMENTARY_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}
function readTsvFileToParsed(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return parseRowsToRecords([]);
  }
  const headers = lines[0].split("	").map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split("	");
    const obj = {};
    for (let j = 0; j < headers.length; j += 1) {
      obj[headers[j]] = cols[j] !== void 0 ? cols[j].trim() : "";
    }
    rows.push(obj);
  }
  return parseRowsToRecords(rows);
}
function hasRealValue(val) {
  if (val === void 0 || val === null) return false;
  const s = String(val).trim();
  return s.length > 0 && !PLACEHOLDER_REGEX.test(s);
}
function subjectsDiffer(prevSubjs = [], suppSubjs = []) {
  if (!Array.isArray(suppSubjs) || suppSubjs.length === 0) return false;
  const prevMap = new Map(prevSubjs.map((s) => [String(s.code), s]));
  for (const s of suppSubjs) {
    const p = prevMap.get(String(s.code));
    if (!p) return true;
    if (hasRealValue(s.grade) && s.grade !== p.grade || hasRealValue(s.marks) && s.marks !== p.marks || hasRealValue(s.status) && s.status !== p.status) {
      return true;
    }
  }
  return false;
}
function buildBundledDatasetIndex() {
  const index = /* @__PURE__ */ new Map();
  try {
    const prevExists = fs.existsSync(BUNDLED_PREVIOUS_PATH);
    const suppPath = resolveBundledSupplementaryPath();
    if (!prevExists && !suppPath) return index;
    const prevMap = /* @__PURE__ */ new Map();
    const suppMap = /* @__PURE__ */ new Map();
    if (prevExists) {
      const parsedPrev = readTsvFileToParsed(BUNDLED_PREVIOUS_PATH);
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
    const allRolls = /* @__PURE__ */ new Set([...prevMap.keys(), ...suppMap.keys()]);
    let changedCount = 0;
    let unchangedCount = 0;
    let mismatchCount = 0;
    for (const roll of allRolls) {
      const p = prevMap.get(roll) || null;
      const s = suppMap.get(roll) || null;
      let dataMismatchFlag = false;
      let dataMismatchNote = "";
      if (p && s) {
        const regMismatch = hasRealValue(p.registration) && hasRealValue(s.registration) && p.registration !== s.registration;
        const nameMismatch = hasRealValue(p.name) && hasRealValue(s.name) && p.name.toLowerCase() !== s.name.toLowerCase();
        if (s.isOtherInstitution || regMismatch) {
          dataMismatchFlag = true;
          dataMismatchNote = s.isOtherInstitution ? `Supplementary row belongs to different institution: ${s.institution}.` : `Registration mismatch: Previous (${p.registration}) vs Supplementary (${s.registration}).`;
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
        const totalChanged = hasRealValue(s.calculatedTotalMarks) && hasRealValue(p.calculatedTotalMarks) && s.calculatedTotalMarks !== p.calculatedTotalMarks;
        resultChanged = gpaChanged || statusChanged || totalChanged || subjectsDiffer(p.subjects, s.subjects);
      } else if (!p && s && !dataMismatchFlag) {
        resultChanged = true;
      }
      const student = {
        roll,
        name: (p?.name || s?.name || "").slice(0, 140),
        board: (p?.board || s?.board || "Chattogram").slice(0, 60),
        group: (p?.group || s?.group || "N/A").slice(0, 40),
        hasPrevious: Boolean(p),
        hasSupplementary: Boolean(s),
        resultChanged,
        resultStatus: s && !dataMismatchFlag ? s.resultStatus : p?.resultStatus || "NOT_AVAILABLE",
        dataMismatchFlag
      };
      const setOpt = (key, val, maxLen = 180) => {
        if (val !== void 0 && val !== null && String(val).trim() !== "") {
          student[key] = String(val).trim().slice(0, maxLen);
        }
      };
      setOpt("registration", p?.registration || s?.registration, 30);
      setOpt("institution", p?.institution || s?.institution || "Cox's Bazar City College, Cox's Bazar", 180);
      setOpt("eiin", p?.eiin || s?.eiin, 20);
      setOpt("fatherName", p?.fatherName || s?.fatherName, 140);
      setOpt("motherName", p?.motherName || s?.motherName, 140);
      setOpt("session", p?.session || s?.session, 30);
      setOpt("candidateType", p?.candidateType || s?.candidateType, 40);
      setOpt("dataMismatchNote", dataMismatchNote, 300);
      if (p) {
        setOpt("previousYear", p.year, 10);
        setOpt("previousExamName", p.examName, 100);
        setOpt("previousGPA", p.gpa, 10);
        setOpt("previousLetterGrade", p.letterGrade, 10);
        setOpt("previousTotalMarks", p.calculatedTotalMarks, 20);
        setOpt("previousOfficialTotalMarks", p.officialTotalMarks, 20);
        setOpt("previousResultStatus", p.resultStatus, 30);
        setOpt("previousFourthSubject", p.fourthSubject, 80);
        setOpt("previousCollectionDate", p.collectionDate, 40);
        setOpt("previousVerificationStatus", p.verificationStatus, 30);
        student.previousSubjects = p.subjects.slice(0, 20);
      }
      if (s && !dataMismatchFlag) {
        setOpt("supplementaryYear", s.year, 10);
        setOpt("supplementaryExamName", s.examName, 100);
        setOpt("supplementaryInstitution", s.institution, 180);
        setOpt("supplementaryRegistration", s.registration, 30);
        setOpt("supplementaryName", s.name, 140);
        setOpt("latestGPA", s.gpa, 10);
        setOpt("supplementaryLetterGrade", s.letterGrade, 10);
        setOpt("supplementaryTotalMarks", s.calculatedTotalMarks, 20);
        setOpt("supplementaryOfficialTotalMarks", s.officialTotalMarks, 20);
        setOpt("supplementaryResultStatus", s.resultStatus, 30);
        setOpt("supplementaryFourthSubject", s.fourthSubject, 80);
        setOpt("supplementaryCollectionDate", s.collectionDate, 40);
        setOpt("supplementaryVerificationStatus", s.verificationStatus, 30);
        const prevSubjMap = new Map((p?.subjects || []).map((ps) => [String(ps.code), ps]));
        student.supplementarySubjects = s.subjects.slice(0, 20).map((ss) => {
          const prevSubj = prevSubjMap.get(String(ss.code));
          const enriched = { ...ss };
          if (prevSubj?.grade) enriched.previousGrade = prevSubj.grade;
          if (ss.grade) enriched.updatedGrade = ss.grade;
          return enriched;
        });
      }
      const category = dataMismatchFlag ? "MISMATCH" : resultChanged ? "CHANGED" : "UNCHANGED";
      if (category === "MISMATCH") mismatchCount += 1;
      else if (category === "CHANGED") changedCount += 1;
      else unchangedCount += 1;
      index.set(roll, { category, student });
    }
    console.log(
      `Indexed HSC 2026 datasets: ${index.size} students (${changedCount} changed, ${unchangedCount} unchanged, ${mismatchCount} mismatch flagged)`
    );
  } catch (err) {
    console.warn("Could not build bundled HSC 2026 dataset index:", err);
  }
  return index;
}
var bundledStudentsByRoll = buildBundledDatasetIndex();
var ADMIN_SESSION_COOKIE = "cbcc_admin_session";
var ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1e3;
var adminSessions = /* @__PURE__ */ new Map();
var ADMIN_ID_MAP = /* @__PURE__ */ new Map([
  [
    "CBCCHSC-SAJON-001",
    {
      email: ADMIN_BOOTSTRAP_EMAIL,
      displayName: process.env.ADMIN_DISPLAY_NAME || "Sajon Dey",
      role: "RESULT MONITORING ADMIN",
      userId: "CBCCHSC-SAJON-001"
    }
  ]
]);
function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}
function isHttpsRequest(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  return req.secure || proto === "https";
}
function setAdminSessionCookie(req, res, sessionId) {
  const maxAge = Math.floor(ADMIN_SESSION_TTL_MS / 1e3);
  if (isHttpsRequest(req)) {
    res.setHeader(
      "Set-Cookie",
      `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`
    );
  } else {
    res.setHeader(
      "Set-Cookie",
      `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`
    );
  }
}
function clearAdminSessionCookie(req, res) {
  if (isHttpsRequest(req)) {
    res.setHeader(
      "Set-Cookie",
      `${ADMIN_SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
    );
  } else {
    res.setHeader(
      "Set-Cookie",
      `${ADMIN_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
    );
  }
}
function passesCsrfCheck(req) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return true;
  if (String(req.headers["x-requested-with"] || "").toLowerCase() === "xmlhttprequest") return true;
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim().toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}
function encodeFsValue(val) {
  if (val === null || val === void 0) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeFsValue(item)) } };
  }
  if (typeof val === "object") {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== void 0) fields[k] = encodeFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}
async function refreshSessionToken(session) {
  try {
    const res = await fetch(
      `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: session.refreshToken
        }).toString()
      }
    );
    if (!res.ok) return false;
    const data = await res.json();
    if (!data.id_token) return false;
    session.idToken = data.id_token;
    if (data.refresh_token) session.refreshToken = data.refresh_token;
    session.expiresAt = Date.now() + Number(data.expires_in || 3600) * 1e3;
    return true;
  } catch {
    return false;
  }
}
async function verifyIdTokenAndRole(idToken) {
  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken })
    }
  );
  if (!lookupRes.ok) {
    return { ok: false, status: 401, error: "Authentication session expired or invalid." };
  }
  const lookupJson = await lookupRes.json();
  const user = lookupJson.users && lookupJson.users[0];
  if (!user || !user.localId || !user.email || user.disabled) {
    return { ok: false, status: 403, error: "Access denied. You are not authorized to access the Admin Dashboard." };
  }
  if (!user.emailVerified) {
    return { ok: false, status: 403, error: "Access denied. A verified administrator email is required." };
  }
  let authorized = user.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL;
  let role = "RESULT MONITORING ADMIN";
  let displayName = process.env.ADMIN_DISPLAY_NAME || "Sajon Dey";
  let userId = "CBCCHSC-SAJON-001";
  if (!authorized) {
    const adminDocRes = await fetch(`${FIRESTORE_BASE}/admins/${encodeURIComponent(user.localId)}`, {
      headers: { Authorization: `Bearer ${idToken}` }
    });
    if (adminDocRes.ok) {
      authorized = true;
      const docJson = await adminDocRes.json();
      const decoded = decodeFsDocument(docJson);
      role = String(decoded.role || "RESULT MONITORING ADMIN");
      displayName = String(decoded.displayName || decoded.name || user.email.split("@")[0]);
      userId = String(decoded.adminId || user.localId);
    }
  }
  if (!authorized) {
    return { ok: false, status: 403, error: "Access denied. You are not authorized to access the Admin Dashboard." };
  }
  return { ok: true, status: 200, uid: user.localId, email: user.email, role, displayName, userId };
}
async function resolveAdminSession(req) {
  const cookies = parseCookies(req);
  const sessionId = cookies[ADMIN_SESSION_COOKIE];
  if (!sessionId) return null;
  const session = adminSessions.get(sessionId);
  if (!session) return null;
  if (Date.now() - session.createdAt > ADMIN_SESSION_TTL_MS) {
    adminSessions.delete(sessionId);
    return null;
  }
  if (Date.now() > session.expiresAt - 12e4) {
    const refreshed = await refreshSessionToken(session);
    if (!refreshed) {
      adminSessions.delete(sessionId);
      return null;
    }
  }
  return session;
}
async function requireVerifiedAdmin(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    if (authHeader.startsWith("Bearer ")) {
      const idToken = authHeader.slice(7).trim();
      if (!idToken || idToken.length > 4096) {
        res.status(401).json({ error: "Invalid authentication token." });
        return;
      }
      const verified = await verifyIdTokenAndRole(idToken);
      if (!verified.ok || !verified.uid || !verified.email) {
        res.status(verified.status).json({ error: verified.error || "Unauthorized." });
        return;
      }
      req.adminUser = {
        uid: verified.uid,
        email: verified.email,
        idToken,
        userId: verified.userId || "CBCCHSC-SAJON-001",
        displayName: verified.displayName || "Sajon Dey",
        role: verified.role || "RESULT MONITORING ADMIN"
      };
      next();
      return;
    }
    const session = await resolveAdminSession(req);
    if (!session) {
      res.status(401).json({ error: "Administrator authentication required." });
      return;
    }
    if (!passesCsrfCheck(req)) {
      res.status(403).json({ error: "Invalid request origin." });
      return;
    }
    req.adminUser = {
      uid: session.uid,
      email: session.email,
      idToken: session.idToken,
      userId: session.userId,
      displayName: session.displayName,
      role: session.role
    };
    next();
  } catch (err) {
    console.error("Admin verification error:", err);
    res.status(500).json({ error: "Unable to connect to the authentication service. Please try again." });
  }
}
var app = express();
app.set("trust proxy", 1);
app.use(
  helmet({
    frameguard: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          "https://www.gstatic.com",
          "https://apis.google.com"
        ],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:", "blob:", "https://lh3.googleusercontent.com"],
        connectSrc: [
          "'self'",
          "https://www.gstatic.com",
          "https://apis.google.com",
          "https://*.googleapis.com",
          "https://*.firebaseio.com",
          "https://*.firebaseapp.com",
          "https://identitytoolkit.googleapis.com",
          "https://securetoken.googleapis.com",
          "wss://*.firebaseio.com"
        ],
        frameSrc: [
          "'self'",
          "https://*.firebaseapp.com",
          "https://accounts.google.com"
        ],
        frameAncestors: [
          "'self'",
          "https://aistudio.google.com",
          "https://*.google.com",
          "https://*.googleusercontent.com",
          "https://*.run.app"
        ],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        upgradeInsecureRequests: null
      }
    },
    crossOriginResourcePolicy: { policy: "cross-origin" },
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    crossOriginEmbedderPolicy: false
  })
);
app.use(express.json({ limit: "2mb" }));
app.use((req, res, next) => {
  const blockedPrefixes = [
    "/assets/aistudio",
    "/firebase-blueprint.json",
    "/firestore.rules",
    "/firestore.indexes.json",
    "/storage.rules",
    "/functions",
    "/server.ts",
    "/server.js",
    "/security_spec.md",
    "/data"
  ];
  const reqPath = decodeURIComponent(req.path || "").toLowerCase();
  if (blockedPrefixes.some((p) => reqPath === p || reqPath.startsWith(`${p}/`))) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  next();
});
var resultLookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many roll lookups from this address. Please wait a few minutes and try again." }
});
var apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false
});
app.use("/api", apiLimiter);
app.get("/api/config/public", (_req, res) => {
  res.json({
    projectId: firebaseConfig.projectId,
    appId: firebaseConfig.appId,
    apiKey: firebaseConfig.apiKey,
    authDomain: firebaseConfig.authDomain,
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
    storageBucket: firebaseConfig.storageBucket,
    messagingSenderId: firebaseConfig.messagingSenderId
  });
});
async function logSuccessfulAccess(student, resultType, clientIp) {
  const roll = String(student.roll || "");
  if (!ROLL_REGEX.test(roll)) return;
  const dedupKey = `${clientIp}:${roll}:${resultType}`;
  const now = Date.now();
  const last = recentLogDedup.get(dedupKey);
  if (last && now - last < 3e4) return;
  recentLogDedup.set(dedupKey, now);
  if (recentLogDedup.size > 5e3) {
    for (const [k, t] of recentLogDedup.entries()) {
      if (now - t > 6e4) recentLogDedup.delete(k);
    }
  }
  const logId = `log_${now}_${crypto.randomBytes(6).toString("hex")}`;
  const docPath = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/resultAccessLogs/${logId}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents:commit`;
  const commitBody = {
    writes: [
      {
        update: {
          name: docPath,
          fields: {
            roll: { stringValue: roll },
            studentName: { stringValue: cleanText(student.name, 140) || "Student" },
            resultType: { stringValue: resultType },
            resultChanged: { booleanValue: Boolean(student.resultChanged) },
            resultStatus: { stringValue: cleanText(student.resultStatus, 30) || "NOT_AVAILABLE" },
            accessStatus: { stringValue: "VIEWED" }
          }
        },
        updateTransforms: [
          {
            fieldPath: "accessedAt",
            setToServerValue: "REQUEST_TIME"
          }
        ]
      }
    ]
  };
  try {
    await fetch(commitUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(commitBody)
    });
  } catch (err) {
    console.warn("Access log write skipped:", err);
  }
}
app.get("/api/result/:roll", resultLookupLimiter, async (req, res) => {
  const roll = String(req.params.roll || "").trim();
  if (!ROLL_REGEX.test(roll)) {
    res.status(400).json({
      error: "Please enter a valid HSC Roll Number (5 to 10 digits).",
      code: "INVALID_ROLL"
    });
    return;
  }
  try {
    const fsRes = await fetch(`${FIRESTORE_BASE}/students/${encodeURIComponent(roll)}`, {
      method: "GET",
      headers: { Accept: "application/json" }
    });
    if (fsRes.status === 404) {
      const bundled = bundledStudentsByRoll.get(roll);
      if (bundled) {
        res.setHeader("Cache-Control", "no-store");
        res.json({
          category: bundled.category,
          student: bundled.student,
          source: "DATASET_INDEX"
        });
        return;
      }
      res.status(404).json({
        error: "No result record found for this HSC Roll Number.",
        code: "NOT_FOUND"
      });
      return;
    }
    if (!fsRes.ok) {
      const bundled = bundledStudentsByRoll.get(roll);
      if (bundled) {
        res.setHeader("Cache-Control", "no-store");
        res.json({
          category: bundled.category,
          student: bundled.student,
          source: "DATASET_INDEX"
        });
        return;
      }
      res.status(502).json({
        error: "Unable to reach the result database right now. Please try again shortly.",
        code: "DB_ERROR"
      });
      return;
    }
    const rawDoc = await fsRes.json();
    const student = decodeFsDocument(rawDoc);
    const hasSupplementary = Boolean(student.hasSupplementary);
    const dataMismatchFlag = Boolean(student.dataMismatchFlag);
    const resultChanged = Boolean(student.resultChanged) && hasSupplementary && !dataMismatchFlag;
    const category = dataMismatchFlag ? "MISMATCH" : resultChanged ? "CHANGED" : "UNCHANGED";
    if (req.query.log === "1") {
      const requestedType = String(req.query.type || "").toUpperCase();
      const resultType = requestedType === "PREVIOUS" || requestedType === "SUPPLEMENTARY" || requestedType === "BOTH" ? requestedType : resultChanged ? "BOTH" : "PREVIOUS";
      void logSuccessfulAccess(student, resultType, req.ip || "unknown");
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({
      category,
      student,
      source: "FIRESTORE"
    });
  } catch (err) {
    console.error("Result lookup error:", err);
    const bundled = bundledStudentsByRoll.get(roll);
    if (bundled) {
      res.setHeader("Cache-Control", "no-store");
      res.json({
        category: bundled.category,
        student: bundled.student,
        source: "DATASET_INDEX"
      });
      return;
    }
    res.status(500).json({
      error: "An unexpected error occurred while retrieving your result.",
      code: "SERVER_ERROR"
    });
  }
});
app.post("/api/result/:roll/log", resultLookupLimiter, async (req, res) => {
  const roll = String(req.params.roll || "").trim();
  if (!ROLL_REGEX.test(roll)) {
    res.status(400).json({ error: "Invalid roll number." });
    return;
  }
  const resultTypeRaw = String(req.body?.resultType || "").toUpperCase();
  if (resultTypeRaw !== "PREVIOUS" && resultTypeRaw !== "SUPPLEMENTARY" && resultTypeRaw !== "BOTH") {
    res.status(400).json({ error: "Invalid result type." });
    return;
  }
  try {
    const fsRes = await fetch(`${FIRESTORE_BASE}/students/${encodeURIComponent(roll)}`);
    if (!fsRes.ok) {
      if (bundledStudentsByRoll.has(roll)) {
        res.json({ ok: true, skipped: true });
        return;
      }
      res.status(404).json({ error: "Student record not found." });
      return;
    }
    const rawDoc = await fsRes.json();
    const student = decodeFsDocument(rawDoc);
    await logSuccessfulAccess(student, resultTypeRaw, req.ip || "unknown");
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Could not log view." });
  }
});
var upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if ([".xlsx", ".xls", ".csv", ".tsv"].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only .xlsx, .xls, .csv, or .tsv files are supported."));
    }
  }
});
app.post(
  "/api/admin/parse-dataset",
  requireVerifiedAdmin,
  (req, res, next) => {
    upload.single("file")(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || "Invalid uploaded file." });
        return;
      }
      next();
    });
  },
  (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: "Please select an Excel (.xlsx/.xls) or CSV/TSV file." });
        return;
      }
      const ext = path.extname(req.file.originalname || "").toLowerCase();
      let workbook;
      if (ext === ".tsv") {
        workbook = XLSX.read(req.file.buffer.toString("utf8"), { type: "string", FS: "	" });
      } else {
        workbook = XLSX.read(req.file.buffer, { type: "buffer" });
      }
      if (workbook.SheetNames.length === 0) {
        res.status(400).json({ error: "The uploaded workbook contains no sheets." });
        return;
      }
      const allRows = [];
      for (const sName of workbook.SheetNames) {
        const sheetRows = XLSX.utils.sheet_to_json(workbook.Sheets[sName], {
          defval: "",
          raw: false
        });
        const inferredSheetGroup = normalizeGroup(sName);
        const isValidSheetGroup = ["Science", "Business Studies", "Humanities"].includes(inferredSheetGroup);
        for (const r of sheetRows) {
          if (isValidSheetGroup && !getField(r, ["Group", "Academic Group", "group", "\u09AC\u09BF\u09AD\u09BE\u0997"])) {
            r.Group = inferredSheetGroup;
          }
          allRows.push(r);
        }
      }
      const parsed = parseRowsToRecords(allRows);
      res.json({
        fileName: path.basename(req.file.originalname || "upload.xlsx"),
        sheetName: workbook.SheetNames.join(", "),
        sheetCount: workbook.SheetNames.length,
        ...parsed
      });
    } catch (err) {
      console.error("Excel parse error:", err);
      res.status(400).json({ error: "Could not read the uploaded spreadsheet. Please verify the file format." });
    }
  }
);
app.post("/api/admin/load-bundled-previous", requireVerifiedAdmin, (_req, res) => {
  try {
    if (!fs.existsSync(BUNDLED_PREVIOUS_PATH)) {
      res.status(404).json({ error: "Bundled previous HSC 2026 dataset attachment was not found." });
      return;
    }
    const parsed = readTsvFileToParsed(BUNDLED_PREVIOUS_PATH);
    if (parsed.records.length === 0) {
      res.status(400).json({ error: "Previous dataset file is empty." });
      return;
    }
    res.json({
      fileName: "HSC_2026_Previous_955_Records.tsv",
      sheetName: "Previous",
      ...parsed
    });
  } catch (err) {
    console.error("Bundled previous dataset read error:", err);
    res.status(500).json({ error: "Unable to load the bundled previous dataset." });
  }
});
app.post("/api/admin/load-bundled-supplementary", requireVerifiedAdmin, (_req, res) => {
  try {
    const filePath = resolveBundledSupplementaryPath();
    if (!filePath) {
      res.status(404).json({ error: "Bundled supplementary dataset attachment was not found." });
      return;
    }
    const parsed = readTsvFileToParsed(filePath);
    if (parsed.records.length === 0) {
      res.status(400).json({ error: "Dataset file is empty." });
      return;
    }
    res.json({
      fileName: "HSC_2026_Supplementary_445_Records.tsv",
      sheetName: "Supplementary",
      ...parsed
    });
  } catch (err) {
    console.error("Bundled dataset read error:", err);
    res.status(500).json({ error: "Unable to load the bundled supplementary dataset." });
  }
});
var adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Please wait a few minutes and try again." }
});
var adminResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1e3,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many password reset requests. Please try again later." }
});
app.post("/api/auth/admin-login", adminLoginLimiter, async (req, res) => {
  const rawUserId = String(req.body?.userId || "").trim();
  const password = String(req.body?.password || "");
  if (!rawUserId || !password) {
    res.status(400).json({ error: "Please enter both User ID and Password." });
    return;
  }
  const mapped = ADMIN_ID_MAP.get(rawUserId.toUpperCase());
  const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawUserId);
  if (!mapped && !looksLikeEmail) {
    res.status(404).json({ error: "Administrator account not found." });
    return;
  }
  const emailToVerify = mapped ? mapped.email : rawUserId;
  try {
    const authRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailToVerify,
          password,
          returnSecureToken: true
        })
      }
    );
    const authJson = await authRes.json().catch(() => ({}));
    if (!authRes.ok || !authJson.idToken || !authJson.refreshToken) {
      const code = String(authJson.error?.message || "").toUpperCase();
      if (code.includes("EMAIL_NOT_FOUND")) {
        res.status(404).json({ error: "Administrator account not found." });
        return;
      }
      if (code.includes("INVALID_PASSWORD") || code.includes("INVALID_LOGIN_CREDENTIALS")) {
        res.status(401).json({ error: "Incorrect password. Please try again." });
        return;
      }
      if (code.includes("USER_DISABLED")) {
        res.status(403).json({ error: "Access denied. You are not authorized to access the Admin Dashboard." });
        return;
      }
      if (code.includes("TOO_MANY_ATTEMPTS_TRY_LATER")) {
        res.status(429).json({ error: "Too many login attempts. Please wait a few minutes and try again." });
        return;
      }
      if (code.includes("OPERATION_NOT_ALLOWED") || code.includes("CONFIGURATION_NOT_FOUND")) {
        res.status(503).json({
          error: "Email/Password sign-in is not enabled yet in Firebase Authentication. Enable it in Firebase Console for this project and add the administrator account."
        });
        return;
      }
      res.status(401).json({ error: "Incorrect password. Please try again." });
      return;
    }
    const roleCheck = await verifyIdTokenAndRole(authJson.idToken);
    if (!roleCheck.ok || !roleCheck.uid || !roleCheck.email) {
      res.status(roleCheck.status).json({
        error: roleCheck.error || "Access denied. You are not authorized to access the Admin Dashboard."
      });
      return;
    }
    const sessionId = crypto.randomBytes(32).toString("hex");
    const now = Date.now();
    const session = {
      sessionId,
      uid: roleCheck.uid,
      email: roleCheck.email,
      userId: mapped ? mapped.userId : roleCheck.userId || rawUserId.toUpperCase(),
      displayName: mapped ? mapped.displayName : roleCheck.displayName || "Administrator",
      role: mapped ? mapped.role : roleCheck.role || "RESULT MONITORING ADMIN",
      idToken: authJson.idToken,
      refreshToken: authJson.refreshToken,
      expiresAt: now + Number(authJson.expiresIn || 3600) * 1e3,
      createdAt: now
    };
    if (adminSessions.size > 500) {
      for (const [k, v] of adminSessions.entries()) {
        if (now - v.createdAt > ADMIN_SESSION_TTL_MS) adminSessions.delete(k);
      }
    }
    adminSessions.set(sessionId, session);
    setAdminSessionCookie(req, res, sessionId);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      redirect: "/admin-dashboard.html",
      user: {
        userId: session.userId,
        displayName: session.displayName,
        role: session.role,
        uid: session.uid
      }
    });
  } catch (err) {
    console.error("Admin login error:", err);
    res.status(502).json({ error: "Unable to connect to the authentication service. Please try again." });
  }
});
app.post("/api/auth/admin-forgot-password", adminResetLimiter, async (req, res) => {
  const rawUserId = String(req.body?.userId || "").trim();
  if (!rawUserId) {
    res.status(400).json({ error: "Please enter your Admin User ID first." });
    return;
  }
  const mapped = ADMIN_ID_MAP.get(rawUserId.toUpperCase());
  if (!mapped) {
    res.status(404).json({ error: "Administrator account not found." });
    return;
  }
  try {
    const resetRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestType: "PASSWORD_RESET",
          email: mapped.email
        })
      }
    );
    if (!resetRes.ok) {
      const errJson = await resetRes.json().catch(() => ({}));
      const code = String(errJson.error?.message || "").toUpperCase();
      if (code.includes("EMAIL_NOT_FOUND")) {
        res.status(404).json({
          error: "The administrator account has not been provisioned in Firebase Authentication yet. Contact the Firebase project owner to create it."
        });
        return;
      }
      res.status(502).json({ error: "Unable to send a password reset email right now. Please contact the Firebase project owner." });
      return;
    }
    res.json({
      ok: true,
      message: "A password reset link has been sent to the authorized administrator email registered in Firebase Authentication."
    });
  } catch {
    res.status(502).json({ error: "Unable to connect to the authentication service. Please try again." });
  }
});
app.post("/api/auth/admin-logout", (req, res) => {
  const cookies = parseCookies(req);
  const sessionId = cookies[ADMIN_SESSION_COOKIE];
  if (sessionId) adminSessions.delete(sessionId);
  clearAdminSessionCookie(req, res);
  res.json({ ok: true });
});
app.get("/api/admin/me", requireVerifiedAdmin, (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({
    user: {
      userId: req.adminUser.userId,
      displayName: req.adminUser.displayName,
      role: req.adminUser.role,
      uid: req.adminUser.uid
    }
  });
});
async function firestoreListCollection(idToken, collectionId, pageSize = 300, orderByField) {
  const docs = [];
  let pageToken = "";
  const maxPages = collectionId === "students" ? 10 : 3;
  for (let i = 0; i < maxPages; i += 1) {
    const params = new URLSearchParams({ pageSize: String(pageSize) });
    if (orderByField) params.set("orderBy", `${orderByField} desc`);
    if (pageToken) params.set("pageToken", pageToken);
    if (collectionId === "students") {
      params.append("mask.fieldPaths", "hasPrevious");
      params.append("mask.fieldPaths", "hasSupplementary");
      params.append("mask.fieldPaths", "resultChanged");
      params.append("mask.fieldPaths", "dataMismatchFlag");
    }
    const r = await fetch(`${FIRESTORE_BASE}/${encodeURIComponent(collectionId)}?${params.toString()}`, {
      headers: { Authorization: `Bearer ${idToken}` }
    });
    if (!r.ok) {
      if (r.status === 404) break;
      throw new Error(`Firestore list failed (${r.status}) on ${collectionId}`);
    }
    const json = await r.json();
    for (const d of json.documents || []) {
      const id = String(d.name || "").split("/").pop() || "";
      docs.push({ id, data: decodeFsDocument(d) });
    }
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return docs;
}
app.get("/api/admin/stats", requireVerifiedAdmin, async (req, res) => {
  try {
    const idToken = req.adminUser.idToken;
    const [studentDocs, logDocs] = await Promise.all([
      firestoreListCollection(idToken, "students", 300),
      firestoreListCollection(idToken, "resultAccessLogs", 300, "accessedAt")
    ]);
    const totalImportedStudents = studentDocs.length;
    const previousResultsCount = studentDocs.filter((d) => Boolean(d.data.hasPrevious)).length;
    const supplementaryResultsCount = studentDocs.filter(
      (d) => Boolean(d.data.hasSupplementary) && !Boolean(d.data.dataMismatchFlag)
    ).length;
    const changedResultsCount = studentDocs.filter(
      (d) => Boolean(d.data.resultChanged) && !Boolean(d.data.dataMismatchFlag)
    ).length;
    const unchangedResultsCount = studentDocs.filter(
      (d) => !Boolean(d.data.resultChanged) && !Boolean(d.data.dataMismatchFlag)
    ).length;
    const mismatchCount = studentDocs.filter((d) => Boolean(d.data.dataMismatchFlag)).length;
    const totalResultViews = logDocs.length;
    const uniqueStudentsViewed = new Set(logDocs.map((l) => String(l.data.roll || ""))).size;
    const changedViews = logDocs.filter((l) => Boolean(l.data.resultChanged)).length;
    const unchangedViews = logDocs.filter((l) => !Boolean(l.data.resultChanged)).length;
    const prevViews = logDocs.filter(
      (l) => l.data.resultType === "PREVIOUS" || l.data.resultType === "BOTH"
    ).length;
    const suppViews = logDocs.filter(
      (l) => l.data.resultType === "SUPPLEMENTARY" || l.data.resultType === "BOTH"
    ).length;
    res.setHeader("Cache-Control", "no-store");
    res.json({
      firestore: {
        totalImportedStudents,
        previousResultsCount,
        supplementaryResultsCount,
        changedResultsCount,
        unchangedResultsCount,
        mismatchCount
      },
      access: {
        totalResultViews,
        uniqueStudentsViewed,
        changedViews,
        unchangedViews,
        prevViews,
        suppViews
      },
      datasetIndexCount: bundledStudentsByRoll.size
    });
  } catch (err) {
    console.error("Admin stats error:", err);
    res.status(502).json({ error: "Unable to load dashboard statistics from Firestore." });
  }
});
app.get("/api/admin/access-logs", requireVerifiedAdmin, async (req, res) => {
  try {
    const docs = await firestoreListCollection(req.adminUser.idToken, "resultAccessLogs", 300, "accessedAt");
    res.setHeader("Cache-Control", "no-store");
    res.json({
      logs: docs.map(({ id, data }) => ({
        id,
        roll: data.roll || "\u2014",
        studentName: data.studentName || "\u2014",
        resultChanged: Boolean(data.resultChanged),
        resultType: data.resultType || "PREVIOUS",
        resultStatus: data.resultStatus || "NOT_AVAILABLE",
        accessedAt: data.accessedAt || null
      }))
    });
  } catch (err) {
    console.error("Access logs fetch error:", err);
    res.status(502).json({ error: "Unable to load result access history." });
  }
});
app.get("/api/admin/import-batches", requireVerifiedAdmin, async (req, res) => {
  try {
    const docs = await firestoreListCollection(req.adminUser.idToken, "importBatches", 30, "uploadedAt");
    res.setHeader("Cache-Control", "no-store");
    res.json({
      batches: docs.map(({ id, data }) => ({ id, ...data }))
    });
  } catch (err) {
    console.error("Import batches error:", err);
    res.status(502).json({ error: "Unable to load import batch history." });
  }
});
app.get("/api/admin/backups", requireVerifiedAdmin, async (req, res) => {
  try {
    const docs = await firestoreListCollection(req.adminUser.idToken, "systemBackups", 30, "backupDate");
    res.setHeader("Cache-Control", "no-store");
    res.json({
      backups: docs.map(({ id, data }) => ({ id, ...data }))
    });
  } catch (err) {
    console.error("Backups list error:", err);
    res.status(502).json({ error: "Unable to load backup history." });
  }
});
app.post(
  "/api/admin/publish-dataset",
  express.json({ limit: "15mb" }),
  requireVerifiedAdmin,
  async (req, res) => {
    try {
      const { records, datasetLabel, overwriteConfirmed } = req.body || {};
      if (overwriteConfirmed !== true) {
        res.status(400).json({ error: "Explicit overwrite confirmation is required before publishing." });
        return;
      }
      if (!Array.isArray(records) || records.length === 0 || records.length > 5e3) {
        res.status(400).json({ error: "Please provide between 1 and 5,000 validated student records." });
        return;
      }
      const idToken = req.adminUser.idToken;
      const uid = req.adminUser.uid;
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
          const roll = String(rec?.roll || "").trim();
          const name = cleanText(rec?.name, 140);
          const board = cleanText(rec?.board, 60) || "Chattogram";
          const group = cleanText(rec?.group, 40);
          if (!ROLL_REGEX.test(roll) || !name || !group) continue;
          const dataMismatchFlag = Boolean(rec?.dataMismatchFlag);
          const resultChanged = Boolean(rec?.resultChanged);
          if (dataMismatchFlag) mismatchCount += 1;
          else if (resultChanged) changedCount += 1;
          else unchangedCount += 1;
          if (rec?.isDuplicate) duplicateCount += 1;
          const fieldsObj = {
            roll,
            name,
            board,
            group,
            hasPrevious: Boolean(rec?.hasPrevious),
            hasSupplementary: Boolean(rec?.hasSupplementary),
            resultChanged,
            resultStatus: ["PASSED", "FAILED", "ABSENT", "WITHHELD", "NOT_AVAILABLE"].includes(rec?.resultStatus) ? rec.resultStatus : "NOT_AVAILABLE",
            dataMismatchFlag,
            updatedBy: uid
          };
          const optStr = (k, val, maxLen = 180) => {
            if (val !== void 0 && val !== null && String(val).trim() !== "") {
              fieldsObj[k] = String(val).trim().slice(0, maxLen);
            }
          };
          optStr("registration", rec.registration, 30);
          optStr("institution", rec.institution, 180);
          optStr("eiin", rec.eiin, 20);
          optStr("fatherName", rec.fatherName, 140);
          optStr("motherName", rec.motherName, 140);
          optStr("session", rec.session, 30);
          optStr("candidateType", rec.candidateType, 40);
          optStr("dataMismatchNote", rec.dataMismatchNote, 300);
          if (rec.previousYear !== void 0) optStr("previousYear", rec.previousYear, 10);
          if (rec.previousExamName !== void 0) optStr("previousExamName", rec.previousExamName, 100);
          if (rec.previousGPA !== void 0) optStr("previousGPA", rec.previousGPA, 10);
          if (rec.previousLetterGrade !== void 0) optStr("previousLetterGrade", rec.previousLetterGrade, 10);
          if (rec.previousTotalMarks !== void 0) optStr("previousTotalMarks", rec.previousTotalMarks, 20);
          if (rec.previousOfficialTotalMarks !== void 0) optStr("previousOfficialTotalMarks", rec.previousOfficialTotalMarks, 20);
          if (rec.previousResultStatus !== void 0) optStr("previousResultStatus", rec.previousResultStatus, 30);
          if (rec.previousFourthSubject !== void 0) optStr("previousFourthSubject", rec.previousFourthSubject, 80);
          if (rec.previousCollectionDate !== void 0) optStr("previousCollectionDate", rec.previousCollectionDate, 40);
          if (rec.previousVerificationStatus !== void 0) optStr("previousVerificationStatus", rec.previousVerificationStatus, 30);
          if (Array.isArray(rec.previousSubjects)) {
            fieldsObj.previousSubjects = rec.previousSubjects.slice(0, 20);
          }
          if (rec.supplementaryYear !== void 0) optStr("supplementaryYear", rec.supplementaryYear, 10);
          if (rec.supplementaryExamName !== void 0) optStr("supplementaryExamName", rec.supplementaryExamName, 100);
          if (rec.supplementaryInstitution !== void 0) optStr("supplementaryInstitution", rec.supplementaryInstitution, 180);
          if (rec.supplementaryRegistration !== void 0) optStr("supplementaryRegistration", rec.supplementaryRegistration, 30);
          if (rec.supplementaryName !== void 0) optStr("supplementaryName", rec.supplementaryName, 140);
          if (rec.latestGPA !== void 0) optStr("latestGPA", rec.latestGPA, 10);
          if (rec.supplementaryLetterGrade !== void 0) optStr("supplementaryLetterGrade", rec.supplementaryLetterGrade, 10);
          if (rec.supplementaryTotalMarks !== void 0) optStr("supplementaryTotalMarks", rec.supplementaryTotalMarks, 20);
          if (rec.supplementaryOfficialTotalMarks !== void 0) optStr("supplementaryOfficialTotalMarks", rec.supplementaryOfficialTotalMarks, 20);
          if (rec.supplementaryResultStatus !== void 0) optStr("supplementaryResultStatus", rec.supplementaryResultStatus, 30);
          if (rec.supplementaryFourthSubject !== void 0) optStr("supplementaryFourthSubject", rec.supplementaryFourthSubject, 80);
          if (rec.supplementaryCollectionDate !== void 0) optStr("supplementaryCollectionDate", rec.supplementaryCollectionDate, 40);
          if (rec.supplementaryVerificationStatus !== void 0) optStr("supplementaryVerificationStatus", rec.supplementaryVerificationStatus, 30);
          if (Array.isArray(rec.supplementarySubjects)) {
            fieldsObj.supplementarySubjects = rec.supplementarySubjects.slice(0, 20);
          }
          const fsFields = {};
          for (const [k, v] of Object.entries(fieldsObj)) {
            fsFields[k] = encodeFsValue(v);
          }
          writes.push({
            update: {
              name: `${dbDocPrefix}/students/${roll}`,
              fields: fsFields
            },
            updateTransforms: [{ fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" }]
          });
        }
        if (writes.length === 0) continue;
        const commitRes = await fetch(commitUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({ writes })
        });
        if (!commitRes.ok) {
          const errText = await commitRes.text().catch(() => "");
          console.error("Firestore batch commit failed:", commitRes.status, errText.slice(0, 400));
          res.status(502).json({
            error: `Firestore rejected batch write (${commitRes.status}). Published ${written} records before error.`
          });
          return;
        }
        written += writes.length;
      }
      const batchId = `imp_${Date.now()}`;
      await fetch(commitUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: `${dbDocPrefix}/importBatches/${batchId}`,
                fields: {
                  uploadedBy: encodeFsValue(uid),
                  datasetLabel: encodeFsValue(cleanText(datasetLabel, 160) || "Excel Import"),
                  totalRecords: encodeFsValue(written),
                  changedCount: encodeFsValue(changedCount),
                  unchangedCount: encodeFsValue(unchangedCount),
                  duplicateCount: encodeFsValue(duplicateCount),
                  mismatchCount: encodeFsValue(mismatchCount),
                  overwriteConfirmed: encodeFsValue(true)
                }
              },
              updateTransforms: [{ fieldPath: "uploadedAt", setToServerValue: "REQUEST_TIME" }]
            }
          ]
        })
      });
      res.json({ ok: true, written, changedCount, unchangedCount, mismatchCount, batchId });
    } catch (err) {
      console.error("Publish dataset error:", err);
      res.status(500).json({ error: "An error occurred while publishing records to Firestore." });
    }
  }
);
app.get("/api/admin/export-backup", requireVerifiedAdmin, async (req, res) => {
  const format = String(req.query.format || "json").toLowerCase() === "csv" ? "csv" : "json";
  const idToken = req.adminUser.idToken;
  try {
    const records = [];
    let pageToken = "";
    for (let i = 0; i < 15; i += 1) {
      const params = new URLSearchParams({ pageSize: "300" });
      if (pageToken) params.set("pageToken", pageToken);
      const r = await fetch(`${FIRESTORE_BASE}/students?${params.toString()}`, {
        headers: { Authorization: `Bearer ${idToken}` }
      });
      if (!r.ok) throw new Error(`Firestore read failed (${r.status})`);
      const json = await r.json();
      for (const d of json.documents || []) records.push(decodeFsDocument(d));
      if (!json.nextPageToken) break;
      pageToken = json.nextPageToken;
    }
    const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
    const filename = `cbcc-students-backup-${stamp}.${format}`;
    const dbDocPrefix = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
    void fetch(`https://firestore.googleapis.com/v1/${dbDocPrefix}:commit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: `${dbDocPrefix}/systemBackups/bkp_manual_${Date.now()}`,
              fields: {
                totalRecords: encodeFsValue(records.length),
                backupStatus: encodeFsValue("COMPLETED"),
                storageLocation: encodeFsValue(`admin-local-download/${filename}`),
                format: encodeFsValue(format.toUpperCase()),
                triggeredBy: encodeFsValue("MANUAL_ADMIN")
              }
            },
            updateTransforms: [{ fieldPath: "backupDate", setToServerValue: "REQUEST_TIME" }]
          }
        ]
      })
    });
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    if (format === "json") {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.send(JSON.stringify({
        institution: "Cox's Bazar City College",
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        totalRecords: records.length,
        records
      }, null, 2));
      return;
    }
    const cols = ["roll", "name", "registration", "board", "group", "previousYear", "previousGPA", "hasSupplementary", "supplementaryYear", "latestGPA", "resultChanged", "resultStatus", "dataMismatchFlag"];
    const esc = (v) => {
      const s = v === null || v === void 0 ? "" : String(v);
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [cols.join(",")];
    for (const r of records) lines.push(cols.map((c) => esc(r[c])).join(","));
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.send(lines.join("\n"));
  } catch (err) {
    console.error("Export backup error:", err);
    res.status(502).json({ error: "Failed to export backup snapshot." });
  }
});
var distDir = path.resolve(__dirname, "dist");
var publicDir = path.resolve(__dirname, "public");
var useDist = fs.existsSync(path.join(distDir, "index.html"));
app.use("/css", express.static(path.join(publicDir, "css")));
app.use("/js", express.static(path.join(publicDir, "js")));
app.use("/images", express.static(path.join(publicDir, "images")));
app.use("/vendor", express.static(path.join(publicDir, "vendor")));
app.get(["/", "/index.html"], (_req, res) => {
  const target = useDist ? path.join(distDir, "index.html") : path.join(__dirname, "index.html");
  res.sendFile(target);
});
app.get(["/admin", "/admin/", "/admin.html"], (_req, res) => {
  const target = useDist ? path.join(distDir, "admin.html") : path.join(__dirname, "admin.html");
  res.sendFile(target);
});
app.get(["/admin-dashboard", "/admin-dashboard/", "/admin-dashboard.html"], async (req, res) => {
  const session = await resolveAdminSession(req);
  if (!session) {
    res.redirect(302, "/admin.html");
    return;
  }
  const target = useDist ? path.join(distDir, "admin-dashboard.html") : path.join(__dirname, "admin-dashboard.html");
  res.setHeader("Cache-Control", "no-store");
  res.sendFile(target);
});
if (useDist) {
  app.use(express.static(distDir, { index: false }));
}
app.use((_req, res) => {
  res.status(404).send("Page not found");
});
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Cox's Bazar City College Result Portal running on http://0.0.0.0:${PORT}`);
});
