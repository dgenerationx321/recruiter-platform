/** A master entry the parser can match names against. */
export interface VocabularyEntry {
  id: string;
  name: string;
  aliases: string[];
}

/** Exact form: lower case, single spaces, no surrounding punctuation ("Node.js " → "node.js"). */
function exactKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:()[\]-]+|[\s,.;:()[\]-]+$/g, '');
}

/** Loose form: letters, digits, + and # only, so "Node JS", "node.js" and "NodeJS" meet. */
function looseKey(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}+#]/gu, '');
}

/** Matches free-text names (from a resume) to master data ids by name or alias. */
export class Vocabulary {
  private readonly exact = new Map<string, string>();
  private readonly loose = new Map<string, string>();
  private readonly patterns: { id: string; pattern: RegExp }[] = [];

  constructor(entries: VocabularyEntry[]) {
    for (const entry of entries) {
      for (const term of [entry.name, ...entry.aliases]) {
        const exact = exactKey(term);
        const loose = looseKey(term);
        if (exact && !this.exact.has(exact)) this.exact.set(exact, entry.id);
        if (loose && !this.loose.has(loose)) this.loose.set(loose, entry.id);
        if (exact.length >= 2) {
          this.patterns.push({ id: entry.id, pattern: termPattern(exact) });
        }
      }
    }
  }

  match(name: string): string | null {
    return this.exact.get(exactKey(name)) ?? this.loose.get(looseKey(name)) ?? null;
  }

  /** Ids of every entry named anywhere in the text, in master order, without repeats. */
  findIn(text: string): string[] {
    const found = new Set<string>();
    for (const { id, pattern } of this.patterns) {
      if (!found.has(id) && pattern.test(text)) found.add(id);
    }
    return [...found];
  }
}

/**
 * The term as a whole word, case-insensitive. Word edges are "not a letter, digit, + or #", so
 * "C" does not match inside "C++" or "CSS", and "Java" does not match "JavaScript". A term
 * right after a dot is part of a longer name ("js" in "node.js"), so that does not count either.
 */
function termPattern(term: string): RegExp {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}+#.])${escaped}(?![\\p{L}\\p{N}+#])`, 'iu');
}
