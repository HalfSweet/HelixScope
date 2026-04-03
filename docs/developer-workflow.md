# Developer Workflow

This repository is expected to stay linear and easy to replay.

## Branching

- Create one worktree per meaningful task when parallel work helps.
- Keep each task branch focused on a single concern.
- Rebase or cherry-pick into `master`.
- Do not create merge commits.

## Commit Style

Use semantic commit messages:

- `feat: add workspace tabs`
- `fix: normalize serial event payloads`
- `docs: expand architecture memory`
- `chore: update build workflow`

Keep commits small enough that they can be reviewed and reverted cleanly.

## Verification

Run the smallest useful checks before committing:

- `pnpm build`
- `cargo check` inside `src-tauri`

If you change architecture or behavior, update `AGENTS.md` in the same work.

## Ownership

- `AGENTS.md` stores the architecture contract.
- `README.md` is the public overview.
- `docs/` holds supporting notes for developers.
