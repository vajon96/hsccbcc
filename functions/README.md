# Cox's Bazar City College — Automatic Monthly Backup Functions

These Firebase Cloud Functions run on **Cloud Scheduler** (not browser JavaScript) to back up the Firestore `students` collection every month to private Firebase Cloud Storage.

## Schedule
- **Function**: `monthlyStudentBackup`
- **Cron**: `0 2 1 * *` (1st of every month at 02:00 AM `Asia/Dhaka`)
- **Output**: Private `gs://<bucket>/backups/monthly/YYYY-MM/students-<timestamp>.json` and `.csv`
- **Audit Log**: Recorded in Firestore `systemBackups` with `backupDate`, `totalRecords`, `backupStatus`, `storageLocation`, `format`, `triggeredBy`, and SHA-256 `checksum`.

## Deployment Steps
1. Upgrade the Firebase project to the **Blaze** (pay-as-you-go) plan so Cloud Functions and Cloud Scheduler can be deployed.
2. Enable Cloud Scheduler, Cloud Functions, and Firebase Storage APIs in Google Cloud Console.
3. From the repository root:
   ```bash
   cd functions && npm install && cd ..
   firebase deploy --only functions,storage,firestore:rules,firestore:indexes
   ```
4. To create the initial admin credential (`CBCCHSC-SAJON-001`) with a unique high-entropy password:
   - Open **Firebase Console → Authentication → Sign-in method** and enable **Email/Password**.
   - Add the administrator email (`sajondey102@gmail.com` mapped to `CBCCHSC-SAJON-001`) with a strong password stored safely in your password manager — never commit passwords to code.
   - Add a document in Firestore collection `admins/{uid}` with `{ uid, adminId: "CBCCHSC-SAJON-001", email, role: "SUPER_ADMIN" }`.

## Authorized Restore Procedure
1. Verify the target backup archive path in the Admin Panel **Monthly Backups** tab.
2. Call `restoreFromBackup({ backupPath, confirmRestore: true })` from an authenticated admin session.
3. Confirm restored record count and keep the previous backup intact for rollback.

## Developer Attribution
© 2026 Cox's Bazar City College – HSC Supplementary Result Portal  
Developed & Designed by **Sajon Dey** — Website Developer & Project Creator  
Official Facebook: https://www.facebook.com/sajon.dey.bd  
All Rights Reserved.
