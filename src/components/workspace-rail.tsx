import { startTransition, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Menu, Plus, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { useWorkbenchStore } from "@/store/use-workbench-store";
import type { Workspace } from "@/types/workbench";

const STATUS_DOT: Record<Workspace["transportState"], string> = {
  connected: "bg-[#0f9d58]",
  disconnected: "bg-[#94a3b8]",
  error: "bg-[#dc2626]",
  connecting: "bg-[#f59e0b]",
};

const STATUS_LABEL: Record<Workspace["transportState"], string> = {
  connected: "connected",
  disconnected: "idle",
  error: "error",
  connecting: "connecting",
};

const EXPANDED_WIDTH = 248;
const COLLAPSED_WIDTH = 76;

export function WorkspaceRail() {
  const [collapsed, setCollapsed] = useState(false);

  const workspaces = useWorkbenchStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkbenchStore((s) => s.activeWorkspaceId);
  const addWorkspace = useWorkbenchStore((s) => s.addWorkspace);
  const setActiveWorkspace = useWorkbenchStore((s) => s.setActiveWorkspace);
  const closeWorkspace = useWorkbenchStore((s) => s.closeWorkspace);

  return (
    <motion.div
      className="flex flex-col gap-3 rounded-[24px] border border-[#d6dee8] bg-[#e6ebf1] p-4"
      animate={{ width: collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH }}
      transition={{ duration: 0.25, ease: "easeInOut" }}
      style={{ flexShrink: 0, overflow: "hidden" }}
    >
      {/* Toggle button */}
      <div className={cn("flex", collapsed ? "justify-center" : "justify-end")}>
        <button
          type="button"
          className="flex size-[44px] items-center justify-center rounded-[22px] border border-[#d6dee8] bg-white transition-colors hover:bg-[#f1f5f9]"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <Menu className="size-5 text-[#0f172a]" />
        </button>
      </div>

      {/* New workspace button */}
      <button
        type="button"
        className={cn(
          "flex h-[36px] items-center justify-center rounded-[18px] border border-[#d6dee8] bg-white text-[13px] font-medium text-[#0f172a] transition-colors hover:bg-[#f1f5f9]",
          collapsed ? "w-[44px] self-center" : "w-full"
        )}
        onClick={() =>
          startTransition(() => {
            void addWorkspace();
          })
        }
      >
        {collapsed ? <Plus className="size-4" /> : "+ New"}
      </button>

      {/* Workspace list */}
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden">
        {workspaces.map((workspace) => {
          const isActive = workspace.id === activeWorkspaceId;

          return (
            <WorkspaceCard
              key={workspace.id}
              workspace={workspace}
              isActive={isActive}
              collapsed={collapsed}
              onSelect={() =>
                startTransition(() => {
                  setActiveWorkspace(workspace.id);
                })
              }
              onClose={
                workspaces.length > 1
                  ? () => closeWorkspace(workspace.id)
                  : undefined
              }
            />
          );
        })}
      </div>
    </motion.div>
  );
}

function WorkspaceCard({
  workspace,
  isActive,
  collapsed,
  onSelect,
  onClose,
}: {
  workspace: Workspace;
  isActive: boolean;
  collapsed: boolean;
  onSelect: () => void;
  onClose?: () => void;
}) {
  const initial = workspace.name.charAt(0).toUpperCase();
  const state = workspace.transportState;

  return (
    <button
      type="button"
      className={cn(
        "group/card relative flex w-full items-center gap-3 rounded-[20px] border p-3 text-left transition-all",
        isActive
          ? "border-[#d2dae4] bg-white shadow-[0px_8px_20px_rgba(15,23,42,0.07)]"
          : "border-[#c9d2de] bg-[#e9edf3] hover:bg-[#e1e7ef]"
      )}
      onClick={onSelect}
    >
      {/* Icon */}
      <div
        className={cn(
          "flex size-[42px] shrink-0 items-center justify-center rounded-[21px] text-[16px] font-semibold",
          isActive
            ? "bg-[#0f172a] text-white"
            : "bg-[#c7d0db] text-[#334155]"
        )}
      >
        {initial}
      </div>

      {/* Text content - only visible when expanded */}
      <AnimatePresence>
        {!collapsed && (
          <motion.div
            className="flex min-w-0 flex-1 flex-col"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            <span className="truncate text-[14px] font-semibold text-[#0f172a]">
              {workspace.name}
            </span>
            <span className="truncate text-[12px] text-[#66758a]">
              {workspace.serialSettings.portName || "No port"}
            </span>
            <div className="mt-1 flex items-center gap-1.5">
              <span
                className={cn(
                  "inline-block size-2 shrink-0 rounded-full",
                  STATUS_DOT[state]
                )}
              />
              <span className="text-[11px] text-[#66758a]">
                {STATUS_LABEL[state]}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Close button - only when expanded, hovering, and closeable */}
      {!collapsed && onClose && (
        <span
          role="button"
          tabIndex={0}
          aria-label={`Close ${workspace.name}`}
          className="absolute right-2 top-2 rounded-full p-1 opacity-0 transition-opacity hover:bg-black/5 group-hover/card:opacity-100"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.stopPropagation();
              onClose();
            }
          }}
        >
          <X className="size-3.5 text-[#66758a]" />
        </span>
      )}
    </button>
  );
}
