import { isDeepStrictEqual } from "node:util";

/**
 * What a data file holds that this build can't read, kept so a write puts it back as it was.
 *
 * One data folder can be open on two computers at once (a shared drive), and the other one may run a
 * newer release. Its fields this build doesn't know, the enum values it doesn't know (a new task status,
 * a new label colour) and the list items holding them must survive this build's next write, instead of
 * being stripped by the schema or the whole file being taken for a bad hand edit.
 *
 * - `keys`: fields the schema doesn't have (it strips them); written back when the value lacks them.
 * - `shadows`: a value the schema rejected with "not one of these options" whose field could be left
 *   out (an optional / defaulted field, or a record entry). The parsed value got the default; the raw
 *   value is written back as long as this build didn't change that field.
 * - `opaque`: list items that held such a value in a required field: left out of the parsed value (this
 *   build never sees them) and put back at their place on every write.
 * - `children`: the same, for nested objects (by key) and list items (by `id`, else by position).
 */
export interface Carry {
  keys?: Record<string, unknown>;
  shadows?: Record<string, { raw: unknown; parsed: unknown }>;
  opaque?: { at: number; id?: string; value: unknown }[];
  children?: Map<string, Carry>;
}

type Issue = { code?: string; path: readonly PropertyKey[] };
type Plain = Record<string, unknown>;

const isPlain = (v: unknown): v is Plain => v !== null && typeof v === "object" && !Array.isArray(v);
const idOf = (v: unknown): string | undefined => (isPlain(v) && typeof v.id === "string" ? v.id : undefined);
const itemKey = (item: unknown, index: number): string => {
  const id = idOf(item);
  return id === undefined ? `#${index}` : `id:${id}`;
};

/**
 * Sets aside, in a parsed-but-not-yet-valid JSON value, the values a newer build may have written
 * (unknown enum options), so the rest parses; then describes everything to carry through writes.
 */
export class CarryCollector {
  /** Fields removed from an object (by reference) because their value wasn't one of the options. */
  private readonly shadows = new Map<object, Map<string, unknown>>();
  /** Fields that can't be left out and sit outside any list: never set aside again. */
  private readonly stuck = new Map<object, Set<string>>();
  /** List items taken out of a list (by reference), with their index in the original list. */
  private readonly opaque = new Map<unknown[], { orig: number; value: unknown }[]>();
  /** How many values were set aside. */
  count = 0;

  /** Sets aside what `issues` point at, when it can be. Returns whether anything changed. */
  setAside(json: unknown, issues: readonly Issue[]): boolean {
    // Resolve every path first: setting one aside moves list items, which would make later paths stale.
    const targets: { chain: unknown[]; path: readonly PropertyKey[] }[] = [];
    for (const issue of issues) {
      if (issue.path.length === 0) continue;
      const chain: unknown[] = [json];
      let ok = true;
      for (let i = 0; i < issue.path.length - 1; i++) {
        const node = chain[i];
        if (node === null || typeof node !== "object") {
          ok = false;
          break;
        }
        chain.push((node as Record<PropertyKey, unknown>)[issue.path[i] as PropertyKey]);
      }
      const parent = chain[chain.length - 1];
      if (!ok || parent === null || typeof parent !== "object") continue;
      const key = issue.path[issue.path.length - 1];
      const missingAfterSetAside = isPlain(parent) && typeof key === "string" && this.shadows.get(parent)?.has(key);
      if (issue.code !== "invalid_value" && !missingAfterSetAside) continue;
      targets.push({ chain, path: issue.path });
    }

    let changed = false;
    for (const { chain, path } of targets) {
      const parent = chain[chain.length - 1] as object;
      const key = path[path.length - 1];
      if (Array.isArray(parent)) {
        if (typeof key === "number") changed = this.takeItem(parent, parent[key]) || changed;
        continue;
      }
      if (typeof key !== "string") continue;
      const p = parent as Plain;
      const shadowed = this.shadows.get(p);
      if (shadowed?.has(key)) {
        // Leaving it out made it "required": put it back and set aside the list item holding it.
        p[key] = shadowed.get(key);
        shadowed.delete(key);
        this.count--;
        const at = this.innermostItem(chain);
        if (at) changed = this.takeItem(at.list, at.item) || changed;
        else this.stuckSet(p).add(key);
        continue;
      }
      if (this.stuck.get(p)?.has(key) || !(key in p)) continue;
      if (!shadowed) this.shadows.set(p, new Map([[key, p[key]]]));
      else shadowed.set(key, p[key]);
      delete p[key];
      this.count++;
      changed = true;
    }
    return changed;
  }

