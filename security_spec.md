# Security Specification & Hardened Rules Audit

## 1. Data Invariants
- `students/{roll}`: Document ID MUST equal `roll` (`^[0-9]{5,10}$`). Public users may perform exact single-document `get` by roll only; collection `list` is strictly restricted to verified administrators. Deletes are permanently disabled.
- `resultAccessLogs/{logId}`: Immutable audit records readable only by verified administrators. Creation requires an existing `students/{roll}` document, `accessStatus == 'VIEWED'`, strict enum `resultType`, and server-enforced `accessedAt == request.time`.
- `systemBackups/{backupId}`: Immutable backup metadata readable and creatable only by verified administrators (or Cloud Functions Admin SDK). Archive blobs in Storage are locked (`allow read, write: if false;` to client SDKs).
- `importBatches/{batchId}`: Immutable record of validated Excel imports readable and creatable only by verified administrators.
- `admins/{uid}`: Read-only membership registry; clients cannot create, update, or delete admin memberships.

## 2. Red Team Payload Checks ("Dirty Dozen")
1. Public `list` on `students` → DENIED (`isAdmin()` required).
2. Public `get` on `students/117670;drop` → DENIED (`isValidId` + `isValidRoll`).
3. Public `get` on `students/123` (too short) → DENIED (`roll.size() >= 5`).
4. Public `create`/`update`/`delete` on `students/{roll}` → DENIED (`isAdmin()` required; `delete` always `false`).
5. Shadow field injection (`isAdmin: true` or `extraField`) on `students` create/update → DENIED (`hasOnly` allowlist).
6. Unverified email spoofing admin email (`email_verified: false`) → DENIED (`isVerifiedEmail()`).
7. Changing `roll` field during `students` update → DENIED (`incoming().roll == existing().roll`).
8. Unbounded `previousSubjects` array (> 20 items) → DENIED (`size() <= 20`).
9. Public `get`/`list` on `resultAccessLogs` → DENIED (`isAdmin()` required).
10. Forged access log for non-existent roll `999999` → DENIED (`exists(/databases/.../students/999999)`).
11. Backdated client timestamp on `resultAccessLogs` or `students` → DENIED (`== request.time`).
12. Public `read`/`write` on `systemBackups`, `importBatches`, or `storage://backups/**` → DENIED.

## 3. Application-Level Safeguards
- **Dataset Exposure Prevention**: Raw attachment file under `public/assets/aistudio/` is explicitly blocked (`403 Forbidden`) by Express middleware and never served publicly.
- **Rate Limiting**: `/api/result/:roll` is rate-limited (25 requests / 15 min per IP) to prevent automated roll enumeration.
- **XSS Prevention**: All student names, subjects, marks, and logs are rendered using DOM `textContent` / safe HTML escaping.
- **Credential Safety**: Zero hardcoded admin passwords, API secrets, or Firebase Admin SDK keys in frontend or repository files.
- **Excel Upload Safety**: `.xlsx`/`.xls` files are parsed in memory with strict file size/extension validation; duplicate rolls, missing fields, and registration/institution mismatches are flagged before explicit overwrite confirmation.
