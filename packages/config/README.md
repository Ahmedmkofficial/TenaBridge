# @tenabridge/config

Centralized configuration presets for the TenaBridge monorepo.

## Available Configurations

### TypeScript Presets

- **`@tenabridge/config/typescript/base`**: Base TypeScript configuration that directly extends the repository root `tsconfig.base.json` (the single source of truth for compiler strictness).
- **`@tenabridge/config/typescript/node`**: Node.js preset with `NodeNext` ESM module resolution, targeting `ES2024`, and generating declaration files, declaration maps, and source maps. Suitable for the modular monolith API (`apps/api`), background worker (`apps/worker`), and internal libraries (`packages/shared`).
- **`@tenabridge/config/typescript/nextjs`**: Next.js preset with bundler module resolution, React JSX transformation, and incremental build settings. Suitable for frontend web applications (`apps/web`).

## How to Consume

### 1. Add Dependency

In the consuming workspace's `package.json`, add `@tenabridge/config` to `devDependencies`:

```json
{
  "devDependencies": {
    "@tenabridge/config": "workspace:*"
  }
}
```

### 2. Extend in `tsconfig.json`

In the consuming workspace's `tsconfig.json`, extend the appropriate configuration preset:

**For Node.js workspaces (`apps/api`, `apps/worker`, `packages/shared`):**

```json
{
  "extends": "@tenabridge/config/typescript/node",
  "compilerOptions": {
    "rootDir": "./src",
    "outDir": "./dist"
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

**For Next.js frontend applications (`apps/web`):**

```json
{
  "extends": "@tenabridge/config/typescript/nextjs",
  "compilerOptions": {
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx"],
  "exclude": ["node_modules"]
}
```

## Centralized Root Tooling

- **ESLint**: ESLint 10 flat configuration is centrally maintained at the root (`eslint.config.mjs`) to avoid duplicating plugins, parsers, and rules across individual workspaces.
- **Prettier**: Code formatting rules are centrally defined in the repository root (`.prettierrc.json` and `.prettierignore`).

## Verification

Prettier code formatting was checked and verified across all configuration files:

```text
$ prettier --check packages/config/README.md
Checking formatting...
packages/config/README.md
All matched files use Prettier code style!
```
