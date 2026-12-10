import { Injectable } from '@nestjs/common';
import {
  candidatePhrases,
  type InterpretedSearch,
  parsePlainSearch,
  type PlainSearchRequest,
} from '@recruit/contracts';
import { type MasterRef, MasterRefs } from '../../masters';

/**
 * v2 natural-language search (docs/prd.md §6.3): turns "Java devs in Pune, 3–5 yrs, notice
 * under 30 days" into the search form's filters. Rules plus the masters, no model, so it answers
 * instantly; the recruiter sees every piece as a chip and can change it.
 */
@Injectable()
export class InterpretSearchUseCase {
  constructor(private readonly masters: MasterRefs) {}

  async execute(input: PlainSearchRequest): Promise<InterpretedSearch> {
    const parsed = parsePlainSearch(input.text);
    const phrases = candidatePhrases(parsed.words);
    const [skills, places] = await Promise.all([
      this.masters.match(
        'skills',
        phrases.map((p) => p.phrase),
      ),
      this.masters.match(
        'locations',
        phrases.map((p) => p.phrase),
      ),
    ]);

    // Longest phrases claim their words first; a word is used once, skills before places.
    const used = new Set<number>();
    const pick = (lookup: Map<string, MasterRef>) => {
      const found: MasterRef[] = [];
      for (const p of phrases) {
        const ref = lookup.get(p.phrase);
        const span = Array.from({ length: p.length }, (_, i) => p.start + i);
        if (!ref || span.some((i) => used.has(i)) || found.some((f) => f.id === ref.id)) continue;
        span.forEach((i) => used.add(i));
        found.push(ref);
      }
      return found;
    };
    const skillRefs = pick(skills).slice(0, 20);
    const placeRefs = pick(places).slice(0, 20);
    const keywords = parsed.words.filter((_, i) => !used.has(i)).join(' ');

    return {
      request: {
        ...parsed.filters,
        keywords,
        skillIds: skillRefs.map((s) => s.id),
        skillMatch: 'all',
        locationIds: placeRefs.map((l) => l.id),
      },
      picked: {
        skills: skillRefs.map((s) => ({ id: s.id, name: s.name })),
        locations: placeRefs.map((l) => ({
          id: l.id,
          name: l.hint ? `${l.name}, ${l.hint}` : l.name,
        })),
      },
      chips: [
        ...skillRefs.map((s) => ({ kind: 'skill' as const, label: s.name })),
        ...placeRefs.map((l) => ({
          kind: 'location' as const,
          label: l.hint ? `${l.name}, ${l.hint}` : l.name,
        })),
        ...parsed.understood.map((u) => ({ kind: 'filter' as const, label: u })),
        ...(keywords ? [{ kind: 'keywords' as const, label: `Words: ${keywords}` }] : []),
      ],
    };
  }
}
