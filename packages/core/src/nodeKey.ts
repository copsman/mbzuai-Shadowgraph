import { z } from "zod";
import type { NodeType } from "./types";

/**
 * Graph node keys are "<type>:<id>" (e.g. "file:12", "person:3"). An "identity:<id>" key names a resolved person;
 * graphs draw it as the person nodes of its name variants, so a drawn node never has an identity key.
 * One definition for every API route, page and query that takes a key.
 */
export const NODE_TYPES = [
  "file",
  "person",
  "identity",
  "software",
  "device",
] as const satisfies readonly NodeType[];

const KEY = /^(file|person|identity|software|device):(\d+)$/;

/** Any node key, identities included. */
export const NodeKey = z.string().regex(KEY, "expected a node key <type>:<id>");

/** A key of a node drawn in a graph: any node key except an identity. */
export const DrawnNodeKey = NodeKey.refine(
  (k) => !k.startsWith("identity:"),
  "identities are drawn as their person nodes",
);

/** Splits a node key into its type and numeric id; null when it is not a node key. */
export function parseNodeKey(key: string): { type: NodeType; id: number } | null {
  const m = KEY.exec(key);
  return m ? { type: m[1] as NodeType, id: Number(m[2]) } : null;
}

/** True for a well-formed node key (identities included). */
export function isNodeKey(key: unknown): key is string {
  return typeof key === "string" && KEY.test(key);
}
