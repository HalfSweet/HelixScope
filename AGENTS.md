# HelixScope Architecture

This file is the authoritative memory for HelixScope. When implementation details
change, update this document first so the project stays internally consistent.

## Product Goal

HelixScope is a compact macOS-style desktop data debugging tool built with
Tauri. It is optimized for operator workflows: inspect streams, switch
decoders, split views, and script protocol handling without losing the raw
trace.

## Non-Negotiables

1. Keep transport, processing, and presentation decoupled.
2. Each workspace tab owns an independent data pipeline.
3. Panels are predefined renderers over shared data, not device owners.
4. New transports must not require panel rewrites.
5. Prefer Rust for streaming I/O, parsing, and long-lived background work.
6. Keep git history linear. No merge commits.

## Current Baseline

- The repository starts from a Tauri + React scaffold.
- The near-term milestone is a usable workbench shell.
- Only serial transport is required first.
- The rest of the transport surface is reserved for later adapters.

## Architecture Layers

### Frontend

Stack:

- React
- Vite
- shadcn
- Tailwind CSS
- FlexLayout
- Zustand

Frontend responsibilities:

- app shell and top-level workspace tabs
- per-workspace connection settings and status
- panel composition, resize, docking, and layout persistence
- text, hex, and plot presentation
- script editor and workspace controls
- subscription to backend events

Frontend rules:

- Never call transport hardware directly.
- Never assume a transport-specific payload shape in a panel.
- Treat workspace state as the source of truth for view rendering.

### Backend

Stack:

- Tauri v2
- Rust

Backend responsibilities:

- transport lifecycle management
- session registry keyed by `workspaceId`
- streaming read/write tasks
- normalized event emission
- QuickJS script execution

Backend rules:

- Own device access and background polling.
- Emit normalized records rather than raw transport-specific objects.
- Keep script execution behind a small host API.

## Runtime Model

### Workspace

Each top-level tab is a workspace with:

- a transport instance
- transport configuration
- an optional QuickJS script
- a ring buffer of normalized records
- a FlexLayout model
- panel-local preferences such as decoder choice or plot options

### Data Flow

The intended pipeline is:

`transport -> raw frame -> optional script transform -> normalized record -> panel view`

The frontend should only see normalized events. It may derive extra display
state, but it should not depend on transport internals.

### Event Contract

The backend should emit a single workspace event channel with payloads that can
represent:

- transport state changes
- raw or normalized records
- script diagnostics and logs

This keeps the transport adapters and the UI loosely coupled.

### Current Tauri Contract

The current milestone uses one global event channel:

- `helixscope://workspace-event`

Current commands:

- `bootstrap_app_state`
- `list_serial_ports`
- `connect_workspace`
- `disconnect_workspace`
- `send_workspace_data`
- `update_workspace_script`

Current event union:

- `transport-state`
  - fields: `workspaceId`, `state`, `message?`
- `record`
  - fields: `workspaceId`, `record`
- `script-log`
  - fields: `workspaceId`, `level`, `message`, `timestamp`

Current transport states:

- `connecting`
- `connected`
- `disconnected`
- `error`

Current direction values:

- `rx`
- `tx`

## Transport Abstraction

Transport backends should be modeled behind a common Rust service boundary.
Expected adapter families:

- serial
- SEGGER RTT
- TCP
- USB bulk

Only serial must be implemented in milestone 1.

Common transport operations:

- enumerate available endpoints
- open
- close
- write
- report state
- stream incoming data

## Data Model

The shared record model must stay transport-agnostic. It should carry at least:

- `workspaceId`
- `timestamp`
- `direction`
- `rawBytes`
- `annotations`
- `textPreview`
- `metrics`

Panels may derive view-specific data from this record, but the canonical record
should remain stable.

## Panel System

Panels are renderer presets hosted inside FlexLayout.
Initial panel types:

- session inspector
- text viewer
- hex viewer
- plot viewer
- script editor

Panel rules:

- A panel reads from workspace state, not from a transport directly.
- A panel may filter or format data locally, but it must not mutate the
  canonical buffer.
- Layout persistence belongs to the workspace model.

## Script Engine

QuickJS is used for:

- packet filtering
- application-layer protocol parsing
- record enrichment
- extracting numeric series for plotting

Script host expectations:

- expose a minimal, stable API
- hide raw Tauri internals from scripts
- allow per-workspace script updates
- support diagnostics and logging

Suggested host capabilities:

- inspect packet bytes
- emit annotations
- return transformed bytes
- produce decoded text
- emit numeric samples
- log script messages

Current milestone script contract:

- scripts define a global `transform(packet)` function
- the host exposes `Helix.utf8(bytes)`, `Helix.ascii(bytes)`,
  `Helix.hex(bytes)`, and `Helix.bytes(numberArray)`
- `packet` currently contains `workspaceId`, `timestamp`, `direction`, and
  `rawBytes`
- the return object may include:
  - `drop: boolean`
  - `rawBytes: number[]`
  - `textPreview: string`
  - `annotationText: string[]`
  - `sampleValues: number[]`

## Frontend State

Recommended Zustand slices:

- app shell state
- workspace registry
- live stream buffers
- layout models
- UI preferences

Use service modules for backend invocation and event wiring.
Do not spread Tauri calls directly across view components.

## Persistence

Persist only user intent and layout state:

- recent workspaces
- transport settings
- layout model
- decoder preferences
- script source

Do not persist unbounded raw packet buffers.

## Milestone 1 Scope

1. Tauri + React + shadcn application shell
2. multi-workspace tabbed UI
3. serial transport only
4. text, hex, and basic plot panels
5. FlexLayout-based panel composition
6. QuickJS script execution skeleton
7. architecture docs and clean build commands

## Git Workflow

1. Use semantic commit messages, for example `feat: add serial session manager`.
2. Use worktrees for parallel agent work when helpful.
3. Integrate branches by rebase or cherry-pick only.
4. Never create merge commits.
5. Keep `master` linearly replayable from the first commit.

## Maintenance Rule

If a new feature changes the architecture, update `AGENTS.md` before or together
with the implementation. This file is the project memory, not a stale note.
