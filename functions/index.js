/**
 * Cox's Bazar City College - HSC Supplementary Result Portal
 * Automatic Monthly Firestore Backup & Authorized Restore Cloud Functions
 *
 * Schedule: 1st day of every month at 02:00 AM (Asia/Dhaka) via Cloud Scheduler.
 * Destination: Private Firebase Cloud Storage bucket under backups/monthly/YYYY-MM/
 * Metadata: Logged to Firestore collection `systemBackups`.
 *
 * IMPORTANT: Deploy this functions directory with Firebase CLI on a Blaze-enabled
 * Firebase project. Never store backup files in publicly accessible paths.
 */

const crypto = require('crypto');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onCall, HttpsError } = require('firebase-functions/v2/https');

const DATABASE_ID = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-ca491563-0aa9-4ced-9652-7f9f48a6c36d';
const ADMIN_EMAIL = process.env.ADMIN_BOOTSTRAP_EMAIL || 'sajondey102@gmail.com';
const COLLECTION_STUDENTS = 'students';
const COLLECTION_BACKUPS = 'systemBackups';
const COLLECTION_ADMINS = 'admins';

initializeApp();
const db = getFirestore(DATABASE_ID);

function escapeCsvCell(value) {
  const raw = value === null || value === undefined
    ? ''
    : (typeof value === 'object' ? JSON.stringify(value) : String(value));
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function buildCsvExport(records) {
  const headers = [
    'roll', 'name', 'registration', 'board', 'institution', 'eiin', 'group',
    'fatherName', 'motherName', 'session', 'candidateType',
    'previousYear', 'previousGPA', 'previousLetterGrade', 'previousTotalMarks', 'previousResultStatus',
    'hasSupplementary', 'supplementaryYear', 'latestGPA', 'supplementaryLetterGrade',
    'supplementaryTotalMarks', 'supplementaryResultStatus',
    'resultChanged', 'resultStatus', 'dataMismatchFlag', 'dataMismatchNote',
    'previousSubjects', 'supplementarySubjects',
  ];
  const lines = [headers.join(',')];
  for (const record of records) {
    lines.push(headers.map((h) => escapeCsvCell(record[h])).join(','));
  }
  return lines.join('\n');
}

async function verifyAdminCaller(auth) {
  if (!auth || !auth.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const email = auth.token && auth.token.email;
  const verified = auth.token && auth.token.email_verified === true;
  if (!verified || typeof email !== 'string') {
    throw new HttpsError('permission-denied', 'A verified administrator email is required.');
  }
  if (email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const adminDoc = await db.collection(COLLECTION_ADMINS).doc(auth.uid).get();
  if (!adminDoc.exists) {
    throw new HttpsError('permission-denied', 'Caller is not an authorized administrator.');
  }
  return true;
}

async function runStudentBackup(triggeredBy) {
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const prefix = `backups/monthly/${yyyy}-${mm}/students-${stamp}`;

  const bucket = getStorage().bucket();
  const backupRef = db.collection(COLLECTION_BACKUPS).doc(`bkp_${stamp}`);

  try {
    const snap = await db.collection(COLLECTION_STUDENTS).get();
    const records = snap.docs.map((doc) => {
      const data = doc.data();
      return {
        ...data,
        updatedAt: data.updatedAt && typeof data.updatedAt.toDate === 'function'
          ? data.updatedAt.toDate().toISOString()
          : (data.updatedAt || null),
      };
    });

    const jsonPayload = JSON.stringify({
      institution: "Cox's Bazar City College",
      exportedAt: now.toISOString(),
      databaseId: DATABASE_ID,
      totalRecords: records.length,
      records,
    }, null, 2);

    const csvPayload = buildCsvExport(records);
    const checksum = crypto.createHash('sha256').update(jsonPayload).digest('hex');

    await bucket.file(`${prefix}.json`).save(jsonPayload, {
      contentType: 'application/json; charset=utf-8',
      metadata: {
        cacheControl: 'private, no-store',
        metadata: { checksum, totalRecords: String(records.length), triggeredBy },
      },
    });

    await bucket.file(`${prefix}.csv`).save(csvPayload, {
      contentType: 'text/csv; charset=utf-8',
      metadata: {
        cacheControl: 'private, no-store',
        metadata: { totalRecords: String(records.length), triggeredBy },
      },
    });

    const storageLocation = `gs://${bucket.name}/${prefix}.{json,csv}`;
    await backupRef.set({
      backupDate: FieldValue.serverTimestamp(),
      totalRecords: records.length,
      backupStatus: 'COMPLETED',
      storageLocation,
      format: 'JSON+CSV',
      triggeredBy,
      checksum,
    });

    return { backupId: backupRef.id, totalRecords: records.length, storageLocation, checksum };
  } catch (error) {
    await backupRef.set({
      backupDate: FieldValue.serverTimestamp(),
      totalRecords: 0,
      backupStatus: 'FAILED',
      storageLocation: `gs://${bucket.name}/${prefix}`,
      format: 'JSON+CSV',
      triggeredBy,
      checksum: '',
    });
    throw error;
  }
}

/**
 * Automatic Monthly Scheduled Backup
 * Runs on the 1st of every month at 02:00 Asia/Dhaka via Cloud Scheduler.
 */
exports.monthlyStudentBackup = onSchedule(
  {
    schedule: '0 2 1 * *',
    timeZone: 'Asia/Dhaka',
    region: 'asia-southeast1',
    memory: '512MiB',
    timeoutSeconds: 300,
    retryCount: 2,
  },
  async () => {
    await runStudentBackup('SCHEDULED');
  },
);

/**
 * Authorized Manual Backup Trigger (Admin Only)
 */
exports.triggerManualBackup = onCall(
  { region: 'asia-southeast1', memory: '512MiB', timeoutSeconds: 300 },
  async (request) => {
    await verifyAdminCaller(request.auth);
    return runStudentBackup('MANUAL_ADMIN');
  },
);

/**
 * Authorized Restore Procedure (Admin Only, Explicit Confirmation Required)
 * Restores student records from a verified JSON archive in private Cloud Storage.
 */
exports.restoreFromBackup = onCall(
  { region: 'asia-southeast1', memory: '1GiB', timeoutSeconds: 540 },
  async (request) => {
    await verifyAdminCaller(request.auth);
    const { backupPath, confirmRestore } = request.data || {};
    if (confirmRestore !== true) {
      throw new HttpsError('failed-precondition', 'Explicit confirmRestore: true is required.');
    }
    if (typeof backupPath !== 'string' || !/^backups\/monthly\/\d{4}-\d{2}\/[a-zA-Z0-9._\-]+\.json$/.test(backupPath)) {
      throw new HttpsError('invalid-argument', 'Invalid backup archive path.');
    }

    const bucket = getStorage().bucket();
    const [contents] = await bucket.file(backupPath).download();
    const parsed = JSON.parse(contents.toString('utf8'));
    if (!parsed || !Array.isArray(parsed.records)) {
      throw new HttpsError('data-loss', 'Backup archive does not contain a valid records array.');
    }

    const chunkSize = 400;
    let restoredCount = 0;
    for (let i = 0; i < parsed.records.length; i += chunkSize) {
      const batch = db.batch();
      const slice = parsed.records.slice(i, i + chunkSize);
      for (const rec of slice) {
        if (!rec || typeof rec.roll !== 'string' || !/^\d{5,10}$/.test(rec.roll)) continue;
        batch.set(db.collection(COLLECTION_STUDENTS).doc(rec.roll), {
          ...rec,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: request.auth.uid,
        }, { merge: true });
        restoredCount += 1;
      }
      await batch.commit();
    }

    return { restoredCount, source: backupPath };
  },
);
