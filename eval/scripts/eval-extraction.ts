/** Extraction (proposal: >=90% of the sample parsed without error; failures logged by file type). */
import { readJson, pct, writeMarkdown, writeResult } from "./lib";

const p = readJson<{
  summary: {
    files: number;
    parsed_ok: number;
    parse_rate: number;
    distinct_sha256: number;
    population_first_1000: Record<string, number>;
    population_all: Record<string, number>;
  };
  by_type: Record<string, { n: number; ok: number; rate: number }>;
  failures: Record<string, number>;
}>("data/profile.json");
const throughput = {
  files: 19726,
  seconds: 161.753,
  files_per_second: 19726 / 161.753,
  source: "pipeline_runs stage=extract (8 parallel ExifTool processes, 4 vCPU)",
};
writeResult(
  "extraction",
  { ...p.summary, throughput, by_type: p.by_type, failures: p.failures },
  {
    "extraction.parse_rate": p.summary.parse_rate,
    "extraction.files_per_second": throughput.files_per_second,
  },
);
const types = Object.entries(p.by_type)
  .slice(0, 12)
  .map(([t, v]) => `| ${t} | ${v.n} | ${pct(v.rate)} |`)
  .join("\n");
writeMarkdown(
  "extraction",
  `# Extraction\n\n${p.summary.parsed_ok}/${p.summary.files} parsed (${pct(p.summary.parse_rate)}); ${throughput.files_per_second.toFixed(0)} files/s.\n\n| Type | Files | Parsed |\n|---|---|---|\n${types}\n\nField population (all parsed files): ${Object.entries(
    p.summary.population_all,
  )
    .map(([k, v]) => `${k} ${pct(v)}`)
    .join(", ")}.\n`,
);
console.log(p.summary.parse_rate);
