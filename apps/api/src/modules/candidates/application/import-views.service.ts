import { Injectable } from '@nestjs/common';
import type {
  ImportJobItem,
  ImportKind,
  ImportRowItem,
  ImportRowOutcome,
  ImportStatus,
  PersonRef,
} from '@recruit/contracts';
import { UserDirectory } from '../../auth';
import type { ImportJobRecord } from '../infra/imports.repository';
import { ImportsRepository } from '../infra/imports.repository';

/** Import jobs and rows as the workspace shows them. */
@Injectable()
export class ImportViews {
  constructor(
    private readonly repository: ImportsRepository,
    private readonly directory: UserDirectory,
  ) {}

  async jobs(rows: ImportJobRecord[]): Promise<ImportJobItem[]> {
    const people = await this.directory.findMany([
      ...new Set(rows.flatMap((r) => (r.createdBy ? [r.createdBy] : []))),
    ]);
    return rows.map((r) => {
      const creator = r.createdBy ? people.get(r.createdBy) : undefined;
      return {
        id: r.id,
        kind: r.kind as ImportKind,
        fileName: r.file.originalName,
        status: r.status as ImportStatus,
        counts: {
          total: r.totalRows,
          processed: r.processedRows,
          created: r.createdCount,
          duplicate: r.duplicateCount,
          failed: r.failedCount,
          skipped: r.skippedCount,
        },
        error: r.error,
        createdBy: creator
          ? ({
              id: creator.id,
              fullName: creator.fullName,
              email: creator.email,
            } satisfies PersonRef)
          : null,
        createdAt: r.createdAt.toISOString(),
        startedAt: r.startedAt?.toISOString() ?? null,
        finishedAt: r.finishedAt?.toISOString() ?? null,
      };
    });
  }

  async job(row: ImportJobRecord): Promise<ImportJobItem> {
    const [item] = await this.jobs([row]);
    if (!item) throw new Error('unreachable');
    return item;
  }

  async rows(
    rows: {
      rowNo: number;
      label: string;
      outcome: string;
      message: string | null;
      candidateId: string | null;
    }[],
  ): Promise<ImportRowItem[]> {
    const ids = [...new Set(rows.flatMap((r) => (r.candidateId ? [r.candidateId] : [])))];
    const names = new Map(
      (await this.repository.candidateNames(ids)).map((c) => [c.id, c.fullName]),
    );
    return rows.map((r) => ({
      rowNo: r.rowNo,
      label: r.label,
      outcome: r.outcome as ImportRowOutcome,
      message: r.message,
      // A candidate deleted since the import is shown without a link.
      candidate:
        r.candidateId && names.has(r.candidateId)
          ? { id: r.candidateId, fullName: names.get(r.candidateId) ?? null }
          : null,
    }));
  }
}
