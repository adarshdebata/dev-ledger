/**
 * Data for the stack players: one stack of rows per step (Dockerfile steps, image layers,
 * namespaces, storage), each with an optional badge, size bar and detail line, beside a terminal.
 * Every number and output line comes from real runs: Docker Desktop 4.94 (Engine 29.8.2,
 * containerd 2.3.6, runc 1.5.1, BuildKit 0.33.1) on a Windows laptop, 29–30 November 2026.
 */

export type StackTone = "default" | "ok" | "bad" | "warn" | "muted" | "teal";
export type StackRow = {
  /** Shown in mono; also the row's identity, so a row that stays keeps its place as steps change. */
  label: string;
  detail?: string;
  badge?: { text: string; tone?: StackTone };
  tone?: StackTone;
  /** Megabytes; draws a bar against `sizeMax`. */
  size?: number;
  sizeLabel?: string;
  /** Removed in this step: drawn struck through. */
  gone?: boolean;
};
export type StackStep = {
  title: string;
  caption: string;
  rows: StackRow[];
  /** Lines for the terminal panel. "$ " is a command, "# " a comment, "! " an error. */
  term?: string[];
  meter?: { label: string; value: number; max: number; unit: string };
  result?: { ok: boolean; text: string };
};
export type StackScenario = { id: string; label: string; intro: string; start?: StackRow[]; steps: StackStep[] };
export type StackData = {
  title: string;
  sub: string;
  rowsTitle: string;
  termTitle: string;
  /** The size that fills a whole bar, in megabytes. */
  sizeMax?: number;
  scenarios: StackScenario[];
};
