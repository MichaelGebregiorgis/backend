# Switching from SQLite to Supabase

The backend is built on a **database abstraction layer** that makes switching to Supabase (PostgreSQL) a 3-step process — no code changes required.

## How It Works

```
backend/src/db/index.js     ← Entry point — picks SQLite or Postgres automatically
backend/src/db/sqlite.js    ← SQLite adapter (local development)
backend/src/db/postgres.js  ← PostgreSQL adapter (production / Supabase)
```

The selection is purely environment-variable-driven:

| Env Variable Set        | Database Used |
|-------------------------|---------------|
| None                    | SQLite        |
| `POSTGRES_URL=...`      | PostgreSQL    |
| `DATABASE_URL=...`      | PostgreSQL    |
| `SUPABASE_URL=...`      | Supabase (PostgreSQL) |

---

## Steps to Switch to Supabase

### 1. Create a Supabase project
Go to [supabase.com](https://supabase.com), create a new project, and note your project URL and API keys.

### 2. Run the migration
In your Supabase dashboard → **SQL Editor**, paste and run the contents of:
```
backend/src/db/migrations/001_init.sql
```

### 3. Set the environment variable
In your backend's `.env` file (or Railway/Render environment settings):

```env
# Option A: Supabase connection string (from: Project Settings → Database → Connection string)
DATABASE_URL=postgresql://postgres:[password]@db.[project-ref].supabase.co:5432/postgres

# Option B: Supabase URL (will use pg internally with ssl)
SUPABASE_URL=https://[project-ref].supabase.co
```

### 4. Restart the backend
```bash
cd backend && npm run dev
```

You'll see: `🔗 Database: PostgreSQL / Supabase` in the console.

---

## Data Migration from SQLite

To export existing orders from SQLite into Supabase:

```bash
# 1. Export SQLite data to JSON
cd backend && node -e "
import('sqlite3').then(({default: sqlite3}) => {
  const db = new sqlite3.Database('src/db_legacy/orders.db');
  db.all('SELECT * FROM orders', (err, rows) => {
    require('fs').writeFileSync('orders_export.json', JSON.stringify(rows, null, 2));
    console.log('Exported', rows.length, 'orders');
  });
});
"

# 2. Import into Supabase using the Supabase client or their import tool
```

---

## Supabase Row Level Security (RLS)

For production, enable RLS on your tables in Supabase and add policies:

```sql
-- Example: Only authenticated service role can write to orders
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow backend access" ON orders
  USING (true)  -- Your backend uses the service role key, which bypasses RLS
  WITH CHECK (true);
```

Use your **service role key** (not the anon key) in `DATABASE_URL` for the backend.
