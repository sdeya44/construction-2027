# QA 9.4.0
- TypeScript typecheck: PASS.
- Standalone and bundled Vite builds: PASS. Existing manifold node:module externalization warning, and bundled size warning remain.
- New real browser test tests/e2e/cad-workspace.py: PASS. Actual WebGL canvas + actual SVG, non-overlap of relevant source and dimension tags on base connection, actual member readout, dimension 455→465→455 after undo, add plate/undo, single drawing focus, four views, combined view and smart model, unified catalog; zero page errors. Added plate default placement can collide in this base joint; original build gate reports it.
- Existing tests/e2e/connection-studio.py: PASS. Single editor, parametric rule learning, discard preserves joints, independent new draft, shared catalog, verified save and apply.
- Existing tests/e2e/unified-library.py: PASS. Actual thumbnail/enlarged in generated shed, incompatible template blocked, 143 CAD entries; archive/restore synchronized; explicit load vs browse; no project mutation from discard.
- Visual review of desktop 1600×1000 Chromium with WebGL, using base plate and actual free component. No fabricated UI. Full responsive device range not validated.
- Geometry, connection, model and library source unchanged (except UI view label positioning and viewport camera).

- Full unit test suite, npm test -- --maxWorkers=4 --testTimeout=45000: 1029 passed, 156 skipped (67 suites passed, 2 skipped); zero failed. See unit-tests.log.
