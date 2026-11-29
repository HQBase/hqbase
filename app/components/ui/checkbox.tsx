import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as React from "react";
import { PiCheck, PiMinus } from "react-icons/pi";

import { cn } from "@/lib/cn";

const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    className={cn(
      "grid place-content-center peer h-4 w-4 shrink-0 rounded-sm border border-primary shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground min-h-6 min-w-6 sm:min-h-4 sm:min-w-4",
      className
    )}
    {...props}
  >
    {/* The indicator also shows for the mixed state, which uses a minus sign. */}
    <CheckboxPrimitive.Indicator className="group/indicator grid place-content-center text-current">
      <PiCheck className="h-4 w-4 group-data-[state=indeterminate]/indicator:hidden" />
      <PiMinus className="hidden h-4 w-4 group-data-[state=indeterminate]/indicator:block" />
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = CheckboxPrimitive.Root.displayName;

export { Checkbox };
