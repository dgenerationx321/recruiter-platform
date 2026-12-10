'use client';

import { ConfirmDialog, fieldIssues } from '@recruit/admin-ui';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import { CMS_LIMITS, type CmsPageDetail } from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Skeleton,
  Switch,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FilePlus2, FileText } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { RichTextEditor } from '../components/rich-text-editor';

const KEY = ['admin', 'cms', 'pages'];

/** Pages the site links to already; creating them fills those links. */
const SUGGESTED = [
  { slug: 'privacy', title: 'Privacy Notice' },
  { slug: 'terms', title: 'Terms of Use' },
  { slug: 'about', title: 'About us' },
];

/** FR-ADM-11: the site's static pages (about, privacy, terms…). */
export function SitePagesList({ basePath, homeHref }: { basePath: string; homeHref: string }) {
  const api = useApiClient();
  const list = useQuery({ queryKey: KEY, queryFn: () => api.admin.cms.pages() });
  const taken = new Set(list.data?.map((p) => p.slug));
  const missing = SUGGESTED.filter((s) => !taken.has(s.slug));
  return (
    <div className="grid gap-6">
      <Link
        href={homeHref}
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Home page content
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeading
          title="Site pages"
          description="Pages on the job board such as About us, the privacy notice and terms."
        />
        <Button asChild disabled={(list.data?.length ?? 0) >= CMS_LIMITS.pages}>
          <Link href={`${basePath}/new`}>
            <FilePlus2 aria-hidden /> New page
          </Link>
        </Button>
      </div>
      {missing.length > 0 && list.data ? (
        <Alert tone="info" title="The site links to pages that do not exist yet">
          <span className="flex flex-wrap gap-2">
            {missing.map((m) => (
              <Link
                key={m.slug}
                href={`${basePath}/new?slug=${m.slug}&title=${encodeURIComponent(m.title)}`}
                className="font-semibold underline"
              >
                Write {m.title}
              </Link>
            ))}
          </span>
        </Alert>
      ) : null}
      {list.isPending ? (
        <Skeleton className="h-40" aria-busy aria-label="Loading pages" />
      ) : list.isError ? (
        <Alert tone="error">{describeError(list.error)}</Alert>
      ) : list.data.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-xl border border-dashed bg-card px-6 py-14 text-center">
          <FileText className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-semibold">No pages yet</p>
        </div>
      ) : (
        <Card>
          <CardContent className="pt-2">
            <ul className="grid divide-y">
              {list.data.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <div className="mr-auto grid min-w-0">
                    <Link href={`${basePath}/${p.id}`} className="font-semibold hover:underline">
                      {p.title}
                    </Link>
                    <span className="font-mono text-xs text-muted-foreground">/p/{p.slug}</span>
                  </div>
                  {p.showInFooter ? <Badge tone="neutral">In footer</Badge> : null}
                  <Badge tone={p.published ? 'success' : 'accent'}>
                    {p.published ? 'Published' : 'Draft'}
                  </Badge>
                  <span className="text-muted-foreground">{relativeTime(p.updatedAt)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** Writes one page; `id` "new" makes one. */
export function SitePageEditor({
  id,
  basePath,
  suggested,
}: {
  id: string;
  basePath: string;
  suggested?: { slug?: string; title?: string };
}) {
  const api = useApiClient();
  const isNew = id === 'new';
  const query = useQuery({
    queryKey: [...KEY, id],
    queryFn: () => api.admin.cms.page(id),
    enabled: !isNew,
  });
  if (!isNew && query.isPending)
    return <Skeleton className="h-96" aria-busy aria-label="Loading page" />;
  if (!isNew && query.isError) return <Alert tone="error">{describeError(query.error)}</Alert>;
  return (
    <PageForm
      key={query.data?.version ?? 'new'}
      page={isNew ? null : (query.data ?? null)}
      basePath={basePath}
      suggested={suggested}
    />
  );
}

function PageForm({
  page,
  basePath,
  suggested,
}: {
  page: CmsPageDetail | null;
  basePath: string;
  suggested?: { slug?: string; title?: string } | undefined;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [title, setTitle] = useState(page?.title ?? suggested?.title ?? '');
  const [slug, setSlug] = useState(page?.slug ?? suggested?.slug ?? '');
  const [body, setBody] = useState(page?.bodyHtml ?? '');
  const [published, setPublished] = useState(page?.published ?? false);
  const [footer, setFooter] = useState(page?.showInFooter ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const autoSlug = (t: string) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const input = { title, slug, bodyHtml: body, published, showInFooter: footer };
      const saved = page
        ? await api.admin.cms.updatePage(page.id, { ...input, version: page.version })
        : await api.admin.cms.createPage(input);
      await queryClient.invalidateQueries({ queryKey: KEY });
      toast.success(saved.published ? 'Page saved and live' : 'Draft saved');
      if (!page) router.replace(`${basePath}/${saved.id}`);
      else queryClient.setQueryData([...KEY, page.id], saved);
    } catch (err) {
      const issues = fieldIssues(err);
      if (issues.length > 0) setErrors(Object.fromEntries(issues.map((i) => [i.path, i.message])));
      else toast.error(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!page) return;
    setBusy(true);
    try {
      await api.admin.cms.deletePage(page.id);
      await queryClient.invalidateQueries({ queryKey: KEY });
      toast.success('Page deleted');
      router.replace(basePath);
    } catch (err) {
      toast.error(describeError(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} noValidate className="grid max-w-3xl gap-5">
      <Link
        href={basePath}
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Site pages
      </Link>
      <PageHeading title={page ? `Edit ${page.title}` : 'New page'} />
      <Field>
        <FieldLabel htmlFor="page-title">Title</FieldLabel>
        <Input
          id="page-title"
          value={title}
          maxLength={120}
          onChange={(e) => {
            setTitle(e.target.value);
            if (!page && !suggested?.slug) setSlug(autoSlug(e.target.value));
          }}
          aria-invalid={Boolean(errors.title)}
        />
        <FieldError>{errors.title}</FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor="page-slug">Address</FieldLabel>
        <div className="flex items-center gap-1 text-sm">
          <span className="text-muted-foreground">/p/</span>
          <Input
            id="page-slug"
            value={slug}
            maxLength={60}
            onChange={(e) => setSlug(e.target.value)}
            aria-invalid={Boolean(errors.slug)}
          />
        </div>
        <FieldError>{errors.slug}</FieldError>
      </Field>
      <Field>
        <FieldLabel id="page-body-label">Content</FieldLabel>
        <RichTextEditor
          id="page-body"
          value={body}
          onChange={setBody}
          labelledBy="page-body-label"
          placeholder="Write the page…"
        />
        <FieldError>{errors.bodyHtml}</FieldError>
      </Field>
      <div className="flex flex-wrap gap-6">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={published} onCheckedChange={setPublished} aria-label="Published" />
          Published
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={footer} onCheckedChange={setFooter} aria-label="Link in footer" />
          Link in the site footer
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          Save
        </Button>
        {page ? (
          <Button
            type="button"
            variant="ghost"
            className="ml-auto text-destructive"
            onClick={() => setDeleting(true)}
          >
            Delete page
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete this page?"
        description="It disappears from the site at once. The audit log keeps a copy."
        confirmLabel="Delete page"
        destructive
        loading={busy}
        onConfirm={() => void remove()}
      />
    </form>
  );
}
