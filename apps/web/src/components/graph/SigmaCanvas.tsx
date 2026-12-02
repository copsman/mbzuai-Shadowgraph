"use client";

import type Graph from "graphology";
import { useEffect, useRef } from "react";
import type Sigma from "sigma";
import type { EdgeDisplayData, NodeDisplayData } from "sigma/types";

export interface SigmaCanvasProps {
  graph: Graph;
  nodeReducer: (id: string, attrs: Record<string, unknown>) => Partial<NodeDisplayData>;
  edgeReducer: (id: string, attrs: Record<string, unknown>) => Partial<EdgeDisplayData>;
  /** Changing this re-applies the reducers (selection, filters, colours). */
  refreshKey: unknown;
  colors: { label: string; hoverBg: string; hoverBorder: string };
  onNodeClick?: (id: string) => void;
  onNodeDoubleClick?: (id: string) => void;
  onEdgeClick?: (id: string) => void;
  onStageClick?: () => void;
  onHover?: (id: string | null) => void;
  onReady?: (renderer: Sigma | null) => void;
  label: string;
}

/** WebGL graph canvas (Sigma.js). Sigma is loaded in the browser only; the graph object is owned by the caller. */
export function SigmaCanvas(props: SigmaCanvasProps) {
  const container = useRef<HTMLDivElement>(null);
  const renderer = useRef<Sigma | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    let killed = false;
    void (async () => {
      const { default: SigmaClass } = await import("sigma");
      if (killed || !container.current) return;
      const font = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
      const r = new SigmaClass(props.graph, container.current, {
        allowInvalidContainer: true,
        renderEdgeLabels: false,
        enableEdgeEvents: true,
        zIndex: true,
        labelRenderedSizeThreshold: 7,
        labelDensity: 0.5,
        labelFont: font,
        labelSize: 12,
        labelColor: { color: latest.current.colors.label },
        minCameraRatio: 0.05,
        maxCameraRatio: 8,
        nodeReducer: (n, a) => ({ ...a, ...latest.current.nodeReducer(n, a) }) as NodeDisplayData,
        edgeReducer: (e, a) => ({ ...a, ...latest.current.edgeReducer(e, a) }) as EdgeDisplayData,
        // hover label in theme colours (the default draws a white box, unreadable in dark mode)
        defaultDrawNodeHover: (ctx, data, settings) => {
          const size = settings.labelSize;
          ctx.font = `500 ${size}px ${font}`;
          const label = data.label ?? "";
          const w = ctx.measureText(label).width;
          const x = data.x + data.size + 4;
          const y = data.y - size / 2 - 4;
          ctx.fillStyle = latest.current.colors.hoverBg;
          ctx.strokeStyle = latest.current.colors.hoverBorder;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(x - 4, y, w + 8, size + 8, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = latest.current.colors.label;
          ctx.fillText(label, x, y + size + 1);
          ctx.beginPath();
          ctx.arc(data.x, data.y, data.size + 2, 0, Math.PI * 2);
          ctx.strokeStyle = latest.current.colors.hoverBorder;
          ctx.stroke();
        },
      });
      r.on("clickNode", ({ node }) => latest.current.onNodeClick?.(node));
      r.on("doubleClickNode", (e) => {
        e.preventSigmaDefault();
        latest.current.onNodeDoubleClick?.(e.node);
      });
      r.on("clickEdge", ({ edge }) => latest.current.onEdgeClick?.(edge));
      r.on("clickStage", () => latest.current.onStageClick?.());
      r.on("enterNode", ({ node }) => {
        if (container.current) container.current.style.cursor = "pointer";
        latest.current.onHover?.(node);
      });
      r.on("leaveNode", () => {
        if (container.current) container.current.style.cursor = "";
        latest.current.onHover?.(null);
      });
      renderer.current = r;
      latest.current.onReady?.(r);
    })();
    return () => {
      killed = true;
      latest.current.onReady?.(null);
      renderer.current?.kill();
      renderer.current = null;
    };
    // the graph instance is stable for the life of the workspace
  }, [props.graph]);

  useEffect(() => {
    const r = renderer.current;
    if (!r) return;
    r.setSetting("labelColor", { color: props.colors.label });
    r.refresh();
  }, [props.refreshKey, props.colors.label]);

  return (
    <div
      ref={container}
      role="img"
      aria-label={props.label}
      data-testid="graph-canvas"
      className="absolute inset-0 touch-none"
    />
  );
}
