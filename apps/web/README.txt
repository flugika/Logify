Unzip at the repo root. Then in apps/web/package.json change ONE script:

  "test:db": "node scripts/check-db.mjs && cross-env SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres vitest run --project db"

(check-db.mjs uses the same default URL; if you override SUPABASE_DB_URL put it in the environment so both see it.)
