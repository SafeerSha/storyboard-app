# REQly Release Tracking Rule

Whenever the user asks to **commit**, **push**, or **prepare a release** (e.g., prompts containing `"commit"`, `"push"`, `"release"`, or `"ship"`), follow these steps before completing the git action:

1. **Append a dated entry to `CHANGELOG.md`** (newest entry at the top, right below the intro):
   - Include local date & time in ISO-like format: `## [vX.Y.Z] — YYYY-MM-DD HH:mm`
   - Group concise, user-friendly bullet points under **New**, **Improved**, **Fixed**, or **Security**.
   - Never include secrets, internal credentials, raw stack traces, or sensitive customer data.

2. **Update `lib/releases/next-release.json`** (which auto-fills the Super Admin **Create App Release** form at `/settings?tab=releases`):
   ```json
   {
     "version": "0.2.1",
     "title": "Short headline for this release",
     "summary": "Brief Play Store–style summary of what changed.",
     "audience": "all",
     "updatedAt": "2027-01-02T00:44:00+05:30",
     "changes": [
       { "type": "added", "text": "User-facing description of what was added" },
       { "type": "fixed", "text": "User-facing description of what was fixed" }
     ]
   }
   ```
   - Allowed `type` values: `"added"` | `"improved"` | `"fixed"` | `"security"`.
   - Allowed `audience` values: `"all"` | `"internal"` | `"client"` | `"team"`.
   - Auto-increment `version` relative to the highest version in `CHANGELOG.md` / `package.json`:
     - Patch bump (`x.y.Z`) for bug fixes / small tweaks
     - Minor bump (`x.Y.0`) for new features
     - Major bump (`X.0.0`) only when explicitly requested
   - Keep `changes[].text` plain text (no HTML), concise, and max 300 characters each.
   - **Write for end users, not developers:** Keep notes simple and non-technical (Play Store style). Avoid file names, component names (e.g. `SearchableSelect`), API routes, DB tables, hooks, or code jargon. Focus on what the user can now do or what feels better/fixed.
   - **Auto-publish on deploy:** The backend automatically publishes `lib/releases/next-release.json` on startup if that `version` does not exist yet in the database (it never overwrites an existing release, so admin edits are always preserved). Always bump `version` when preparing a new release.
   - If the previous `next-release.json` was not yet published and the new commit is part of the same unreleased version, **merge** the new bullet items into `changes` instead of overwriting them.
