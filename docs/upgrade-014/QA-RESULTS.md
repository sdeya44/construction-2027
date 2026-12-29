# 0.14.0 verification results | 26 December 2026

| Run | Result |
|---|---|
| Full npm test | 914 passed; 152 skipped; 47 files passed, 1 skipped |
| Live CAD / unified batch suite | 96 passed, no skips (overlaps with the full suite; do not sum) |
| Focused recipe suite including packaged example | 12 passed, 3 live cases skipped |
| Final TypeScript type check | Passed |
| Final standard and standalone builds | Passed |
| Final browser automation with local CAD server | Both native and CAD scenarios passed |

The full regression and live CAD runs precede the final presentation-only UI refinements, iframe security fix and added example test. Final builds, typecheck, example test and browser scenarios cover those subsequent changes. Earlier failed tests revealed a circular module dependency and legacy case alias handling; both were corrected before the successful full test. Browser automation exposed a frame-denial header and passed following the restricted same-origin change. Build logs include expected bundler warnings.

Live CAD testing used actual local Python/OCP, not mocked solids. The integration route suite verifies 50 supported catalog mappings; 83 additional cards are standalone CAD templates, not verified project insertion routes. Demo example contains no design loads and is not a structural design.

This is a development release, not an engineering certification. The directional dependency graph is not a general bidirectional nonlinear sketch solver. The 2 geometry providers still exist underneath the common recipe/assembly system. Skipped tests and untested environments are not counted as passes. No independent full Eurocode revalidation, clean Windows install, exhaustive geometry/erection/access checks, or production release approval was performed. Direct feature edits require independent engineering review; a successful geometric predicate does not imply strength or code compliance.
