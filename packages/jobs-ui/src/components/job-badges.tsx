import {
  CLIENT_JOB_STATUS_LABEL,
  type ClientJobStatus,
  JOB_PRIORITY_LABEL,
  JOB_STATUS_LABEL,
  type JobPriority,
  type JobStatus,
} from '@recruit/contracts';
import { Badge } from '@recruit/ui';
import { PRIORITY_TONE, STATUS_TONE } from '../lib/format';

const DOT: Record<string, string> = {
  success: 'bg-success',
  accent: 'bg-accent',
  danger: 'bg-destructive',
  brand: 'bg-primary',
  neutral: 'bg-muted-foreground/60',
};

/** Status pill with a coloured dot, so the state is not carried by colour alone. */
export function JobStatusBadge({ status }: { status: JobStatus | ClientJobStatus }) {
  const tone = STATUS_TONE[status];
  const label = status === 'closed' ? CLIENT_JOB_STATUS_LABEL.closed : JOB_STATUS_LABEL[status];
  return (
    <Badge tone={tone}>
      <span className={`size-1.5 rounded-full ${DOT[tone]}`} aria-hidden />
      {label}
    </Badge>
  );
}

/** Only high and urgent priorities are worth a badge; normal is the quiet default. */
export function PriorityBadge({ priority }: { priority: JobPriority }) {
  if (priority === 'normal' || priority === 'low') return null;
  return <Badge tone={PRIORITY_TONE[priority]}>{JOB_PRIORITY_LABEL[priority]}</Badge>;
}
