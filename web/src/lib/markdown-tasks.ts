/**
 * Checklist items (`- [ ] text`) in Markdown source. The renderer reports a
 * ticked box by where its list item starts in the source; these rewrite the
 * box there, and find the same item again in a newer version of the text.
 */

// A list marker, then the box. Matched where the list item starts.
const BOX_AT = /^((?:[-*+]|\d{1,9}[.)])[ \t]+\[)[ xX]\]/;
// Any line holding a checklist item, also inside quotes or nested lists.
const BOX_LINE = /^([ \t>]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[)[ xX]\][ \t]*(.*)$/gm;

const setBox = (source: string, at: number, checked: boolean) =>
  source.slice(0, at) + (checked ? "x" : " ") + source.slice(at + 1);

/** `source` with the box of the list item starting at `offset` set, or unchanged when no box is there. */
export function toggleTaskAt(source: string, offset: number, checked: boolean): string {
  const prefix = BOX_AT.exec(source.slice(offset))?.[1];
  return prefix === undefined ? source : setBox(source, offset + prefix.length, checked);
}

/** The text after the box on the item's first line: what identifies it in another version. */
export function taskTextAt(source: string, offset: number): string | null {
  const rest = source.slice(offset);
  const box = BOX_AT.exec(rest);
  if (!box) return null;
  const end = rest.indexOf("\n");
  return rest.slice(box[0].length, end === -1 ? undefined : end).trim();
}

/**
 * `source` with the box of the one item whose first line reads `text` set.
 * Null when no item, or more than one, reads that way.
 */
export function toggleTaskByText(source: string, text: string, checked: boolean): string | null {
  const hits = [...source.matchAll(BOX_LINE)].filter((m) => m[2]?.trim() === text);
  const [hit] = hits;
  if (hits.length !== 1 || hit?.[1] === undefined) return null;
  return setBox(source, hit.index + hit[1].length, checked);
}
