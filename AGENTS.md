# Agent instructions

Read [.github/copilot-instructions.md](.github/copilot-instructions.md) before working in this repository. It holds the shared rules, including tests and classification.

## Design and product rules (all agents)

Load `skills/buildproveship-rules/SKILL.md` at the start of any design, product or feature work: its owner rules always,
its design rules for any screen or copy, and the file for the product you work on. When the owner decides something,
update that file in pamirascent/code-governance in the same piece of work as the Jira comment, and put a `Rules:` line
in the commit (the shared `commit-msg` hook checks it). This applies to every agent: Claude, Codex and ChatGPT,
Copilot, local models and the product's Bedrock agents.

## Code quality (all changes)

Follow `skills/buildproveship-code-quality/SKILL.md` before writing code and before saying a change is done: no legacy
or compatibility code without a named consumer; search npm, the SDK, the framework or the CLI before writing a
helper; import shared code from `@buildproveship/test-management`, TDM `dev-fixtures`, `@pamirascent/code-governance`,
`@buildproveship/ui-web` or `@buildproveship/tokens`, never copy it; depend on published `^` versions only; never weaken
a lint rule, test or guard to go green, and give every disable comment a reason; READMEs describe today's code.
The check command is `npm run check:offline`; it runs `npm run check:guardrails`.

## Defects we don't create

The full list is the shared guide in code-governance: <https://github.com/pamirascent/code-governance/blob/main/docs/defects-we-dont-create.md>. The code-quality skill is `skills/buildproveship-code-quality/SKILL.md`.

- No legacy or compatibility code without a named consumer.
- Search npm, the SDK, the framework or the CLI before writing a helper.
- Import shared code from the `@buildproveship/*` packages; never copy it.
- Depend on published `^` versions of internal packages only (no `file:`, git or exact pins).
- Never weaken a lint rule, test, guard or limit to go green.
- Every disable comment and guardrail allow entry carries a reason.
- Every fix ships a guard that fails the whole class next time.
- Every new or changed piece of logic ships with a classified test.
- No invented selectors, credentials, app behaviour or device capabilities.
- READMEs and docs describe today's code only.
- Never commit secrets, tokens or real data.

## Merging

- The owner's local `merge-guard.sh` is the merge gate. There is no PR CI (owner decision 1 Dec 2026); the husky pre-push `npm run check` is the gate.

## Local hooks and CI

- Husky runs the shared hooks from `@pamirascent/code-governance` (`buildproveship-hooks`); see "Git hooks are the gate" below. `npm install` installs them through the `prepare` script.
- `npm run check` is the gate (pre-push runs it). There is no pull-request CI (RRDPLAT-187).

## Delivery rules

- Rules for people and agents: [How we work](https://noisegatemusicstudios.atlassian.net/wiki/spaces/RRDOCS/pages/27328513) and [Reuse first](https://noisegatemusicstudios.atlassian.net/wiki/spaces/RRDOCS/pages/27230233).
- Read only the ticket's **Agent brief** first ([template](https://noisegatemusicstudios.atlassian.net/wiki/spaces/RRDOCS/pages/26411190): Goal, Files, Done when, Blocked by/Reuses, Model); history and background are in the comments.
- Before you create a ticket, a branch or a helper, search Jira and the Reuse first list, then extend or link what exists.
- Fetch and rebase on `origin/main` before every push, open the pull request as a draft only while local checks run, then mark it ready for review in the same turn once they pass so CI starts (CI skips drafts), and run the checks locally before CI.

## Git hooks are the gate (all agents)

- There is no pull-request CI. The husky hooks are the gate: pre-commit runs lint-staged (cached Prettier and ESLint on the staged files) and gitleaks; pre-push runs `npm run check`.
- Trunk-based development (RRDPLAT-190): `main` is the only long-lived branch. One short-lived branch per Jira ticket (`feature/<KEY>-<n>-<name>`, `bugfix/`, `hotfix/`) merges into `main` within days; unfinished work hides behind a feature flag. Never create `dev`, `uat`, `prod`, `develop`, `staging` or `release/*` branches. Releases are tags on `main` (`vX.Y.Z` or `<package>@X.Y.Z`) that never move; environments deploy a tag. Pre-push enforces all of this.
- Never bypass a hook: no `--no-verify`, no `git commit -n`, no `HUSKY=0`, no `core.hooksPath` override. Claude Code refuses these commands through `.claude/settings.json`; every other agent (Codex, Copilot, local models) follows the same rule. If a hook fails, fix the cause; if the hook itself looks wrong, stop and say so.
- Merge your own PR only after pre-push `npm run check` passed on the branch head you are merging. Hold it with the `do-not-merge` label until then. A history-preserving move uses a merge commit (`needs-merge-commit`).
- Agents push and merge their own work (RRDPLAT-191, owner, 5 Dec 2026): push your own short-lived branch and merge your own PR with `gh pr merge` once the rule above holds; do not hand the push or merge to Rahul. Never merge with `--admin`, never force-push or push to `main`, never commit a secret, and never run `terraform apply` or `terraform destroy`. The one-tap human gate stays only for Prod deploys and Terraform applies, and an agent never approves either: no GitHub environment review, no `approve` comment on a Terraform approval issue, no Prod `workflow_dispatch`. On Rahul's Mac the Claude Code auto-mode rules for this live in `~/.claude/settings.json` (`autoMode`), which only Rahul edits; the global `core.hooksPath` hooks there run each repo's `.husky/` hooks, so run `pnpm install --frozen-lockfile --ignore-scripts` in a fresh clone or worktree before committing.
- Renovate runs once a month, and security fixes once a week. Check its PR out on the Mac and run `npm run check` before merging; it never automerges.
