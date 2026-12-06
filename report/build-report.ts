/**
 * Builds the final report as a Word document in the exact format of the course brief (A4, 2.5 cm margins,
 * Times New Roman 12 pt justified, 1.15 line spacing, 0/6 pt paragraph spacing, title 16 pt bold centred,
 * headings 14/12 pt bold with 12/6 pt spacing, tables and captions 10 pt single-spaced, monospace code 10 pt,
 * page numbers bottom right). Content and numbers come from scripts/report/content.ts and eval/results.
 *
 *   pnpm report                                  → report/out/Shadowgraph_Final_Report.docx (no credentials)
 *   pnpm report --commit v1.3.2 --submission     → adds the grader login and Appendix G (credentials for full access
 *                                                  from a local computer) from .data/secrets.env and the environment;
 *                                                  never commit it. Needs SUPABASE_POOLER_HOST (the dedicated
 *                                                  pooler db.<ref>.supabase.co, IPv6 only, or a shared pooler);
 *                                                  SUPABASE_SHARED_POOLER_HOST adds IPv4 lines; ACCESS_VALID_UNTIL
 *                                                  overrides the expiry date shown.
 *
 * Without --commit the report names the current version's release tag when it exists, otherwise HEAD.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  ImageRun,
  LevelFormat,
  LineRuleType,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IParagraphOptions,
} from "docx";
import { buildReport, type Block, type Inline, type ReportData, type ReportDoc } from "../scripts/report/content";
import { loadAiConfig } from "@sg/ai/config";
import { parseEnv, PROCESS_SECRETS, submissionAccess } from "../scripts/report/access";
import { loadReportData, releaseTag } from "../scripts/report/load";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const git = (...args: string[]) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();

// ---------- arguments ----------
const argv = process.argv.slice(2);
const arg = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const submission = argv.includes("--submission");
const tagExists = (t: string) => {
  try {
    git("rev-parse", "--verify", "--quiet", `${t}^{commit}`);
    return true;
  } catch {
    return false;
  }
};
const TAG = releaseTag(ROOT);
const ref = arg("--commit") ?? (tagExists(TAG) ? TAG : "HEAD");
const sha = git("rev-parse", `${ref}^{commit}`);
const out = arg("--out") ?? path.join(ROOT, `report/out/Shadowgraph_Final_Report${submission ? "_submission" : ""}.docx`);

// ---------- data ----------
/** `.data/secrets.env`, plus the API keys and pooler host from the process environment when the file lacks them. */
function secretEnv(): Record<string, string> {
  const env = parseEnv(readFileSync(path.join(ROOT, ".data/secrets.env"), "utf8"));
  for (const k of [...PROCESS_SECRETS, "SUPABASE_POOLER_HOST", "SUPABASE_SHARED_POOLER_HOST", "STUDY_USER"]) {
    const v = process.env[k]?.trim();
    if (!env[k] && v) env[k] = v;
  }
  return env;
}
function submissionData(): Pick<ReportData, "grader" | "access"> {
  if (!submission) return { grader: null, access: null };
  const env = secretEnv();
  if (!env.GRADER_PASSWORD) throw new Error("GRADER_PASSWORD missing in .data/secrets.env");
  const ai = loadAiConfig();
  return {
    grader: { user: process.env.GRADER_USER ?? "grader", password: env.GRADER_PASSWORD },
    access: submissionAccess(env, {
      projectRef: "vjthzcxnaobgonciolss",
      validUntil: process.env.ACCESS_VALID_UNTIL ?? "5 January 2027",
      openaiModel: ai.OPENAI_MODEL,
      jevModel: ai.JEV_MODEL,
    }),
  };
}
const loadData = () => loadReportData(ROOT, { commit: { sha, ref }, ...submissionData() });

// ---------- rendering (formats from the brief) ----------
const FONT = "Times New Roman";
const MONO = "Courier New";
const PT = (n: number) => n * 2; // docx sizes are half-points
const TEXT_WIDTH = 11906 - 2 * 1417; // A4 width minus 2.5 cm margins, in DXA
const body: IParagraphOptions = { alignment: AlignmentType.JUSTIFIED, spacing: { before: 0, after: 120, line: 276, lineRule: LineRuleType.AUTO } };

function runs(inl: Inline[], size = PT(12)): (TextRun | ExternalHyperlink)[] {
  return inl.map((r) => {
    if (typeof r === "string") return new TextRun({ text: r, font: FONT, size });
    if ("b" in r) return new TextRun({ text: r.b, font: FONT, size, bold: true });
    if ("i" in r) return new TextRun({ text: r.i, font: FONT, size, italics: true });
    if ("code" in r) return new TextRun({ text: r.code, font: MONO, size: Math.min(size, PT(10)) });
    return new ExternalHyperlink({
      link: r.url,
      children: [new TextRun({ text: r.link, font: FONT, size, color: "1F4E99", underline: {} })],
    });
  });
}
const heading = (text: string, level: 1 | 2, pageBreakBefore = false) =>
  new Paragraph({
    keepNext: true,
    pageBreakBefore,
    spacing: { before: 240, after: 120, line: 276, lineRule: LineRuleType.AUTO },
    children: [new TextRun({ text, font: FONT, size: PT(level === 1 ? 14 : 12), bold: true })],
  });