  /**
   * What to carry, given the JSON as set aside (`working`) and what the schema made of it. `retired`:
   * top-level fields a migration in the schema removes on purpose (never carried back).
   */
  build(working: unknown, parsed: unknown, retired: readonly string[] = []): Carry | undefined {
    const children = new Map<string, Carry>();
    const keys: Record<string, unknown> = {};
    const shadows: Record<string, { raw: unknown; parsed: unknown }> = {};
    let opaque: Carry["opaque"];
    if (Array.isArray(working) && Array.isArray(parsed)) {
      const taken = this.opaque.get(working);
      if (taken?.length) {
        opaque = [...taken].sort((a, b) => a.orig - b.orig).map(({ orig, value }) => ({ at: orig, id: idOf(value), value }));
      }
      working.forEach((item, i) => {
        const child = this.build(item, parsed[i]);
        if (child) children.set(itemKey(parsed[i], i), child);
      });
    } else if (isPlain(working) && isPlain(parsed)) {
      for (const [key, value] of Object.entries(working)) {
        if (!(key in parsed)) {
          if (!retired.includes(key)) keys[key] = value;
          continue;
        }
        const child = this.build(value, parsed[key]);
        if (child) children.set(key, child);
      }
      for (const [key, raw] of this.shadows.get(working) ?? []) {
        shadows[key] = { raw, parsed: structuredClone(parsed[key]) };
      }
    } else {
      return undefined;
    }
    const carry: Carry = {};
    if (Object.keys(keys).length > 0) carry.keys = keys;
    if (Object.keys(shadows).length > 0) carry.shadows = shadows;
    if (opaque) carry.opaque = opaque;
    if (children.size > 0) carry.children = children;
    return carry.keys || carry.shadows || carry.opaque || carry.children ? carry : undefined;
  }

  private stuckSet(p: object): Set<string> {
    let set = this.stuck.get(p);
    if (!set) {
      set = new Set();
      this.stuck.set(p, set);
    }
    return set;
  }

  /** The innermost list (and its item) along an issue's path that holds the field it ends at. */
  private innermostItem(chain: unknown[]): { list: unknown[]; item: unknown } | null {
    for (let i = chain.length - 2; i >= 0; i--) {
      const node = chain[i];
      if (Array.isArray(node)) return { list: node, item: chain[i + 1] };
    }
    return null;
  }

  private takeItem(list: unknown[], item: unknown): boolean {
    const index = list.indexOf(item);
    if (index < 0) return false;
    list.splice(index, 1);
    this.restoreWithin(item);
    let taken = this.opaque.get(list);
    if (!taken) {
      taken = [];
      this.opaque.set(list, taken);
    }
    // Its index in the original list: step over the items taken out before it.
    let orig = index;
    for (const t of [...taken].sort((a, b) => a.orig - b.orig)) if (t.orig <= orig) orig++;
    taken.push({ orig, value: item });
    this.count++;
    return true;
  }

  /** Puts back, inside a value about to be carried whole, every field set aside from it. */
  private restoreWithin(value: unknown): void {
    if (Array.isArray(value)) {
      for (const item of value) this.restoreWithin(item);
      const taken = this.opaque.get(value);
      if (taken) {
        for (const t of [...taken].sort((a, b) => a.orig - b.orig)) value.splice(Math.min(t.orig, value.length), 0, t.value);
        this.count -= taken.length;
        this.opaque.delete(value);
      }
      return;
    }
    if (!isPlain(value)) return;
    for (const child of Object.values(value)) this.restoreWithin(child);
    const shadowed = this.shadows.get(value);
    if (shadowed) {
      for (const [key, raw] of shadowed) value[key] = raw;
      this.count -= shadowed.size;
      this.shadows.delete(value);
    }
  }
}

