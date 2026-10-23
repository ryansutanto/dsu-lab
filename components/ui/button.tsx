import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex min-h-11 min-w-11 max-w-full shrink-0 items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-body font-semibold whitespace-normal text-center focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:border-dashed disabled:border-input disabled:bg-card disabled:text-muted-foreground [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "border-transparent bg-primary text-primary-foreground hover:bg-primary-hover hover:text-primary-hover-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary-hover",
        outline: "border-input bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground",
        destructive: "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive-hover",
        ghost: "border-transparent bg-transparent text-foreground hover:bg-accent hover:text-accent-foreground",
      },
      size: { default: "", icon: "size-11 p-2.5" },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

// Native buttons keep disabled and keyboard behavior reliable. Navigation links
// consume buttonVariants rather than nesting a link/button or disabling an anchor.
export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
