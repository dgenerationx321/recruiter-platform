'use client';

import { fieldIssues } from '@recruit/admin-ui';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import {
  BANNER_TONES,
  type BannerTone,
  CMS_LIMITS,
  type CmsBanner,
  type CmsHome,
  type FeaturedCompany,
} from '@recruit/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Skeleton,
  Switch,
  Textarea,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, FileText, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';

const KEY = ['admin', 'cms', 'home'];

const TONE_LABEL: Record<BannerTone, string> = {
  brand: 'Brand colour',
  accent: 'Highlight',
  neutral: 'Plain',
};

/** A banner id people never see; stable across edits so the order can change. */
const bannerId = () => `banner-${Math.random().toString(36).slice(2, 10)}`;

function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/**
 * FR-ADM-11: the job board's home page. Headline, banners (with optional dates), popular
 * searches and featured companies change here without a release.
 */
export function SiteHomeEditor({ pagesHref }: { pagesHref: string }) {
  const api = useApiClient();
  const query = useQuery({ queryKey: KEY, queryFn: () => api.admin.cms.home() });
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeading
          title="Job board content"
          description="What candidates see on the home page. Changes show within a minute."
        />
        <Button asChild variant="outline" size="sm">
          <Link href={pagesHref}>
            <FileText aria-hidden /> Site pages
          </Link>
        </Button>
      </div>
      {query.isPending ? (
        <Skeleton className="h-96" aria-busy aria-label="Loading content" />
      ) : query.isError ? (
        <Alert tone="error" title="Content could not be loaded">
          {describeError(query.error)}
        </Alert>
      ) : (
        <HomeForm initial={query.data} />
      )}
    </div>
  );
}

