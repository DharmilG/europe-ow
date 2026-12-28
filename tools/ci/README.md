# tools/ci

CI workflow definitions. The canonical copy of each workflow lives here;
GitHub Actions requires an identical mirror under `.github/workflows/`
(that mirror is what actually runs — edit both, or edit here and copy over).

| File                       | Runs on                    | Steps                          |
|----------------------------|----------------------------|--------------------------------|
| `validate-schemas.yml`     | push / PR touching schemas, style-lock, textures, tooling, package sources | `npm ci`, `npm run validate`, `npm test` |

Local equivalent (no CI needed):

```
npm install
npm run validate
npm test
```

Node 20+ is required (see `engines` in the root `package.json`).
