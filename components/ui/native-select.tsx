import * as React from "react"
import { ChevronDownIcon } from "lucide-react"
import { cn } from "@/lib/utils"

function NativeSelect({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <div
      className={cn("relative w-full has-[select:disabled]:opacity-50", className)}
      data-slot="native-select-wrapper"
    >
      <select
        data-slot="native-select"
        className="h-12 w-full min-w-0 appearance-none rounded-[2px] border border-line bg-warm-white pr-10 pl-4 text-espresso transition-colors duration-200 outline-none hover:border-espresso/40 focus-visible:border-espresso focus-visible:outline-none disabled:pointer-events-none aria-invalid:border-danger"
        {...props}
      />
      <ChevronDownIcon
        className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-ink-muted"
        aria-hidden="true"
      />
    </div>
  )
}

function NativeSelectOption(props: React.ComponentProps<"option">) {
  return <option data-slot="native-select-option" {...props} />
}

export { NativeSelect, NativeSelectOption }