function HomeForm({ initial }: { initial: CmsHome }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [home, setHome] = useState<CmsHome>(initial);
  const [popular, setPopular] = useState(initial.popularSearches.join(', '));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const patch = (next: Partial<CmsHome>) => setHome((h) => ({ ...h, ...next }));
  const setBanner = (i: number, next: Partial<CmsBanner>) =>
    patch({ banners: home.banners.map((b, j) => (j === i ? { ...b, ...next } : b)) });
  const setCompany = (i: number, next: Partial<FeaturedCompany>) =>
    patch({
      featuredCompanies: home.featuredCompanies.map((c, j) => (j === i ? { ...c, ...next } : c)),
    });

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const saved = await api.admin.cms.updateHome({
        ...home,
        popularSearches: popular
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, CMS_LIMITS.popularSearches),
      });
      queryClient.setQueryData(KEY, saved);
      setHome(saved);
      setPopular(saved.popularSearches.join(', '));
      toast.success('Home page saved');
    } catch (err) {
      const issues = fieldIssues(err);
      if (issues.length > 0) {
        setErrors(Object.fromEntries(issues.map((i) => [i.path, i.message])));
        toast.error('Fix the highlighted fields');
      } else {
        toast.error(describeError(err));
      }
    } finally {
      setBusy(false);
    }
  }

  const err = (path: string) => errors[path];

  return (
    <form onSubmit={(e) => void save(e)} noValidate className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Headline</CardTitle>
          <CardDescription>Leave empty to keep the built-in wording.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field>
            <FieldLabel htmlFor="cms-headline">Headline</FieldLabel>
            <Input
              id="cms-headline"
              value={home.headline}
              maxLength={120}
              onChange={(e) => patch({ headline: e.target.value })}
            />
            <FieldError>{err('headline')}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="cms-subline">Line under it</FieldLabel>
            <Textarea
              id="cms-subline"
              rows={2}
              value={home.subline}
              maxLength={300}
              onChange={(e) => patch({ subline: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="cms-popular">Popular searches (comma-separated)</FieldLabel>
            <Input id="cms-popular" value={popular} onChange={(e) => setPopular(e.target.value)} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1">
            <CardTitle>Banners</CardTitle>
            <CardDescription>
              Up to {CMS_LIMITS.banners}, shown in this order under the search box. Dates are
              optional.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={home.banners.length >= CMS_LIMITS.banners}
            onClick={() =>
              patch({
                banners: [
                  ...home.banners,
                  {
                    id: bannerId(),
                    title: '',
                    body: '',
                    ctaLabel: '',
                    ctaHref: '',
                    tone: 'brand',
                    active: true,
                    startsOn: null,
                    endsOn: null,
                  },
                ],
              })
            }
          >
            <Plus aria-hidden /> Add banner
          </Button>
        </CardHeader>
        <CardContent className="grid gap-4">
          {home.banners.length === 0 ? (
            <p className="text-sm text-muted-foreground">No banners.</p>
          ) : null}
          {home.banners.map((b, i) => (
            <fieldset key={b.id} className="grid gap-3 rounded-xl border p-4">
              <legend className="px-1 text-sm font-semibold">Banner {i + 1}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor={`${b.id}-title`}>Title</FieldLabel>
                  <Input
                    id={`${b.id}-title`}
                    value={b.title}
                    maxLength={80}
                    onChange={(e) => setBanner(i, { title: e.target.value })}
                    aria-invalid={Boolean(err(`banners.${i}.title`))}
                  />
                  <FieldError>{err(`banners.${i}.title`)}</FieldError>
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${b.id}-tone`}>Style</FieldLabel>
                  <Select
                    id={`${b.id}-tone`}
                    value={b.tone}
                    onChange={(e) => setBanner(i, { tone: e.target.value as BannerTone })}
                  >
                    {BANNER_TONES.map((t) => (
                      <option key={t} value={t}>
                        {TONE_LABEL[t]}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor={`${b.id}-body`}>Text</FieldLabel>
                <Input
                  id={`${b.id}-body`}
                  value={b.body}
                  maxLength={200}
                  onChange={(e) => setBanner(i, { body: e.target.value })}
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor={`${b.id}-cta`}>Button text (optional)</FieldLabel>
                  <Input
                    id={`${b.id}-cta`}
                    value={b.ctaLabel}
                    maxLength={30}
                    onChange={(e) => setBanner(i, { ctaLabel: e.target.value })}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${b.id}-href`}>Button link</FieldLabel>
                  <Input
                    id={`${b.id}-href`}
                    value={b.ctaHref}
                    maxLength={300}
                    placeholder="/jobs?q=sales"
                    onChange={(e) => setBanner(i, { ctaHref: e.target.value })}
                    aria-invalid={Boolean(err(`banners.${i}.ctaHref`))}
                  />
                  <FieldError>{err(`banners.${i}.ctaHref`)}</FieldError>
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${b.id}-from`}>Show from</FieldLabel>
                  <Input
                    id={`${b.id}-from`}
                    type="date"
                    value={b.startsOn ?? ''}
                    onChange={(e) => setBanner(i, { startsOn: e.target.value || null })}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${b.id}-to`}>Show until</FieldLabel>
                  <Input
                    id={`${b.id}-to`}
                    type="date"
                    value={b.endsOn ?? ''}
                    onChange={(e) => setBanner(i, { endsOn: e.target.value || null })}
                    aria-invalid={Boolean(err(`banners.${i}.endsOn`))}
                  />
                  <FieldError>{err(`banners.${i}.endsOn`)}</FieldError>
                </Field>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="mr-auto flex items-center gap-2 text-sm">
                  <Switch
                    checked={b.active}
                    onCheckedChange={(v) => setBanner(i, { active: v })}
                    aria-label={`Banner ${i + 1} on`}
                  />
                  Showing
                </label>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Move banner ${i + 1} up`}
                  disabled={i === 0}
                  onClick={() => patch({ banners: move(home.banners, i, i - 1) })}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Move banner ${i + 1} down`}
                  disabled={i === home.banners.length - 1}
                  onClick={() => patch({ banners: move(home.banners, i, i + 1) })}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  aria-label={`Remove banner ${i + 1}`}
                  onClick={() => patch({ banners: home.banners.filter((_, j) => j !== i) })}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </fieldset>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1">
            <CardTitle>Featured companies</CardTitle>
            <CardDescription>
              Shown as &ldquo;Hiring now&rdquo;; each opens a job search. Only list companies that
              agreed to it.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={home.featuredCompanies.length >= CMS_LIMITS.featuredCompanies}
            onClick={() =>
              patch({
                featuredCompanies: [
                  ...home.featuredCompanies,
                  { name: '', logoUrl: '', searchTerm: '' },
                ],
              })
            }
          >
            <Plus aria-hidden /> Add company
          </Button>
        </CardHeader>
        <CardContent className="grid gap-3">
          {home.featuredCompanies.length === 0 ? (
            <p className="text-sm text-muted-foreground">None yet.</p>
          ) : null}
          {home.featuredCompanies.map((c, i) => (
            <div key={i} className="grid items-end gap-3 sm:grid-cols-[1fr_1.4fr_1fr_auto]">
              <Field>
                <FieldLabel htmlFor={`company-${i}-name`}>Company {i + 1}</FieldLabel>
                <Input
                  id={`company-${i}-name`}
                  value={c.name}
                  maxLength={80}
                  onChange={(e) => setCompany(i, { name: e.target.value })}
                  aria-invalid={Boolean(err(`featuredCompanies.${i}.name`))}
                />
                <FieldError>{err(`featuredCompanies.${i}.name`)}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor={`company-${i}-logo`}>Logo address (optional)</FieldLabel>
                <Input
                  id={`company-${i}-logo`}
                  value={c.logoUrl}
                  maxLength={500}
                  placeholder="https://…"
                  onChange={(e) => setCompany(i, { logoUrl: e.target.value })}
                  aria-invalid={Boolean(err(`featuredCompanies.${i}.logoUrl`))}
                />
                <FieldError>{err(`featuredCompanies.${i}.logoUrl`)}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor={`company-${i}-search`}>Searches for</FieldLabel>
                <Input
                  id={`company-${i}-search`}
                  value={c.searchTerm}
                  maxLength={80}
                  placeholder={c.name || 'Company name'}
                  onChange={(e) => setCompany(i, { searchTerm: e.target.value })}
                />
              </Field>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="text-destructive"
                aria-label={`Remove company ${i + 1}`}
                onClick={() =>
                  patch({ featuredCompanies: home.featuredCompanies.filter((_, j) => j !== i) })
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="sticky bottom-4 flex justify-end">
        <Button type="submit" loading={busy} className="shadow-lg">
          Save home page
        </Button>
      </div>
    </form>
  );
}
