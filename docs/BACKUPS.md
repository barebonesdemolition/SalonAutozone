# Database backups

Every night at 02:00 a GitHub Action (`.github/workflows/backup.yml`) copies the live
database, locks the copy with your passphrase (AES-256) and keeps it for 30 days.

The repository is public, so backups are never stored unlocked. Without the passphrase
nobody, including you, can open them. Keep the passphrase somewhere safe (a password
manager or written down at the office).

## Set up (once)

In GitHub: the repository > **Settings** > **Secrets and variables** > **Actions** >
**New repository secret**. Add two:

| Name | Value |
|---|---|
| `BACKUP_DATABASE_URL` | The Neon connection string (Neon > your project > Connect). The same one Render uses works. |
| `BACKUP_PASSPHRASE` | A long passphrase, 16+ characters, only you know. |

To test straight away: **Actions** > **Nightly database backup** > **Run workflow**.
A green tick and a file named `salonautozone-YYYY-MM-DD` under the run means it worked.

## Restore

1. Download the backup file from the run (it arrives as a .zip; unzip it).
2. Unlock it: `gpg --decrypt salonautozone-YYYY-MM-DD.dump.gpg > backup.dump`
   (it asks for the passphrase).
3. Make a NEW Neon branch or database to restore into, so nothing live is overwritten.
4. `pg_restore --no-owner --no-privileges --dbname="<new database connection string>" backup.dump`
5. Check the data, then point Render's `DATABASE_URL` at it if you want to switch over.
