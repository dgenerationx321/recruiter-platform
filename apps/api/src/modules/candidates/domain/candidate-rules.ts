import { createHash } from 'node:crypto';
import { dedupeBasis } from '@recruit/contracts';

/** Dedupe rule 2's key: a hash of name + date of birth, so neither is readable in the index. */
export function dedupeKey(fullName: string | null, dob: string | null): string | null {
  const basis = dedupeBasis(fullName, dob);
  return basis ? createHash('sha256').update(basis).digest('hex') : null;
}

/** "r•••@example.com": the first letter and the domain, enough to tell two addresses apart. */
export function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const at = email.lastIndexOf('@');
  if (at < 1) return '•••';
  return `${email[0]}•••${email.slice(at)}`;
}

/** "+91 98•••••210": country code, first two and last three digits. */
export function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  const match = /^(\+91)(\d{10})$/.exec(phone);
  if (match?.[1] && match[2]) {
    const digits = match[2];
    return `${match[1]} ${digits.slice(0, 2)}•••••${digits.slice(-3)}`;
  }
  return `${phone.slice(0, 3)}•••${phone.slice(-3)}`;
}

/** "2021-04" ↔ the first day of that month, as stored in DATE columns (UTC). */
export function monthToDate(month: string | null): Date | null {
  return month ? new Date(`${month}-01T00:00:00.000Z`) : null;
}

export function dateToMonth(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 7) : null;
}

export function dayToDate(day: string | null): Date | null {
  return day ? new Date(`${day}T00:00:00.000Z`) : null;
}

export function dateToDay(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/** Which identity a new or changed contact collides with, if any (dedupe rule 1). */
export function contactClash(
  wanted: { email?: string | null | undefined; phone?: string | null | undefined },
  holders: { id: string; email: string | null; phone: string | null }[],
  selfId?: string,
): { field: 'email' | 'phone'; candidateId: string } | null {
  for (const holder of holders) {
    if (holder.id === selfId) continue;
    if (wanted.email && holder.email === wanted.email) {
      return { field: 'email', candidateId: holder.id };
    }
    if (wanted.phone && holder.phone === wanted.phone) {
      return { field: 'phone', candidateId: holder.id };
    }
  }
  return null;
}
