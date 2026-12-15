# issue-fixes — Project Ledger

## Project
- project-name: issue-fixes
- artifacts-dir: docs
- develop-branch: develop
- current-milestone: 3

## Milestones
| # | Name | Status  | Branch | Merge commit | Notes |
|--:|------|---------|--------|--------------|-------|
| 1 | Test harness | done | milestone/1-test-harness (deleted) | 23b7498 | archive tag archive/issue-fixes-m1 |
| 2 | Type safety and CI | done | milestone/2-type-safety-ci (deleted) | 02f70cb | archive tag archive/issue-fixes-m2 |
| 3 | Player decision logic | pending |  |  |  |
| 4 | Run loop and workers | pending |  |  |  |
| 5 | Statistics and betting | pending |  |  |  |
| 6 | UI behaviour | pending |  |  |  |
| 7 | Strategy chart coverage | pending |  |  | Precondition: owner supplies 20 chart JSON files before this milestone starts |
| 8 | Cleanup, strictness and docs | pending |  |  |  |

## Events
<!-- lead-developer appends: milestone | event (planned / phase N done / evaluated /
     merged / escalated) | detail — for planned and phase N done, detail carries each
     agent invocation's reported tokens, tool uses, and duration -->
m1 | planned | planner: 79748 tokens, 24 tool uses, 274.5s
m1 | phase 1 done | decomposer: 74415 tokens, 23 tool uses, 322.6s; supervisor: 49891 tokens, 22 tool uses, 306.1s (needs-human: manual hot-path item) + resume 28311 tokens, 3 tool uses, 29.7s; 7 steps, s6 1 retry
m1 | escalated | phase 1 manual DoD item (Deck hot path allocation-neutral) confirmed by owner 2026-12-14
m1 | evaluated | milestone DoD PASS 6/6
m1 | merged | squash 23b7498 on develop; archive/issue-fixes-m1
m2 | planned | planner: 80256 tokens, 32 tool uses, 338.0s
m2 | phase 1 done | decomposer: 93232 tokens, 25 tool uses, 346.3s; supervisor: 61342 tokens, 27 tool uses, 673.9s; 14 steps, 0 retries
m2 | evaluated | milestone DoD PASS 11/11; manual visual check confirmed by owner 2026-12-14
m2 | merged | squash 02f70cb on develop; archive/issue-fixes-m2
