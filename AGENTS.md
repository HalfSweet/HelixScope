# HelixScope Architecture

## Product Goal

HelixScope is a macOS-style desktop data debugging tool built with Tauri.
The app must stay compact, information-dense, and operator-centric.

## Design Principles

1. Keep transport, processing, and presentation decoupled.
2. Every workspace tab owns an independent data pipeline.
3. UI panels are predefined renderers over shared data streams.
4. New transports must integrate without changing panel logic.
5. Prefer Rust for continuous streaming, device I/O, and heavy parsing.
6. Keep the git history linear. No merge commits are allowed.

## High-Level Structure

### Frontend

- Stack: React 19, Vite, shadcn, Tailwind CSS, FlexLayout, Zustand.
- Responsibility:
  - workspace and tab management
  - panel composition and layout persistence
  - view-level decoding and lightweight rendering
  - settings editors for transports and scripts
  - event subscription to backend stream updates

### Backend

- Stack: Tauri v2, Rust.
- Responsibility:
  - transport lifecycle management
  - streaming read/write tasks
  - session registry
  - QuickJS script execution
  - normalized event emission to frontend

## Runtime Model

### Workspace Tab

Each top-level tab is a self-contained workspace with:

- a transport instance
- a transport configuration
- an optional QuickJS pipeline script
- a packet/event ring buffer
- a FlexLayout model
- per-panel renderer preferences

### Session Pipeline

The intended data path is:

`transport -> raw frame -> optional script transform -> normalized records -> panel views`

The frontend should never depend on a transport-specific payload shape.
The backend must emit a normalized event model.

## Transport Abstraction

Backends are modeled as adapters behind a common Rust trait or equivalent service boundary.
Target transports include:

- serial
- SEGGER RTT
- TCP
- USB bulk

Only serial is required in the first milestone.

Expected transport operations:

- enumerate capabilities or devices
- open
- close
- write
- report state
- stream incoming data

## Data Model

The shared record shape should stay transport-agnostic:

- `workspaceId`
- `timestamp`
- `direction`
- `rawBytes`
- `annotations`
- `textPreview`
- `metrics`

Panel-specific derived data must be computed from this shared record model.

## Panel System

Panels are renderer presets hosted in FlexLayout.
Initial panel types:

- session inspector
- text viewer
- hex viewer
- plot viewer
- script editor

Rules:

1. A panel reads from workspace state instead of opening devices directly.
2. Panels may apply view-local filters without mutating the canonical buffer.
3. Layout persistence belongs to the workspace model, not the panel implementation.

## Script Engine

QuickJS is used for:

- packet filtering
- application-layer protocol parsing
- record enrichment
- extracting numeric series for plotting

The host should expose a minimal and stable API surface.
Do not expose raw Tauri internals to user scripts.

Suggested host abilities:

- read packet bytes
- emit annotations
- return transformed bytes
- produce decoded text
- emit numeric samples
- log script diagnostics

## Frontend State Boundaries

Recommended store slices:

- app shell state
- workspace registry
- live stream buffers
- layout models
- UI preferences

Avoid deeply coupling React components to transport command calls.
Use service modules for backend invocation and event wiring.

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
5. FlexLayout-based custom panel composition
6. QuickJS script execution skeleton
7. architecture docs and clean build commands

## Git Workflow

1. Use semantic commit messages, for example `feat: add serial session manager`.
2. Use worktrees for parallel agent work when helpful.
3. Integrate branches by rebase or cherry-pick only.
4. Never create merge commits.
5. Main branch must remain linearly replayable from the first commit.
