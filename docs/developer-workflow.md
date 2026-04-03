# Developer Workflow

## Branching

1. Create worktrees from `main`.
2. Keep one concern per branch whenever practical.
3. Use semantic commit messages.
4. Integrate by cherry-pick or rebase only.
5. Do not create merge commits.

Example:

```bash
git worktree add -b feat/frontend-workbench ../HelixScope-frontend main
git worktree add -b feat/backend-pipeline ../HelixScope-backend main
```

## Build Checks

Frontend:

```bash
pnpm build
```

Backend:

```bash
cd src-tauri
cargo check
```

Desktop:

```bash
pnpm tauri dev
```

## Integration

Apply branch work back to `main` in a linear order:

```bash
git checkout main
git cherry-pick <commit-a>
git cherry-pick <commit-b>
git cherry-pick <commit-c>
```

If conflicts appear, resolve them on `main`, continue the cherry-pick, and keep
the final history linear.
