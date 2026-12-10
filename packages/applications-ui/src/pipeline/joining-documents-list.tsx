'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { JOINING_DOC_TYPE_LABEL } from '@recruit/contracts';
import { Badge, Button, toast } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';

/**
 * FR-CAN-15: what the candidate uploaded for joining. Opening one is logged, since these are
 * identity and bank documents.
 */
export function JoiningDocumentsList({ offerId }: { offerId: string }) {
  const api = useApiClient();
  const docs = useQuery({
    queryKey: ['offer-documents', offerId],
    queryFn: () => api.internal.offers.joiningDocuments(offerId),
  });
  if (!docs.data || docs.data.length === 0) return null;

  async function open(documentId: string) {
    try {
      const { url } = await api.internal.offers.downloadJoiningDocument(offerId, documentId);
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      toast.error(describeError(e));
    }
  }

  return (
    <section className="grid gap-2" aria-labelledby={`docs-${offerId}`}>
      <h3 id={`docs-${offerId}`} className="text-sm font-semibold">
        Joining documents from the candidate
      </h3>
      <ul className="grid gap-1.5 text-sm">
        {docs.data.map((d) => (
          <li key={d.id} className="flex items-center gap-2 rounded-lg border px-3 py-2">
            <span className="mr-auto grid min-w-0">
              <span className="font-medium">{JOINING_DOC_TYPE_LABEL[d.docType]}</span>
              <span className="truncate text-xs text-muted-foreground">{d.fileName}</span>
            </span>
            {d.ready ? null : <Badge tone="neutral">Virus check</Badge>}
            <Button
              size="sm"
              variant="outline"
              disabled={!d.ready}
              onClick={() => void open(d.id)}
              aria-label={`Open ${d.fileName}`}
            >
              <Download aria-hidden /> Open
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
