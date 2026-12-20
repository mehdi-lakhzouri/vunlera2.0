# Vunlera IA frontend

Next.js (App Router) console for the API in [`backend-next/`](../backend-next).

## Development

Needs Node 22+, pnpm, and a running `backend-next`.

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

The app's origin (`http://localhost:3000`) must be listed in the API's
`TRUSTED_ORIGINS`.

## Scripts

| Command          | Purpose                                                       |
| ---------------- | ------------------------------------------------------------- |
| `pnpm dev`       | Development server                                            |
| `pnpm build`     | Production build                                              |
| `pnpm lint`      | ESLint                                                        |
| `pnpm typecheck` | Route types, then TypeScript                                  |
| `pnpm test`      | Unit and component tests                                      |
| `pnpm api:types` | Regenerate `lib/api/schema.d.ts` from the Swagger of the API  |

## Where things are

- `lib/api/` – HTTP client, error messages, query keys and one module of
  TanStack Query hooks per resource. Types come from the generated schema.
- `lib/auth/` – Better Auth client, session hook, reauthentication and the one
  map of what each role may do. The API stays the authority.
- `components/auth/` – Guard, authentication forms and their shared background.
- `components/ui/` – shadcn/ui. Add components with
  `pnpm dlx shadcn@latest add <name>`.

The API's contract is described in
[`backend-next/docs`](../backend-next/docs).
