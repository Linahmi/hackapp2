# Procora

AI-powered procurement platform built with Next.js, Drizzle ORM, and Neon Postgres.

## Getting started

```bash
bun install
cp .env.example .env.local   # fill in the required values
bun run db:migrate           # new, empty database only
bun run dev
```

Use your own database. Never run `db:migrate` or `db:push` against the live one: see [migrations](docs/SETUP.md#migrations).

`.env.example` lists every setting. The database, Google sign-in, Exa and Gemini are required; email and file storage are optional.

## Checks

```bash
bun run test
bunx next typegen && bunx tsc --noEmit
```

The tests need no credentials and call no outside service. CI runs them on every push and applies all migrations to an empty database.

Scoring document reading calls the real model and costs a little: see [evals/quotations](evals/quotations/README.md).

## Documentation

- [Setup](docs/SETUP.md): Vercel, Neon, Mailgun, file storage, rollback
- [Status](docs/STATUS.md): what works, what is unproven, known bugs and risks
- [Benchmarks](docs/BENCHMARKS.md): measured results, baselines and failures
- [Security](docs/SECURITY.md): what is protected, from whom, and what is still open
- [Decisions](docs/DECISIONS.md): why the main parts are built this way

## Tech stack

- **Next.js 16**: App Router, React Server Components
- **Drizzle ORM and Neon**: Postgres
- **better-auth**: email and password, Google sign-in
- **Mailgun**: RFQs, approval requests, supplier confirmations
- **AWS SDK v3**: private uploads and downloads on R2 or S3
- **Exa**: supplier search
- **Gemini**: reads purchase requests and quotation documents
