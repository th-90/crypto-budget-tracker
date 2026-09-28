# Audit Reports

This folder contains all specialist audit reports for this project.

## Convention

Each full review creates a new dated folder:

```
audits/
├── README.md                          # This file
├── YYYY-MM-DD-<scope>/                # Each review gets its own folder
│   ├── Full_REVIEW.md                 # Consolidated summary (written by assistant)
│   ├── YYYY-MM-DD-<agent>-<scope>.md  # One per specialist
│   └── ...
└── ...
```

## Naming

- **Folder:** `YYYY-MM-DD-<scope>` (e.g., `2026-09-27-full-review`, `2026-10-15-security-audit`)
- **Files:** `YYYY-MM-DD-<agent>-<scope>.md` (e.g., `2026-09-27-security-expert-backend.md`)
- **Summary:** `Full_REVIEW.md` in each review folder

## Audit Standards

1. **Every claim** must carry a `file:line` citation or exact command output
2. **Specialists don't edit** — they investigate and report only
3. **Security-expert** and **product-analyst** ask before editing
4. **Code-reviewer** is read-only (denied edits by design)
5. **Judge by what you can verify**, not by confidence — small models enumerate well, judge poorly

## Running a Review

```bash
# From project root
opencode
> "Do a full review of this project"
```

The assistant will spawn relevant specialists, each writes to the dated folder, then compiles `Full_REVIEW.md`.

## Specialist Agents Available

| Agent | Scope |
|-------|-------|
| `security-expert` | Auth, authz, IDOR, validation, secrets, PII, rate limits, injection |
| `data-engineer` | Schema, migrations, indexes, constraints, backfills, data integrity |
| `api-designer` | Endpoints, contracts, versioning, pagination, error shapes, breaking changes |
| `frontend-engineer` | Components, state, forms, a11y, responsive, render cost |
| `perf-engineer` | Slow queries, N+1, indexes, bundle size, render cost, memory |
| `qa-tester` | Tests, edge cases, coverage gaps, flaky suites, vacuous assertions |
| `devops-engineer` | CI/CD, Docker, deploys, environments, secrets, monitoring, rollback |
| `code-reviewer` | Diff review (read-only) |
| `product-analyst` | Scope, requirements, acceptance criteria (asks before editing) |
| `senior-dev` | Design decisions, refactors, approach choices |
| `debugger` | Root cause of failures |
| `docs-writer` | READMEs, API docs, ADRs, runbooks, changelogs |