const caption = (text: string) =>
  new Paragraph({ spacing: { before: 60, after: 120, line: 240, lineRule: LineRuleType.AUTO }, children: [new TextRun({ text, font: FONT, size: PT(10) })] });

function pngSize(file: string): { w: number; h: number } {
  const b = readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

/**
 * One content block. Captions go below tables and figures, so every body paragraph keeps the brief's 0 pt before
 * and 6 pt after: the caption's own spacing separates a table from the text that follows, without blank lines.
 */
function block(b: Block): (Paragraph | Table)[] {
  switch (b.kind) {
    case "p":
      return [new Paragraph({ ...body, children: runs(b.runs) })];
    case "h2":
      return [heading(b.text, 2)];
    case "bullets":
      return b.items.map(
        (item, i) =>
          new Paragraph({
            ...body,
            // a tight list keeps the paragraph gap only after its last item
            spacing: { ...body.spacing, after: b.tight && i < b.items.length - 1 ? 0 : 120 },
            numbering: { reference: "bullets", level: 0 },
            children: runs(item),
          }),
      );
    case "code":
      return b.lines.map(
        (l, i) =>
          new Paragraph({
            spacing: { before: 0, after: i === b.lines.length - 1 ? 120 : 0, line: 240, lineRule: LineRuleType.AUTO },
            shading: { type: ShadingType.CLEAR, fill: "F2F2F2", color: "auto" },
            children: [new TextRun({ text: l, font: MONO, size: PT(10) })],
          }),
      );
    case "figure": {
      const file = path.join(ROOT, b.path);
      const { w, h } = pngSize(file);
      const widthPx = (b.widthCm / 2.54) * 96;
      return [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          keepNext: true,
          spacing: { before: 60, after: 0, line: 240, lineRule: LineRuleType.AUTO },
          children: [new ImageRun({ type: "png", data: readFileSync(file), transformation: { width: widthPx, height: (widthPx * h) / w } })],
        }),
        caption(b.caption),
      ];
    }
    case "table": {
      const cols = b.widths.map((p) => Math.round((p / 100) * TEXT_WIDTH));
      cols[cols.length - 1] = TEXT_WIDTH - cols.slice(0, -1).reduce((a, x) => a + x, 0);
      const border = { style: BorderStyle.SINGLE, size: 4, color: "808080" };
      const cell = (text: string, i: number, head: boolean) =>
        new TableCell({
          width: { size: cols[i]!, type: WidthType.DXA },
          borders: { top: border, bottom: border, left: border, right: border },
          shading: head ? { type: ShadingType.CLEAR, fill: "E7E9EE", color: "auto" } : undefined,
          // Word's default cell padding: none above or below, a little at the sides
          margins: { top: 0, bottom: 0, left: 80, right: 80 },
          children: [
            new Paragraph({
              // keepNext holds the table together with its caption below
              keepNext: true,
              spacing: { before: 0, after: 0, line: 240, lineRule: LineRuleType.AUTO },
              children: [new TextRun({ text, font: FONT, size: PT(10), bold: head })],
            }),
          ],
        });
      return [
        new Table({
          width: { size: TEXT_WIDTH, type: WidthType.DXA },
          columnWidths: cols,
          rows: [
            new TableRow({ tableHeader: true, children: b.header.map((h, i) => cell(h, i, true)) }),
            ...b.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, i, false)) })),
          ],
        }),
        caption(b.caption),
      ];
    }
  }
}

function render(doc: ReportDoc): Document {
  const children: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 60, line: 276, lineRule: LineRuleType.AUTO },
      children: [new TextRun({ text: doc.title, font: FONT, size: PT(16), bold: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 120, line: 276, lineRule: LineRuleType.AUTO },
      children: [new TextRun({ text: doc.members, font: FONT, size: PT(12) })],
    }),
    heading("Abstract", 1),
    ...doc.abstract.map((p) => new Paragraph({ ...body, children: runs(p) })),
  ];
  const blocks = (bs: Block[]) => bs.flatMap((b) => block(b));
  for (const s of doc.sections) children.push(heading(s.title, 1), ...blocks(s.blocks));
  // the appendices start on a new page; a break on the heading itself never leaves an empty page behind
  doc.appendices.forEach((s, i) => children.push(heading(s.title, 1, i === 0), ...blocks(s.blocks)));
  return new Document({
    creator: doc.members,
    title: doc.title,
    styles: { default: { document: { run: { font: FONT, size: PT(12) }, paragraph: { spacing: { before: 0, after: 120, line: 276, lineRule: LineRuleType.AUTO } } } } },
    numbering: {
      config: [
        {
          reference: "bullets",
          levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } }],
        },
      ],
    },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1417, right: 1417, bottom: 1417, left: 1417, footer: 567 } } },
        footers: {
          default: new Footer({
            children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: PT(10) })] })],
          }),
        },
        children,
      },
    ],
  });
}

const data = loadData();
const report = buildReport(data);
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, await Packer.toBuffer(render(report)));
console.log(`${path.relative(ROOT, out)} — commit ${data.commit.sha.slice(0, 12)} (${data.commit.ref})${submission ? " — SUBMISSION copy with credentials (Appendix G): do not commit it; send it only to the examiner" : ""}`);