/** `value` as it should be written: with everything in `carry` put back. `value` is not changed. */
export function withCarried(value: unknown, carry: Carry | undefined): unknown {
  if (!carry) return value;
  if (Array.isArray(value)) {
    const out = value.map((item, i) => withCarried(item, carry.children?.get(itemKey(item, i))));
    if (carry.opaque) {
      const ids = new Set(value.map(idOf).filter((id) => id !== undefined));
      for (const item of carry.opaque) {
        if (item.id !== undefined && ids.has(item.id)) continue;
        out.splice(Math.min(item.at, out.length), 0, item.value);
      }
    }
    return out;
  }
  if (!isPlain(value)) return value;
  const out: Plain = { ...value };
  for (const [key, shadow] of Object.entries(carry.shadows ?? {})) {
    if (isDeepStrictEqual(value[key], shadow.parsed)) out[key] = shadow.raw;
  }
  for (const [key, raw] of Object.entries(carry.keys ?? {})) if (!(key in value)) out[key] = raw;
  for (const [key, child] of carry.children ?? []) if (key in value) out[key] = withCarried(value[key], child);
  return out;
}

/**
 * Watches, in an `update()` draft, every field that holds a carried shadow, so a write the mutator makes
 * to it (an assignment or a `delete`, even of a field this build sees as absent) ends the carrying: the
 * newer build's value is kept only while this build leaves the field alone. Each such field becomes an
 * accessor reading as the parsed value (not enumerable when that is absent, so the draft looks the
 * same); assigning turns it back into a plain field. Call the returned function once the mutator is
 * done: it gives `carry` without the shadows the mutator wrote (`carry` itself is not changed).
 */
export function watchShadows(draft: unknown, carry: Carry | undefined): () => Carry | undefined {
  const watched: { holder: Plain; key: string; get: () => unknown; shadows: Record<string, unknown> }[] = [];
  const visit = (value: unknown, node: Carry): void => {
    if (Array.isArray(value)) {
      value.forEach((item, i) => {
        const child = node.children?.get(itemKey(item, i));
        if (child) visit(item, child);
      });
      return;
    }
    if (!isPlain(value)) return;
    for (const [key, child] of node.children ?? []) if (key in value) visit(value[key], child);
    for (const key of Object.keys(node.shadows ?? {})) {
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (desc && !("value" in desc && desc.configurable)) continue;
      const current = desc?.value;
      const get = () => current;
      Object.defineProperty(value, key, {
        get,
        set(next: unknown) {
          Object.defineProperty(this, key, { value: next, writable: true, enumerable: true, configurable: true });
        },
        enumerable: desc !== undefined,
        configurable: true,
      });
      watched.push({ holder: value, key, get, shadows: node.shadows as Record<string, unknown> });
    }
  };
  if (carry) visit(draft, carry);

  return () => {
    const written = new Map<Record<string, unknown>, Set<string>>();
    for (const { holder, key, get, shadows } of watched) {
      const desc = Object.getOwnPropertyDescriptor(holder, key);
      if (desc?.get === get) {
        // Untouched: back to a plain field (or none), as the draft was handed out.
        if (desc.enumerable) Object.defineProperty(holder, key, { value: get(), writable: true, enumerable: true, configurable: true });
        else delete holder[key];
        continue;
      }
      let keys = written.get(shadows);
      if (!keys) {
        keys = new Set();
        written.set(shadows, keys);
      }
      keys.add(key);
    }
    return written.size === 0 || !carry ? carry : withoutShadows(carry, written);
  };
}

/** `carry` without the listed shadows (by their `shadows` record); empty nodes are left out. */
function withoutShadows(carry: Carry, written: Map<Record<string, unknown>, Set<string>>): Carry | undefined {
  const out: Carry = {};
  if (carry.keys) out.keys = carry.keys;
  if (carry.opaque) out.opaque = carry.opaque;
  if (carry.shadows) {
    const drop = written.get(carry.shadows);
    const kept = Object.entries(carry.shadows).filter(([key]) => !drop?.has(key));
    if (kept.length > 0) out.shadows = Object.fromEntries(kept);
  }
  if (carry.children) {
    const children = new Map<string, Carry>();
    for (const [key, child] of carry.children) {
      const next = withoutShadows(child, written);
      if (next) children.set(key, next);
    }
    if (children.size > 0) out.children = children;
  }
  return out.keys || out.shadows || out.opaque || out.children ? out : undefined;
}
