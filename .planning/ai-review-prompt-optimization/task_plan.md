# Plan
1. Inspect instructions, DB workflow, review evidence, gateway and existing optimizer — complete.
2. Implement isolated suggestion generation, admin API, persistence and Prompt 优化 tab — complete.
3. Test evidence gating, rule isolation and write boundaries; run tests, typecheck, isolated build and HTTP checks — complete.

Constraints preserved: explicit final human conclusions only; paired rowRules; unknown coverage is not a miss; no apply/publish or business mutations; knowledge unchanged; retrieval testing deferred. No commits.

Verification: 113 tests passed, 0 failed; TypeScript clean; isolated production build .next-review-prompt-final passed; final server HTTP admin GET 200, nonmember 403, unauthenticated 401, apply rejected 400. Live no-evidence POST returned 200 with all rules insufficient, persisted result reread successfully. Migration applied and sync checksum updated.

Limitations: real gateway-backed suggestion quality/latency and browser interaction were not tested. Conservative gate intentionally excludes human-only rows even where alignment might later gain complete AI coverage metadata. Large evidence fails without truncation; generation is synchronous and all-or-nothing, so long multi-rule workloads may need retry and future batching. Natural retrieval testing explicitly deferred.
