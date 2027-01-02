## Language

Never write Japanese in this repository. Use English for code, comments, docs, scripts, tests, error messages, commit messages, branch names, and pull requests. The only exception is user-facing Japanese product text, such as `src/lib/i18n/ja.ts` and Japanese sample data.

## Database

Migrations only create or change tables, views and functions. Never insert, update or delete data in them. Data that every database needs goes in `supabase/data.sql`, which must be safe to run again. Sample data goes in `scripts/`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
