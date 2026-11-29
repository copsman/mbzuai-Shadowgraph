/** Design ablations: hub-node graph vs all-pairs file links; generic-value filter on vs off. */
import { allPairsEdgeCount, type LinkFile } from "@sg/core";
import { closeSql, getSql } from "@sg/db";
import { writeMarkdown, writeResult } from "./lib";

const sql = getSql();
const rows = await sql<
  {
    id: number;
    sha256: string;
    created_at: Date | null;
    a: string | null;
    ag: boolean | null;
    l: string | null;
    lg: boolean | null;
    s: string | null;
    sg: boolean | null;
    d: string | null;
  }[]
>`
  select f.id::int, f.sha256, f.created_at,
    pa.name_norm a, pa.is_generic ag, pl.name_norm l, pl.is_generic lg, sw.name_norm s, sw.is_generic sg,
    case when f.camera_make is not null or f.camera_model is not null then coalesce(f.camera_make,'') || '|' || coalesce(f.camera_model,'') end d
  from files f
  left join edges ea on ea.src_type='file' and ea.src_id=f.id and ea.rule='authored_by' left join persons pa on pa.id=ea.dst_id
  left join edges el on el.src_type='file' and el.src_id=f.id and el.rule='last_modified_by' left join persons pl on pl.id=el.dst_id
  left join software sw on sw.name_norm = f.software
  where f.extract_ok`;
const files: LinkFile[] = rows.map((r) => ({
  id: r.id,
  sha256: r.sha256,
  created_at: r.created_at?.toISOString() ?? null,
  author_key: r.a,
  author_raw: r.a,
  author_generic: !!r.ag,
  lmb_key: r.l,
  lmb_raw: r.l,
  lmb_generic: !!r.lg,
  software_key: r.s,
  software_raw: r.s,
  software_generic: !!r.sg,
  device_key: r.d,
  device_raw: r.d,
}));
const [e] = await sql<{ total: number; generic: number; hub: number; file_file: number }[]>`
  select count(*)::int total, count(*) filter (where generic)::int generic,
         count(*) filter (where dst_type <> 'file')::int hub, count(*) filter (where dst_type = 'file')::int file_file from edges`;
const detail = {
  stored_edges: e,
  all_pairs_file_links_without_generic: allPairsEdgeCount(files, false),
  all_pairs_file_links_with_generic: allPairsEdgeCount(files, true),
  default_view_edges: e!.total - e!.generic,
  generic_share_of_edges: e!.generic / e!.total,
};
writeResult("ablation", detail, {
  "design.stored_edges": e!.total,
  "design.all_pairs_edges": detail.all_pairs_file_links_with_generic,
  "design.edge_reduction_factor": detail.all_pairs_file_links_with_generic / e!.total,
});
writeMarkdown(
  "ablation",
  `# Design ablations\n\nHub-node graph stores ${e!.total.toLocaleString()} edges (${e!.hub.toLocaleString()} to hubs, ${e!.file_file} file↔file). Linking every pair of files that share a hub would need ${detail.all_pairs_file_links_with_generic.toLocaleString()} edges (${detail.all_pairs_file_links_without_generic.toLocaleString()} without generic values): ${(detail.all_pairs_file_links_with_generic / e!.total).toFixed(0)}× more.\n\nThe generic-value filter hides ${e!.generic.toLocaleString()} edges (${(detail.generic_share_of_edges * 100).toFixed(1)}%) by default.\n`,
);
console.log(JSON.stringify(detail));
await closeSql();
