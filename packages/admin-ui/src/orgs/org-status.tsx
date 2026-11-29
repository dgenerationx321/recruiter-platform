import { ORG_STATUS_LABEL, type OrgStatus } from '@recruit/contracts';
import { Badge } from '@recruit/ui';

const TONE: Record<OrgStatus, 'success' | 'accent' | 'neutral'> = {
  active: 'success',
  on_hold: 'accent',
  archived: 'neutral',
};

export function OrgStatusBadge({ status }: { status: OrgStatus }) {
  return <Badge tone={TONE[status]}>{ORG_STATUS_LABEL[status]}</Badge>;
}
