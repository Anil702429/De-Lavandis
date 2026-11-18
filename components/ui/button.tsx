import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  // Hover eases the colour, press sinks the button slightly, and keyboard focus shows the
  // champagne ring from globals.css (drawing in from a wider offset).
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-[2px] border font-medium whitespace-nowrap transition-[background-color,border-color,color,opacity,transform,outline-offset] duration-300 ease-[var(--ease-soft)] select-none outline-offset-[7px] focus-visible:outline-offset-[3px] active:scale-[0.98] active:duration-100 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "border-espresso bg-espresso text-warm-white hover:border-espresso-soft hover:bg-espresso-soft",
        outline:
          "border-espresso/35 bg-transparent text-espresso hover:border-espresso hover:bg-espresso/[0.04]",
        quiet:
          "border-transparent bg-transparent text-espresso hover:bg-espresso/[0.06]",
        danger:
          "border-danger/40 bg-transparent text-danger hover:border-danger hover:bg-danger/[0.05]",
      },
      size: {
        sm: "h-10 px-4 text-sm",
        md: "h-12 px-6 text-[0.9375rem]",
        lg: "h-14 px-8 text-base",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
)

function Button({
  className,
  variant,
  size,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
