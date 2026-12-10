'use client';

import { useApiClient } from '@recruit/auth-client/react';
import type { ApplicationDetail } from '@recruit/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { applicationKey, PIPELINE_KEY } from '../lib/keys';
import { OfferSection } from '../offers/offer-section';
import { JoiningDocumentsList } from './joining-documents-list';

/** FR-REC-17: the offer, joining and check-ins in the drawer. */
export function OfferPanel({ detail: d }: { detail: ApplicationDetail }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const save = (saved: ApplicationDetail) => {
    queryClient.setQueryData(applicationKey(d.id), saved);
    void queryClient.invalidateQueries({ queryKey: PIPELINE_KEY });
    void queryClient.invalidateQueries({ queryKey: ['follow-ups'] });
  };
  return (
    <>
      <OfferSection
        offer={d.offer}
        joining={d.joining}
        canMakeOffer={d.can.makeOffer}
        actions={{
          make: async (body) => save(await api.internal.offers.make(d.id, body)),
          update: async (id, body) => save(await api.internal.offers.update(id, body)),
          recordJoining: async (body) => save(await api.internal.offers.recordJoining(d.id, body)),
          exit: async (id, body) => save(await api.internal.offers.exit(id, body)),
          followUp: async (id, body) => save(await api.internal.offers.followUp(id, body)),
        }}
      />
      {d.offer?.status === 'accepted' ? <JoiningDocumentsList offerId={d.offer.id} /> : null}
    </>
  );
}
