# Verification | 0.15.0 | 26 December 2026

| Run | Actual result |
|---|---|
| Full application regression | 921 passed, 153 skipped; 48 files passed, 1 skipped |
| Final targeted Geometry Lab suite, K27_LIVE=1 | 9 passed, zero skips |
| Final TypeScript check | Passed |
| Final standard and single-file build | Passed |
| Final actual Chromium browser acceptance | Passed, both workflows |
| Browser evidence export | 9 candidates, exactly 18 builds, 2 successful candidates, deterministic winner 8 |

Full regression started before the last minor lab changes (minimum step guard, constraint count guard, visual table/labels/default incremental expression) and two additional focused tests. These subsequent changes are covered by the final nine-test targeted suite, final TypeScript/build checks and final browser replay; they are not claimed as a second full regression. The targeted tests overlap with the full regression, so numbers are not summed. CAD service OCP test executed actual remote/local Python geometry generation, not mocks. Initial false assertion on floating point gross weight corrected to an appropriate numerical tolerance before the successful runs. Previous logs retained for traceability.

## Acceptance of one focused feature
- Both HEB300/HEB400 are built for every candidate in the native demonstration. Actual required/observed values and outline coordinates saved in demo-evidence.json.
- Equality tolerance, invalid grid, duplicate adjustments, locks, previous limits, infeasibility, cancellation and stale revision handling tested.
- Actual adjustable template parameter, CAD parameter, user variable and direct feature drive exercised. Rank by total or worst profile gross plate mass. OCP case regenerates thickness 25/30 mm from the same equation for HEB300/HEB400 in a test fixture.
- Previously authored predicates remain binding. On a synthetic loaded project the final application rejects a geometric feature edit without a required strength conclusion.
- Browser test opens the packaged example, loads the demo, searches all 9 alternatives, inspects HEB400's actual metrics, exports evidence, verifies failed alternatives are not applicable, and applies a feasible alternative with all three constraints and two driving equations retained.

## Reproduce (development environment)
```sh
npm install --legacy-peer-deps
npm run typecheck
npm test
K27_LIVE=1 npx vitest run tests/synthesis.test.ts --reporter=verbose
npm run build
npm run build:single
CHROMIUM_EXECUTABLE=/path/to/chromium python tests/e2e/geometry-lab.py
```
The live test requires local Python OCP and numpy. The packaged Windows launcher has not been checked on a clean Windows machine. Browser test is a standalone native-workflow acceptance; the live OCP test exercises the CAD search backend and application transaction, not the complete CAD Lab interaction in a browser.

## Open items
Bounded finite search of a selected topology and actual declared section scenarios. Not a continuous/bidirectional constraint solver; no new structural/EC verification or production authorization. Geometry objective does not establish strength, stiffness, execution, site access or fabrication economy. Alternative scenarios intentionally omit loads; application revalidates on the full original project. Geometry and strength checks remain those available in 0.14 plus explicit measured predicates; no guarantee of exhaustive geometry or every limit state. See GEOMETRY-LAB.md.
