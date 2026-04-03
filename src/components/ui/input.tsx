import * as React from "react";
import { cn } from "@/lib/utils";

const inputStyles =
  "flex h-9 w-full rounded-xl border border-border/80 bg-background/80 px-3 text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-50";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type = "text", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(inputStyles, className)}
        {...props}
      />
    );
  },
);

Input.displayName = "Input";

export { Input, inputStyles };
