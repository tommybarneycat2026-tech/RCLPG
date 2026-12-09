// Ported from the framecn "zoom-through-transition" component (TSX + @editframe/react).
// The animation is pure CSS keyframes, so the Editframe <Timegroup> wrapper (a video
// timeline container) is replaced with a plain div, and onComplete is added so the
// app can react when the zoom finishes.

const FONT_FAMILY = "var(--font-geist-sans), -apple-system, BlinkMacSystemFont, sans-serif";

const DefaultContent = () => (
  <div
    style={{
      alignItems: "center",
      background: "linear-gradient(135deg, #0ea5e9 0%, #9333ea 100%)",
      borderRadius: 24,
      boxShadow: "0 20px 60px rgba(14,165,233,0.35)",
      color: "white",
      display: "flex",
      fontFamily: FONT_FAMILY,
      fontSize: 48,
      fontWeight: 700,
      height: 200,
      justifyContent: "center",
      letterSpacing: "-0.03em",
      width: 320,
    }}
  >
    Zoom
  </div>
);

export function ZoomThroughTransition({
  children,
  targetScale = 20,
  transformOrigin = "center center",
  background = "white",
  speed = 1,
  fps = 30,
  durationInFrames = 90,
  className,
  onComplete,
}) {
  const durationMs = ((durationInFrames / fps) * 1000) / speed;
  const fadeStartPercent = 70;

  const content = children ?? <DefaultContent />;

  return (
    <div
      className={className}
      style={{
        background,
        display: "block",
        height: "100%",
        overflow: "hidden",
        position: "relative",
        width: "100%",
      }}
    >
      <style>{`
        @keyframes framecn-ztt-scale {
          from {
            transform: scale(1);
          }
          to {
            transform: scale(${targetScale});
          }
        }

        @keyframes framecn-ztt-opacity {
          ${fadeStartPercent}% {
            opacity: 1;
          }
          to {
            opacity: 0;
          }
        }
      `}</style>
      <div
        style={{
          alignItems: "center",
          display: "flex",
          inset: 0,
          justifyContent: "center",
          position: "absolute",
        }}
      >
        <div
          style={{
            animation: `
              framecn-ztt-scale ${durationMs}ms cubic-bezier(0.7, 0, 0.84, 0) forwards,
              framecn-ztt-opacity ${durationMs}ms linear forwards
            `,
            transformOrigin,
            willChange: "transform, opacity",
          }}
          onAnimationEnd={(event) => {
            if (event.animationName === "framecn-ztt-scale") onComplete?.();
          }}
        >
          {content}
        </div>
      </div>
    </div>
  );
}

export default ZoomThroughTransition;
