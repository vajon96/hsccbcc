# Cox's Bazar City College — HSC (Supplementary) Examination Result Portal 2026

A responsive, pure HTML5, CSS3, and Vanilla JavaScript web portal for **Cox's Bazar City College** backed by **Firebase Firestore**, **Firebase Authentication**, and **Cloud Functions** (scheduled monthly backups).

## Key Features
- **Student Roll Lookup**: Students enter only their HSC Roll Number to view their own record — never exposing the full database.
- **Result Categories**:
  - **Result Changed**: Side-by-side previous HSC marksheet and latest supplementary marksheet with subject-wise change highlights.
  - **Result Not Changed**: Clear `"Your Result Has Not Changed"` notice with previous marksheet only (no fabricated supplementary marksheet).
  - **Mismatch Protection**: Flags and withholds conflicting supplementary records (`713931`, `713933`) pending office verification.
- **A4 Portrait Print & Save as PDF**: Separate buttons to print Previous, Supplementary, or Both marksheets (separate A4 pages, zero navigation/buttons printed).
- **Bilingual Support**: Instant English / বাংলা toggle across the portal.
- **Admin Monitoring Console (`/admin.html`)**: Strictly read-only for student records, featuring access history analytics, Excel dataset import with duplicate/mismatch preview and explicit overwrite confirmation, and monthly cloud backup logs.

## Admin Account Setup (Separate from Developer Attribution)
- **Admin User ID**: `CBCCHSC-SAJON-001` (maps to verified Firebase Auth email `sajondey102@gmail.com`)
- **Security Note**: Passwords are **never** hardcoded in source code or documentation.
- To activate login:
  1. Open **Firebase Console → Authentication → Sign-in method** for project `encouraging-design-z6vd8`.
  2. Enable **Email/Password** sign-in.
  3. Add user `sajondey102@gmail.com` with your chosen strong password (and rotate the initial password after first login).
  4. Ensure the account email is marked verified (`email_verified: true`).

## Official Developer Attribution
© 2026 **COX'S BAZAR CITY COLLEGE – HSC SUPPLEMENTARY RESULT PORTAL**

- **Developed & Designed by**: **Sajon Dey**
- **Role**: Website Developer | Project Creator
- **Project**: Cox's Bazar City College – HSC Supplementary Result Portal
- **Official Facebook**: https://www.facebook.com/sajon.dey.bd

*All Rights Reserved.*
