import { startTransition, useEffect, useEffectEvent, useRef } from "react";
import { WorkbenchApp } from "@/components/workbench/workbench-app";
import { subscribeWorkspaceEvents } from "@/services/helixscope-tauri";
import { useHelixScopeStore } from "@/store/helixscope-store";

function App() {
  const initialize = useHelixScopeStore((state) => state.initialize);
  const applyWorkspaceEvent = useHelixScopeStore(
    (state) => state.applyWorkspaceEvent,
  );
  const bootedRef = useRef(false);

  const handleWorkspaceEvent = useEffectEvent((event: Parameters<
    typeof applyWorkspaceEvent
  >[0]) => {
    startTransition(() => {
      applyWorkspaceEvent(event);
    });
  });

  useEffect(() => {
    if (bootedRef.current) {
      return;
    }

    bootedRef.current = true;

    void initialize();

    let cleanedUp = false;
    let unlisten: (() => void) | undefined;

    void subscribeWorkspaceEvents((event) => {
      handleWorkspaceEvent(event);
    }).then((cleanup) => {
      if (cleanedUp) {
        cleanup();
        return;
      }

      unlisten = cleanup;
    });

    return () => {
      cleanedUp = true;
      unlisten?.();
    };
  }, [handleWorkspaceEvent, initialize]);

  return <WorkbenchApp />;
}

export default App;
