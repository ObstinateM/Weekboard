# weekboard

pnpm monorepo: `packages/domain` (schemas, parser, HttpApi contract shared by both sides), `apps/api` (Effect HttpApi on Postgres, password and OIDC sessions, serves the built SPA), `apps/web` (React + shadcn, TanStack Query over the typed Effect client), `apps/raycast` (Raycast extension over the same client, with an API token), `e2e` (Playwright against the production build).

- Style every shadcn primitive in `apps/web/src/components/ui` directly; check for an existing shadcn component before writing a new one.
- Keyboard handling lives in `apps/web/src/hooks/useKeyboard.ts`; h/j/k/l use DOM geometry from `lib/spatial.ts`, so any new task list must render cards with `data-task-card` and wrap columns in `data-col`.
- Behaviour changes come with tests: parser logic in `packages/domain/src/*.test.ts`, endpoints in `apps/api/test` (real Postgres, in-process server), user flows in `e2e/tests`.
- Conventional commits.

# Learning more about Effect

This repository uses the Effect Typescript library.

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the
guide doesn't cover, search through the source code in `node_modules/effect/src`.
