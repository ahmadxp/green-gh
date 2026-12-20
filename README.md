# GitHub Auto Commit

Small coding exercises, committed on a schedule. Wdsr ui dashboard included.

Each commit adds one JavaScript exercise with its test —
`src/<category>/<name>.js` + `test/<category>/<name>.test.js` — rotating
through arrays, strings, math, objects, utils, dates, and more.
40 exercises, then refactor and test passes. Occasional README index updates.

Modes: **Coding practice** (default), **Coding + notes**, **Daily log**.

No dependencies. Node.js 18+.

## Run

```bash
npm start        # PORT env var, default 8892
```

Open the dashboard, create an admin password, fill in Settings.

## Setup

1. Create a target repo (e.g. `coding-practice`) **with a README**.
   Keep it separate from this app's repo.
2. Create a fine-grained GitHub token: target repo only,
   **Contents: Read and write**.
3. In Settings: target repo, author name, author email
   (must match a verified GitHub email), token, times, timezone.
4. **Test connection**, then **Commit now**. Check the target repo.
5. Enable auto commit and save.

## Notes

- The scheduler runs inside the app. The dashboard can stay closed;
  the server just needs to stay up.
- Missed slots today run once after a restart.
- Settings and the token live in `config.json` in the data directory
  (`~/.github-auto-commit/` by default), outside the app folder,
  so redeploys keep your setup.
- Contributions count on the default branch with a verified author
  email. Private target repo? Enable private contributions on your
  GitHub profile.
- Max 5 commits a day. No backdating.
