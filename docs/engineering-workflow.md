# Engineering workflow

## Start and resume work

1. Use one branch and one draft pull request per change. Record the goal, base and candidate commit, acceptance criteria, implementer, independent reviewer, open checks, and next action. Push and update the draft after each meaningful checkpoint so another agent can resume after an unplanned session interruption.
2. Claude coordinates by default. Assign Codex or a separate Claude session to implement, then assign an independent session or person to review. Give the implementer scope, ownership of the affected files, and checks to run. Keep one writer per branch or overlapping file set.
3. If an agent hits a limit or loses access, pause its edits and update the draft with the last pushed commit, work in progress, and what remains. The other agent can take coordination or implementation after reading that record. If the reviewer takes over implementation, assign a fresh reviewer for the resulting diff. Transfer pending local edits in the authorized workspace before the next writer starts.

Use the public repository for code and sanitized status. Keep private records, user data, unpublished provider evidence, and local-only work in the authorized workspace or a separately approved private repository. A public draft is still public. Keep credentials and recovery material in their approved storage. Give cloud agents repository access through the provider's GitHub App on selected repositories and start them on the intended pushed branch. Use a scoped local session for local-only checks and existing authenticated provider sessions. [GitHub App permissions](https://docs.github.com/en/apps/using-github-apps/reviewing-and-modifying-installed-github-apps) · [Claude Code cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web#github-authentication-options)

## Verify and review

- Use **Engineering checks** for every feature, fix, and release PR. Run the affected package and acceptance tests as well. Record the commands, results, and CI run on the latest candidate. GitHub's PR checks exercise the candidate merged into the base. Record that tested merge commit along with the PR head and base, and recheck when either changes. Mark a check N/A only when the change cannot affect the covered behavior, with a reason. Missing access, missing hardware, and unrun applicable tests are blockers.
- The baseline checks cover the wallet, browser extension and website. Hosted candidates carry their own Worker, consent, staging and provider evidence. Add the hosted suite to shared CI when its source and lockfile join the default branch. The scheduled job also audits the committed npm dependency graphs. Resolve new high-impact findings or record the security decision and owner.
- The first independent review covers the diff, scope, regressions, privacy and security boundaries, and acceptance evidence. The second pass verifies fixes and affected paths on the revised candidate. Stop after two independent review passes. Give Roux any unresolved findings, the outstanding checks, and the decision needed. A writer's self-check supports the evidence. The independent review records the reviewer and reviewed commit in the PR.
- Before merging, confirm green applicable checks and completed review on the latest candidate. Record Roux's decision for unresolved issues or exceptions. Once the baseline has run successfully, require its checks and a PR on `main` through a repository ruleset and test how approvals count for the actual identities. Apply equivalent protection on `live` after qualifying the PR-based deployment path and the emergency recovery procedure. [GitHub required status checks](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)

## Release acceptance and recovery

- The maker records the commit, version, package and source hashes, release channel, and deployment or store identifier where applicable. The independent reviewer verifies the same candidate and records what was installed or served. Rerun affected checks after a new build, relevant code change, signing or packaging change, or deployment configuration change.
- Exercise affected flows in the real target browser or provider with approved test data and accounts. Check supported locales and accessibility when UI changes. For changes to native pairing, installation, passkeys, backups, or sync, exercise the affected OS, device and authenticator where applicable. Record the OS, browser or client version, device or provider, steps, and outcome. Record local fixtures, native or physical checks, and signed or production delivery as separate results. Follow the [browser release checklist](release-checklist.md) for store-specific gates.
- Roux authorizes publishing, store submission, and production changes. After release, verify the version an ordinary user receives and the critical flow on that version. If recovery is urgent, Roux can authorize disabling the affected route, reverting to a verified compatible state, or deploying a narrow fix. Record the incident, version, reason, skipped checks and follow-up owner. Verify recovery immediately, then finish the deferred checks and document the result. Check data and grant compatibility before any rollback.

## Weekly Go or No-go review

Review current `main`, active drafts and release candidates once a week. Record the date, exact `main` and candidate commits, and the result for each candidate. Include these measures with links to the evidence.

| Measure | Record |
| --- | --- |
| Engineering checks | Passed, failed, and pending counts for the selected commits |
| Independent review | Number of open blocking findings and drafts waiting for review |
| Acceptance | Passed, blocked, and N/A counts by browser, native or physical, and signed or production lane |
| Continuation | Count of active drafts missing an owner, current commit, or next action |

Report **Go** when the candidate's applicable checks and independent review are complete and any required release authorization has been recorded. Otherwise report **No-go** with each blocker, owner and next action. Use a sanitized GitHub summary when appropriate. Pick at most one refactor to start each week and put it in a separate PR with its own acceptance checks.
