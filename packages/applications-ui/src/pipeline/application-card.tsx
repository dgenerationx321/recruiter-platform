'use client';

import { formatExpMonths, formatLakhs, formatNotice } from '@recruit/candidates-ui';
import {
  APPLICATION_SOURCE_LABEL,
  type ApplicationCard as Card,
  type ApplicationStage,
  MANUAL_STAGES,
  SCORE_BUCKET_LABEL,
  STAGE_DEFINITIONS,
} from '@recruit/contracts';
import {
  Badge,
  Checkbox,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@recruit/ui';
import { MoreVertical, TriangleAlert } from 'lucide-react';
import { BUCKET_TONE } from './screening-section';

/**
 * One application on the board. Draggable onto a manual stage; "Move to…" in its menu does the
 * same from the keyboard. Selecting it adds it to the bulk-action bar.
 */
export function ApplicationCard({
  card,
  selected,
  onSelect,
  onOpen,
  onMove,
  canMove,
}: {
  card: Card;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onOpen: () => void;
  onMove: (stage: ApplicationStage) => void;
  canMove: boolean;
}) {
  const c = card.candidate;
  const name = c.fullName ?? 'Name not given';
  const role = c.headline ?? [c.currentTitle, c.currentCompany].filter(Boolean).join(' at ');
  const facts = [
    c.totalExpMonths !== null ? formatExpMonths(c.totalExpMonths) : null,
    c.noticeDays !== null ? `${formatNotice(c.noticeDays)} notice` : null,
    c.expectedCtcPaise !== null ? `Exp. ${formatLakhs(c.expectedCtcPaise)}` : null,
  ].filter(Boolean);
  const targets = MANUAL_STAGES.filter((s) => s !== card.stage);

  return (
    <article
      draggable={canMove && card.status === 'active'}
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-card', card.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={cn(
        'group relative grid gap-2 rounded-lg border bg-card p-3 text-sm shadow-xs transition-colors hover:border-primary/40',
        canMove && card.status === 'active' && 'cursor-grab active:cursor-grabbing',
        selected && 'border-primary/60 bg-primary-soft/30',
      )}
    >
      <div className="flex items-start gap-2">
        <Checkbox
          checked={selected}
          onCheckedChange={(v) => onSelect(v === true)}
          aria-label={`Select ${name}`}
          className="mt-0.5"
        />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <button
            type="button"
            onClick={onOpen}
            className="truncate text-left font-semibold hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          >
            {name}
          </button>
          {role ? <p className="truncate text-xs text-muted-foreground">{role}</p> : null}
        </div>
        {canMove && card.status === 'active' ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Actions for ${name}`}
              className="-mt-1 -mr-1 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <MoreVertical className="size-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Move to</DropdownMenuLabel>
              {targets.map((s) => (
                <DropdownMenuItem key={s} onSelect={() => onMove(s)}>
                  {STAGE_DEFINITIONS[s].name}
                </DropdownMenuItem>
              ))}
              <DropdownMenuItem onSelect={onOpen}>More actions…</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {facts.length > 0 ? (
        <p className="text-xs text-muted-foreground tabular-nums">{facts.join(' · ')}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-1">
        {card.score !== null && card.bucket ? (
          <Badge
            tone={BUCKET_TONE[card.bucket]}
            className="text-[11px] tabular-nums"
            title={SCORE_BUCKET_LABEL[card.bucket]}
          >
            AI {card.score}
          </Badge>
        ) : null}
        <Badge className="text-[11px]">{APPLICATION_SOURCE_LABEL[card.source]}</Badge>
        {card.knockoutFailed ? (
          <Badge tone="danger" className="text-[11px]" title="Missed a knockout question">
            <TriangleAlert className="size-3" aria-hidden /> Knockout
          </Badge>
        ) : null}
        {c.skills.slice(0, 2).map((s) => (
          <span key={s} className="rounded bg-subtle px-1.5 py-0.5 text-[11px] font-medium">
            {s}
          </span>
        ))}
      </div>
    </article>
  );
}
