# CircleCI: speed and credits (December 2026)

This page records how CircleCI got slow, what we measured, what we changed, what we tried and dropped, and why. The work is in [PR 151](https://github.com/samyakbhuta/ui-components/pull/151). Numbers come from CircleCI's own job timings and resource usage, read from the CircleCI API, unless a line says it's an estimate.

## Summary

| | Before (main, Dec 17) | After (PR 151) |
|---|---|---|
| Checks, push to green | about 6m45s | about 3m45s |
| Credits per run | about 160 | about 115 |
| Push that only merges main | full run | skipped (a few seconds) |
| Release tag | re-ran all tests, then staged | only builds and stages |
| Flaky browser tests | 2 known, retried often | fixed, no retries in the last runs |

The project is on CircleCI's **free plan**, and its builds draw from the **30,000 credits a month** for private work, not the 400,000 open-source allowance. Even after PR 151, this month's pace (about 15 runs a day) is around 45,000 credits a month, so the number of pushes is now the main lever. See [Pushing](#6-push-less-often) below.

## 1. The question: is CI getting slower?

Yes. Checks on main took:

| Date | Workflow time |
|---|---|
| Dec 5 | 2m47s |
| Dec 6 | 3m20s |
| Dec 7 | 3m36s |
| Dec 8 | 3m48s |
| Dec 13 | 4m11s |
| Dec 15 | 4m44s |
| Dec 16 | 7m17s |
| Dec 17 | 6m45s to 7m24s |

The big jump came on Dec 16, when 14 browser-test files changed in one day.

## 2. What we found

All of it was in the single `test` job, which ran every step one after another:

| Step | Dec 15 | Dec 17 |
|---|---|---|
| Setup (checkout, Node, `npm ci`) | ~10s | ~12s |
| Type-check | 8s | 12s |
| Build the package | 6s | 8s |
| Unit tests (Vitest) | 50s | 71s |
| Install Playwright's Chromium | 27s | 26s |
| Browser tests (Playwright) | **3m00s** | **4m33s** |

The browser tests were the problem, and the reason was **CPU overload**:

- Every job runs on a Docker **large** machine: 4 CPUs, 8 GB, **20 credits a minute**. (The config sets no `resource_class`; the project's default is large.)
- Playwright starts half as many workers as it thinks there are CPUs. Inside CircleCI's container it sees the host's CPUs, not the container's 4, so it started **18 workers**.
- CPU sat at **100%** for the whole job. The 341 browser tests added up to **71 minutes** of test time, about **12 seconds per test**, because 18 browsers were fighting over 4 cores.

Two tests also flaked often and were retried, adding 20 to 45 seconds each time:

- The front-page test (`home.spec.ts`, "leads to the chat demo and the docs page").
- The approval keyboard test (`approval.spec.ts`).

## 3. What we changed (PR 151), and why

### Playwright runs 4 workers in CI

`playwright.config.ts` sets `workers: ci ? 4 : undefined`. It matches the 4-CPU machine; local runs are unchanged.

- Browser tests: 4m31s to about 3m45s. The tests themselves now average about 2.4s each.
- CPU is still at 100% with 4 workers, so the machine is now the limit, not the overload.

This change exposed a weak test. `touch-targets.spec.ts` measured the phone Model sheet's rows while the sheet was still sliding in (43.99997px, not 44). With less contention it got there sooner. It now waits for the sheet's animations to finish before measuring.

### Unit tests and browser tests run as separate jobs

The one `test` job became two jobs that run side by side:

- `unit`: type-check, package build, unit tests (about 1m25s).
- `e2e`: browser tests (about 3m40s).

Nobody waits on `unit` any more, since it finishes well before `e2e`. Checks went from about 5m40s to about 4m.

The status checks on PRs are now `ci/circleci: unit` and `ci/circleci: e2e` instead of `ci/circleci: test`. main has no branch protection, so no required check needed changing.

### The two flaky tests were fixed at the cause

- **Front page:** the test checked the docs page's heading straight after clicking "All components". That page builds its heading from a big script, which took over 10 seconds on a busy machine, and the front page has the same heading, so the check could even pass on the wrong page. It now waits for each navigation to load (as `goto` does), then checks the address, then the heading.
- **Approval:** the docs page's tool-call and thinking demos announce for about 4 seconds after the page loads. ui-sdk's shared live region only says the last of announcements made within 100ms of each other, so a demo could talk over the approval's "Denied…" announcement. The approval tests now let those demos finish before they start.

Neither fix skips or weakens a check.

### `test-newest-ui-sdk` runs on a 2-CPU machine

It runs one spec file and finishes well before `e2e`. On `medium` (10 credits a minute) it costs about 14 credits instead of about 22.

### A push that only merges main skips the checks

Threads often merge main into their branch to resolve conflicts (usually the changelog). That push ran everything again, although main's own run and the branch's previous run had checked both sides. 21 of the project's first 199 runs were such merges.

A `skip-merge-of-main` step right after checkout halts each job, as a pass, when:

- the branch isn't `main`, and
- the commit message is git's own message for merging main: `Merge branch 'main'…` or `Merge remote-tracking branch 'origin/main'…`.

It goes by the message alone, because a shallow checkout can't count a commit's parents. A thread's own fix after a merge is a separate commit, so it still runs.

### Release tags only build and stage

A release tag used to run all the tests again before staging on npm. The tagged commit is main's merge commit, which already passed its checks, so the `release` workflow now only builds and stages. AGENTS.md's release steps now say to tag once main's checks pass.

### The slow-reply tests wait 1 second, not 5

The docs page's demo chat says "Still thinking" after `slow-after="5"` seconds. The two slow-reply tests set `slow-after` to 1 first, so they check the same line and buttons without sitting through 5 seconds (three runs counting the dark-mode one).

Other fixed waits in the tests were left alone. They check that something *doesn't* happen, like a question not moving on by itself within 700ms, and shortening them would weaken the test.

## 4. Tried and dropped

### Playwright's Docker image for the browser tests

The idea: `mcr.microsoft.com/playwright:v1.63.0-noble` already has Chromium and its system packages, which take about 26s to install on `cimg/base`.

The result: **pulling the image took 46 seconds**, more than it saves, because CircleCI doesn't keep it cached. Reverted to `cimg/base:current-24.04` with `setup-playwright`.

### Unit tests on a 2-CPU machine

The idea: `unit` finishes well before `e2e`, so a slower, half-price machine would cost no waiting.

The result: Vitest in jsdom is CPU-heavy. The unit tests took **196s instead of about 70s**, which cost about 40 credits instead of about 28. Reverted to large.

### Splitting the browser tests across 2 machines

CircleCI can already split the suite by past timings (`parallelism: 2`). It would bring checks to about 2.5 minutes, but each machine repeats setup and the site build, so it would cost more credits per run (about 175 instead of about 115). Not done, to stay on the free plan.

### CircleCI Smarter Testing: test impact analysis

The suites were already onboarded to Smarter Testing: both run through `circleci testsuite run` (`.circleci/test-suites.yml`) and upload results. So the free features were already on: timing-based splitting, rerunning only failed tests, and the Tests tab.

The paid feature that could save credits is **test impact analysis**: it learns from coverage which source files each test uses, then runs only the tests a change affects. We built the coverage collection for the browser tests and measured it before turning anything on:

- A Playwright fixture records Chromium's JS coverage for each test and traces every function that ran back to its source file through the site build's source maps. It also counts the CSS each component imports, the HTML pages the test opened, and the spec file itself. The output is CircleCI's coverage format.
- A full run with it passed all 341 tests and mapped 189 source files.
- Replaying the last 25 PRs merged to main against that data: a typical PR would still have run **30 to 38 of the 40** browser test files. Only test-only and release PRs dropped to 1 to 7.

Why so many: the components page and the front page load and render every component, and most tests open one of them. Almost any component change touches them.

The cost side: about 7 credits saved per branch run, against about 70 credits for main to re-run the tests with coverage after each merge, plus test-atom charges past the free 1,000 a month. **Not enabled.** The work is kept as a patch (`ci-tia/tia-coverage.patch` in the project files) in case the tests change. It would start paying off once most tests open a page with just the component they test.

## 5. Credits

Rates (from CircleCI's price list): Docker large 20 credits a minute, medium 10. The free plan gives 30,000 credits a month; jobs stop running when they run out.

Estimated spend, from sampled job times (CircleCI's usage export didn't recognise the org, which is on the GitHub App and has an id-based slug):

| Period | Runs | Credits per run | Credits |
|---|---|---|---|
| Dec 5–8 | 78 | 55–76 | ~5,300 |
| Dec 12–13 | 18 | ~84 | ~1,500 |
| Dec 15 | 16 | ~135 | ~2,200 |
| Dec 16–17 | 87 | ~162 | ~14,100 |
| **Dec 5–17** | **199** | | **~23,000** |

Per run now:

| Job | Machine | Time | Credits |
|---|---|---|---|
| `e2e` | large | ~3m40s | ~73 |
| `unit` | large | ~1m25s | ~28 |
| `test-newest-ui-sdk` | medium | ~1m20s | ~14 |
| **Total** | | **~3m45s wall** | **~115** |

## 6. Push less often

At about 115 credits a run, 30,000 credits buys about 260 runs a month, roughly 9 a day. Branches averaged 2.3 pushes each in the first half of December, and every push runs everything. So AGENTS.md now has a "Pushing (CircleCI credits)" section that every thread follows:

- Run the type-check, unit tests and the affected browser tests in the session before pushing. Cloud sessions can run all of them, so CI is the final check, not the first.
- Commit as you go, but push once per round of work, when it's ready for review.
- Put `[skip ci]` in the newest commit's message when a push only adds screenshots or changes docs or the changelog. (Checked: PR 151's own docs push started no run.)
- Merging main skips the checks by itself.

Samyak turned on **CircleCI → Project Settings → Advanced → Auto-cancel redundant workflows** on Dec 18. When a branch gets a newer push, it stops the older run instead of paying for both. It doesn't apply to main.

If credits are still tight, the next lever is running `test-newest-ui-sdk` only on main, which saves about 14 credits per branch push.

## Decisions log

| When (IST) | Decision | By |
|---|---|---|
| Dec 18, 02:14 | Cap Playwright workers in CI | Samyak |
| Dec 18, 02:30 | Run unit and browser tests as separate jobs | Samyak |
| Dec 18, 02:45 | Fix the flaky front-page (and approval) tests | Samyak |
| Dec 18, 09:02 | Stay on the free plan; builds use the private 30,000-credit pool | Samyak |
| Dec 18, 09:18 | Shorten fixed waits (without lowering quality), cheaper machines for side jobs, skip merge-only pushes, Playwright image, no tests on release tags | Samyak |
| Dec 18, 09:38 | Push less often: local checks first, one push per round, `[skip ci]` for docs and screenshots | Samyak |
| Dec 18, 09:44 | Try test impact analysis on browser tests | Samyak |
| Dec 18, 09:28 | Playwright image and unit-on-medium reverted after measuring | Claude, from the measurements above |
| Dec 18, 09:52 | Test impact analysis not enabled after measuring (recommended; open for Samyak's call) | Claude, from the measurements above |
| Dec 18, 10:00 | Auto-cancel redundant workflows turned on | Samyak |
