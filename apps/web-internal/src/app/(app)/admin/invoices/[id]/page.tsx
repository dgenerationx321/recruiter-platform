'use client';

import { InvoiceDetailView } from '@recruit/admin-ui';
import { useParams } from 'next/navigation';

export default function AdminInvoicePage() {
  const { id } = useParams<{ id: string }>();
  return <InvoiceDetailView id={id} mode="admin" backHref="/admin/invoices" />;
}
