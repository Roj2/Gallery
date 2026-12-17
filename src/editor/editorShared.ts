export type Tool = "select" | "pen" | "arrow" | "rect" | "ellipse" | "text" | "crop";

export type Shape =
  | { id: string; type: "pen"; points: number[]; color: string; width: number }
  | { id: string; type: "arrow"; points: number[]; color: string; width: number }
  | { id: string; type: "rect" | "ellipse"; x: number; y: number; w: number; h: number; color: string; width: number }
  | { id: string; type: "text"; x: number; y: number; text: string; color: string; size: number; font: string };

export const COLORS = ["#ef4444", "#ffb020", "#22c55e", "#3b82f6", "#ffffff", "#111111"];
