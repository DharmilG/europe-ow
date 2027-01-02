# tools/ci

CI workflow definitions. The canonical copy of each workflow lives here;
GitHub Actions requires an identical mirror under `.github/workflows/`
(that mirror is what actually runs — edit both, or edit here and copy over).

| File                       | Runs on                    | Steps                          |
|----------------------------|----------------------------|--------------------------------|
| `validate-schemas.yml`     | push / PR touching schemas, style-lock, textures, apps/web, slices, tooling, package sources | `npm ci`, validate, typecheck, test, check:fixture, build:web |
| `engine-core.yml`          | push / PR touching `packages/engine-core/**` | apt cmake+g++, CMake configure/build, `ctest` (native build-check) |

Local equivalent (no CI needed):

```
npm install
npm run validate
npm test
```

Node 24+ is required (see `engines` in the root `package.json`) for native TypeScript test imports and zstd compression. Both workflows use Node 24.
