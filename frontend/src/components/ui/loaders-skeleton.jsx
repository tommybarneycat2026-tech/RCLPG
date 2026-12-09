import { motion, useReducedMotion } from "motion/react";

// JavaScript port of the shadcn-style `loaders-skeleton` component.
// A base block with a shimmering highlight that sweeps left to right.
const cn = (...classes) => classes.filter(Boolean).join(" ");

export function LoaderSkeleton({
  className,
  width = "100%",
  height = 20,
  borderRadius = 4,
  baseColor,
  highlightColor,
  duration = 1.5,
  style,
  ...props
}) {
  // Respect the OS "reduce motion" setting: keep the block, drop the shimmer.
  const reduceMotion = useReducedMotion();

  return (
    <div
      className={cn("relative shrink-0 overflow-hidden bg-zinc-200 dark:bg-zinc-800", className)}
      style={{
        width,
        height,
        borderRadius,
        ...(baseColor && { backgroundColor: baseColor }),
        ...style,
      }}
      aria-hidden="true"
      {...props}
    >
      {!reduceMotion && (
        <motion.div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(90deg, transparent, ${
              highlightColor || "rgba(255, 255, 255, 0.5)"
            }, transparent)`,
          }}
          animate={{ x: ["-100%", "100%"] }}
          transition={{ duration, ease: "easeInOut", repeat: Infinity }}
        />
      )}
    </div>
  );
}

export default LoaderSkeleton;
