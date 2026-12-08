import { useMemo, useRef, useState, type DragEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  ChoiceSelect,
  DataTable,
  DocumentEditorLayout,
  FormField,
  Modal,
  TextInput,
  type Column,
} from '@imake/ui';
import { api } from '../api.js';
import { CancelIcon, PlusIcon, SaveIcon, TrashIcon, UploadIcon } from '../ui-icons.js';
import { ListPageHero } from './list-page-hero.js';
import { looksLikeUuid, matchByIdOrCode, productFamiliesPath } from './studio/design-board.js';

type List<T> = {
  items: T[];
  page?: { limit: number; offset: number; total?: number; hasMore: boolean; nextCursor: null };
};

type FamilyProduct = {
  id: string;
  code: string;
  name: string;
  description?: string;
  kind: string;
  uom: string;
  trackingMode: string;
};

type NewProductForm = {
  code: string;
  name: string;
  description: string;
  kind: 'FG' | 'SFG';
  uom: string;
  trackingMode: 'batch' | 'serialized' | 'mixed';
};

const emptyProductForm = (): NewProductForm => ({
  code: '',
  name: '',
  description: '',
  kind: 'FG',
  uom: 'KG',
  trackingMode: 'batch',
});

type ProductFamily = {
  id: string;
  code: string;
  name: string;
  products: FamilyProduct[];
  productCount: number;
  status: string;
};

type ImportPreview = {
  id: string;
  summary: { rows: number; ok: number; failed: number };
  rows: Array<{
    row: number;
    raw: Record<string, string>;
    errors: string[];
    action?: string;
  }>;
};

type Section = 'products' | 'import';

const NAV: { id: Section; label: string }[] = [
  { id: 'products', label: 'Products' },
  { id: 'import', label: 'File import' },
];

function sectionFromSlug(slug: string | undefined): Section | null {
  if (!slug) return 'products';
  if (slug === 'products' || slug === 'import') return slug;
  return null;
}

function familyPath(code: string, section: Section = 'products') {
  return `/masters/product-families/${encodeURIComponent(code)}/${section}`;
}

function UploadGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M12 16V5M8 8.5 12 4.5 16 8.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 19h14" strokeLinecap="round" />
    </svg>
  );
}

function FileGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M7 3.5h7l4 4V20.5H7V3.5Z" strokeLinejoin="round" />
      <path d="M14 3.5v4h4" strokeLinejoin="round" />
    </svg>
  );
}

export function ProductFamilyPage() {
  const { familyId: rawKey = '', section: sectionSlug } = useParams<{
    familyId: string;
    section?: string;
  }>();
  const familyKey = decodeURIComponent(rawKey);
  const section = sectionFromSlug(sectionSlug);
  const navigate = useNavigate();
  const client = useQueryClient();

  const families = useQuery({
    queryKey: ['product-groups'],
    queryFn: () => api<List<ProductFamily>>('/v1/product-groups'),
  });
  const family = matchByIdOrCode(families.data?.items, familyKey);
  const familyId = family?.id ?? '';
  const familyCode = family?.code ?? familyKey;

  const [productSearch, setProductSearch] = useState('');
  const [productAppliedSearch, setProductAppliedSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [productForm, setProductForm] = useState<NewProductForm>(emptyProductForm);
  const [addError, setAddError] = useState('');
  const [addBusy, setAddBusy] = useState(false);

  const [importStep, setImportStep] = useState<1 | 2 | 3>(1);
  const [dragActive, setDragActive] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileMeta, setFileMeta] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [commitResult, setCommitResult] = useState<{ linked: number; created: number } | null>(null);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'ok' | 'failed'>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const linkedProducts = useMemo(() => {
    const items = family?.products ?? [];
    const needle = productAppliedSearch.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((row) =>
      `${row.code} ${row.name} ${row.kind} ${row.uom}`.toLowerCase().includes(needle),
    );
  }, [family?.products, productAppliedSearch]);

  const productTableData = useMemo(
    () => ({
      items: linkedProducts,
      page: {
        limit: linkedProducts.length || 1,
        offset: 0,
        total: linkedProducts.length,
        hasMore: false,
        nextCursor: null as null,
      },
      sort: 'code.asc',
      filters: {} as Record<string, string>,
    }),
    [linkedProducts],
  );

  async function removeProduct(row: FamilyProduct) {
    if (!window.confirm(`Remove ${row.code} from this family?`)) return;
    try {
      await api(
        `/v1/product-groups/${encodeURIComponent(familyId)}/products/${encodeURIComponent(row.id)}`,
        { method: 'DELETE' },
      );
      await client.invalidateQueries({ queryKey: ['product-groups'] });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Remove failed');
    }
  }

  const productColumns: Column<FamilyProduct>[] = useMemo(
    () => [
      {
        id: 'code',
        header: 'Code',
        pickerLocked: true,
        cell: (row) => <span className="font-semibold text-[var(--color-ink)]">{row.code}</span>,
      },
      {
        id: 'name',
        header: 'Name',
        pickerLocked: true,
        cell: (row) => row.name,
      },
      {
        id: 'description',
        header: 'Description',
        className: 'max-w-[16rem] truncate',
        cell: (row) => row.description?.trim() || '—',
      },
      {
        id: 'kind',
        header: 'Kind',
        cell: (row) => row.kind || '—',
      },
      {
        id: 'uom',
        header: 'UOM',
        cell: (row) => row.uom || '—',
      },
      {
        id: 'tracking',
        header: 'Tracking',
        defaultHidden: true,
        cell: (row) => row.trackingMode || '—',
      },
      {
        id: 'actions',
        header: '',
        sticky: 'right',
        pickerLocked: true,
        cell: (row) => (
          <button
            type="button"
            data-row-action
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-muted)] transition-colors hover:bg-[rgb(220_38_38_/_0.1)] hover:text-[var(--color-danger)]"
            aria-label={`Remove ${row.code}`}
            title="Remove"
            onClick={() => void removeProduct(row)}
          >
            <TrashIcon />
          </button>
        ),
      },
    ],
    [familyId],
  );

  const reviewRows = useMemo(() => {
    const items = preview?.rows ?? [];
    if (reviewFilter === 'ok') return items.filter((row) => row.errors.length === 0);
    if (reviewFilter === 'failed') return items.filter((row) => row.errors.length > 0);
    return items;
  }, [preview?.rows, reviewFilter]);

  if (!familyKey) return <Navigate to={productFamiliesPath()} replace />;
  if (families.isLoading) {
    return (
      <div className="ibilz-page">
        <p className="text-sm text-[var(--color-muted)]">Loading product family…</p>
      </div>
    );
  }
  if (!family) return <Navigate to={productFamiliesPath()} replace />;
  if (looksLikeUuid(familyKey) && familyKey !== family.code) {
    return <Navigate to={familyPath(family.code, section ?? 'products')} replace />;
  }
  if (section === null) return <Navigate to={familyPath(familyCode)} replace />;
  if (!sectionSlug) return <Navigate to={familyPath(familyCode)} replace />;

  function openCreateProduct() {
    setProductForm(emptyProductForm());
    setAddError('');
    setAddOpen(true);
  }

  async function saveNewProduct() {
    const code = productForm.code.trim().toUpperCase();
    const name = productForm.name.trim();
    const description = productForm.description.trim();
    const uom = productForm.uom.trim().toUpperCase() || 'KG';
    if (!code || !name) {
      setAddError('Product code and name are required.');
      return;
    }
    setAddBusy(true);
    setAddError('');
    try {
      await api('/v1/products', {
        method: 'POST',
        body: JSON.stringify({
          code,
          name,
          description,
          kind: productForm.kind,
          uom,
          trackingMode: productForm.trackingMode,
          productGroupId: familyId,
        }),
      });
      setAddOpen(false);
      setProductForm(emptyProductForm());
      await client.invalidateQueries({ queryKey: ['product-groups'] });
      await client.invalidateQueries({ queryKey: ['products'] });
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setAddBusy(false);
    }
  }

  function resetImport() {
    setImportStep(1);
    setDragActive(false);
    setImportBusy(false);
    setImportError('');
    setFileName('');
    setFileMeta('');
    setPreview(null);
    setCommitResult(null);
    setReviewFilter('all');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleFile(file: File | null | undefined) {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.txt')) {
      setImportError('Upload a CSV file (.csv).');
      return;
    }
    setImportBusy(true);
    setImportError('');
    setCommitResult(null);
    try {
      const csv = await file.text();
      const result = await api<ImportPreview>(
        `/v1/product-groups/${encodeURIComponent(familyId)}/products/import`,
        {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, csv }),
        },
      );
      setFileName(file.name);
      setFileMeta(`${Math.max(1, Math.round(file.size / 1024))} KB · ${result.summary.rows} rows`);
      setPreview(result);
      setImportStep(2);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setImportBusy(false);
    }
  }

  async function commitImport() {
    if (!preview) return;
    setImportBusy(true);
    setImportError('');
    try {
      const result = await api<{ linked: Array<{ created: boolean }> }>(
        `/v1/product-groups/${encodeURIComponent(familyId)}/products/import/${encodeURIComponent(preview.id)}/commit`,
        { method: 'POST' },
      );
      setCommitResult({
        linked: result.linked.length,
        created: result.linked.filter((row) => row.created).length,
      });
      setImportStep(3);
      await client.invalidateQueries({ queryKey: ['product-groups'] });
      await client.invalidateQueries({ queryKey: ['products'] });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImportBusy(false);
    }
  }

  function onDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setDragActive(false);
    void handleFile(event.dataTransfer.files?.[0]);
  }

  return (
    <>
      <DocumentEditorLayout
        open
        title={family.name}
        onClose={() => navigate(productFamiliesPath())}
      >
        <div className="ibilz-master-workspace">
          <nav className="ibilz-master-workspace__nav" aria-label="Product family">
            <p className="ibilz-master-workspace__nav-label">Family</p>
            <div className="ibilz-master-workspace__nav-list">
              {NAV.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ibilz-master-workspace__nav-item${section === item.id ? ' is-active' : ''}`}
                  onClick={() => {
                    if (item.id === 'import') resetImport();
                    navigate(familyPath(familyCode, item.id));
                  }}
                >
                  <span className="ibilz-master-workspace__nav-title">{item.label}</span>
                </button>
              ))}
            </div>
          </nav>

          <div className="ibilz-master-workspace__main">
            {section === 'products' ? (
              <div className="min-w-0">
                <ListPageHero
                  title="Products"
                  search={productSearch}
                  onSearchChange={setProductSearch}
                  onSubmit={() => setProductAppliedSearch(productSearch)}
                  onReset={() => {
                    setProductSearch('');
                    setProductAppliedSearch('');
                  }}
                  actions={
                    <>
                      <Button
                        variant="secondary"
                        onClick={() => {
                          resetImport();
                          navigate(familyPath(familyCode, 'import'));
                        }}
                      >
                        <UploadIcon />
                        Import
                      </Button>
                      <Button onClick={openCreateProduct}>
                        <PlusIcon />
                        Add product
                      </Button>
                    </>
                  }
                >
                  <DataTable
                    tableId="family.products"
                    columns={productColumns}
                    data={productTableData}
                    emptyTitle="No products in this family"
                    emptyDetail="Create FG or SFG products for this family, or import them from a CSV file."
                    getRowKey={(row) => row.id}
                  />
                </ListPageHero>
              </div>
            ) : (
              <div className="ibilz-import min-h-0">
                <ol className="ibilz-import__steps">
                  {[
                    { step: 1 as const, label: 'Upload file' },
                    { step: 2 as const, label: 'Review rows' },
                    { step: 3 as const, label: 'Imported' },
                  ].map((item) => (
                    <li
                      key={item.step}
                      className={`ibilz-import__step${
                        importStep === item.step ? ' is-active' : importStep > item.step ? ' is-done' : ''
                      }`}
                    >
                      <span className="ibilz-import__step-badge">{item.step}</span>
                      <span className="ibilz-import__step-label">{item.label}</span>
                    </li>
                  ))}
                </ol>

                <div className="ibilz-import__panel">
                  {importStep === 1 ? (
                    <>
                      <div className="ibilz-import__panel-head">
                        <h2 className="ibilz-import__panel-title">Upload products CSV</h2>
                        <p className="ibilz-import__panel-desc">
                          Columns: <code>code</code>, <code>name</code>, <code>kind</code> (FG or SFG),{' '}
                          <code>uom</code>, optional <code>trackingMode</code>. Existing products are linked;
                          new codes are created in the registry and added to this family.
                        </p>
                      </div>
                      <div className="ibilz-import__body">
                        <button
                          type="button"
                          className={`ibilz-import__drop${dragActive ? ' is-active' : ''}${importBusy ? ' is-busy' : ''}`}
                          onClick={() => fileInputRef.current?.click()}
                          onDragEnter={(event) => {
                            event.preventDefault();
                            setDragActive(true);
                          }}
                          onDragOver={(event) => event.preventDefault()}
                          onDragLeave={(event) => {
                            event.preventDefault();
                            setDragActive(false);
                          }}
                          onDrop={onDrop}
                          disabled={importBusy}
                        >
                          <span className="ibilz-import__drop-icon">
                            <UploadGlyph />
                          </span>
                          <div className="ibilz-import__drop-copy">
                            <p className="ibilz-import__drop-title">
                              {importBusy ? 'Reading file…' : 'Drop CSV here or click to browse'}
                            </p>
                            <p className="ibilz-import__drop-hint">
                              Example: PANEL-01,Door panel,FG,KG,batch
                            </p>
                          </div>
                        </button>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".csv,text/csv"
                          className="hidden"
                          onChange={(event) => void handleFile(event.target.files?.[0])}
                        />
                        {importError ? (
                          <div className="ibilz-import__banner is-danger">
                            <div>
                              <p className="ibilz-import__banner-title">Upload failed</p>
                              <p className="ibilz-import__banner-text">{importError}</p>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </>
                  ) : null}

                  {importStep === 2 && preview ? (
                    <>
                      <div className="ibilz-import__panel-head is-compact">
                        <h2 className="ibilz-import__panel-title">Review import</h2>
                      </div>
                      <div className="ibilz-import__body is-flush">
                        <div className="ibilz-import__review">
                          <div className="flex flex-wrap items-center gap-3 px-6 pt-4">
                            <div className="ibilz-import__file">
                              <span className="ibilz-import__file-icon">
                                <FileGlyph />
                              </span>
                              <div className="ibilz-import__file-details">
                                <span className="ibilz-import__file-name">{fileName}</span>
                                <span className="ibilz-import__file-meta">{fileMeta}</span>
                              </div>
                            </div>
                          </div>

                          <div className="ibilz-import__review-banners">
                            <div
                              className={`ibilz-import__banner ${
                                preview.summary.failed ? 'is-warn' : 'is-ok'
                              }`}
                            >
                              <div>
                                <p className="ibilz-import__banner-title">
                                  {preview.summary.ok} ready · {preview.summary.failed} with errors
                                </p>
                                <p className="ibilz-import__banner-text">
                                  Only valid rows will be imported into {family.code}.
                                </p>
                              </div>
                            </div>
                            {importError ? (
                              <div className="ibilz-import__banner is-danger">
                                <div>
                                  <p className="ibilz-import__banner-title">Import failed</p>
                                  <p className="ibilz-import__banner-text">{importError}</p>
                                </div>
                              </div>
                            ) : null}
                          </div>

                          <div className="ibilz-import__chips px-6 py-3">
                            {(
                              [
                                { id: 'all' as const, label: 'All', count: preview.summary.rows },
                                { id: 'ok' as const, label: 'Ready', count: preview.summary.ok },
                                {
                                  id: 'failed' as const,
                                  label: 'Errors',
                                  count: preview.summary.failed,
                                },
                              ] as const
                            ).map((chip) => (
                              <button
                                key={chip.id}
                                type="button"
                                className={`ibilz-import__chip${reviewFilter === chip.id ? ' is-active' : ''}`}
                                onClick={() => setReviewFilter(chip.id)}
                              >
                                {chip.label}
                                <span className="ibilz-import__chip-count">{chip.count}</span>
                              </button>
                            ))}
                          </div>

                          <div className="ibilz-import__table-wrap ibilz-import__table-wrap--data">
                            <table className="ibilz-import__table ibilz-import__grid">
                              <thead>
                                <tr>
                                  <th className="ibilz-import__row-head">#</th>
                                  <th>Code</th>
                                  <th>Name</th>
                                  <th>Kind</th>
                                  <th>UOM</th>
                                  <th>Action</th>
                                  <th>Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {reviewRows.map((row) => (
                                  <tr key={row.row}>
                                    <td className="ibilz-import__row-number">{row.row}</td>
                                    <td>
                                      <span className="ibilz-import__grid-cell">{row.raw.code || '—'}</span>
                                    </td>
                                    <td>
                                      <span className="ibilz-import__grid-cell">{row.raw.name || '—'}</span>
                                    </td>
                                    <td>
                                      <span className="ibilz-import__grid-cell">{row.raw.kind || '—'}</span>
                                    </td>
                                    <td>
                                      <span className="ibilz-import__grid-cell">{row.raw.uom || '—'}</span>
                                    </td>
                                    <td>
                                      <span className="ibilz-import__grid-cell">
                                        {row.action === 'create_and_link'
                                          ? 'Create + link'
                                          : row.action === 'link'
                                            ? 'Link'
                                            : '—'}
                                      </span>
                                    </td>
                                    <td>
                                      {row.errors.length === 0 ? (
                                        <span className="ibilz-import__badge is-ok">Ready</span>
                                      ) : (
                                        <span className="ibilz-import__badge is-danger" title={row.errors.join('; ')}>
                                          {row.errors[0]}
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                      <div className="ibilz-import__footer">
                        <p className="ibilz-import__footer-note">
                          {preview.summary.ok} of {preview.summary.rows} rows will import
                        </p>
                        <Button type="button" variant="secondary" onClick={resetImport}>
                          <CancelIcon />
                          Start over
                        </Button>
                        <Button
                          type="button"
                          loading={importBusy}
                          disabled={preview.summary.ok === 0}
                          onClick={() => void commitImport()}
                        >
                          <SaveIcon />
                          Import valid rows
                        </Button>
                      </div>
                    </>
                  ) : null}

                  {importStep === 3 && commitResult ? (
                    <>
                      <div className="ibilz-import__panel-head">
                        <h2 className="ibilz-import__panel-title">Import complete</h2>
                        <p className="ibilz-import__panel-desc">
                          Products are now available in this family and in the products registry.
                        </p>
                      </div>
                      <div className="ibilz-import__body">
                        <div className="ibilz-import__banner is-ok">
                          <div>
                            <p className="ibilz-import__banner-title">
                              Linked {commitResult.linked} product
                              {commitResult.linked === 1 ? '' : 's'}
                            </p>
                            <p className="ibilz-import__banner-text">
                              {commitResult.created} created as new registry{' '}
                              {commitResult.created === 1 ? 'item' : 'items'}.
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="ibilz-import__footer">
                        <Button type="button" variant="secondary" onClick={resetImport}>
                          <UploadIcon />
                          Import another file
                        </Button>
                        <Button
                          type="button"
                          onClick={() => navigate(familyPath(familyCode, 'products'))}
                        >
                          <SaveIcon />
                          Back to products
                        </Button>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
      </DocumentEditorLayout>

      <Modal
        open={addOpen}
        title="New product"
        scrollForm
        onOpenChange={(next) => {
          setAddOpen(next);
          if (!next) {
            setProductForm(emptyProductForm());
            setAddError('');
          }
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveNewProduct();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <input type="hidden" name="productGroupId" value={familyId} readOnly />
              <FormField label="Product code" htmlFor="family-product-code" required>
                <TextInput
                  id="family-product-code"
                  value={productForm.code}
                  onChange={(event) =>
                    setProductForm((current) => ({
                      ...current,
                      code: event.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="PANEL-01"
                  autoFocus
                />
              </FormField>
              <FormField label="Product name" htmlFor="family-product-name" required>
                <TextInput
                  id="family-product-name"
                  value={productForm.name}
                  onChange={(event) =>
                    setProductForm((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="Door panel"
                />
              </FormField>
              <FormField label="Description" htmlFor="family-product-description">
                <textarea
                  id="family-product-description"
                  className="min-h-[88px] w-full resize-y rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] outline-none transition-shadow focus:border-[var(--color-brand)] focus:shadow-[0_0_0_3px_rgb(118_184_82_/_0.2)]"
                  value={productForm.description}
                  onChange={(event) =>
                    setProductForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  placeholder="Optional product notes"
                />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Kind" htmlFor="family-product-kind" required>
                  <ChoiceSelect
                    id="family-product-kind"
                    value={productForm.kind}
                    options={[
                      { value: 'FG', label: 'FG — Finished goods' },
                      { value: 'SFG', label: 'SFG — Semi-finished' },
                    ]}
                    onChange={(value) =>
                      setProductForm((current) => ({
                        ...current,
                        kind: value === 'SFG' ? 'SFG' : 'FG',
                      }))
                    }
                  />
                </FormField>
                <FormField label="UOM" htmlFor="family-product-uom" required>
                  <TextInput
                    id="family-product-uom"
                    value={productForm.uom}
                    onChange={(event) =>
                      setProductForm((current) => ({
                        ...current,
                        uom: event.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="KG"
                  />
                </FormField>
              </div>
              <FormField label="Tracking" htmlFor="family-product-tracking">
                <ChoiceSelect
                  id="family-product-tracking"
                  value={productForm.trackingMode}
                  options={[
                    { value: 'batch', label: 'Batch' },
                    { value: 'serialized', label: 'Serialized' },
                    { value: 'mixed', label: 'Mixed' },
                  ]}
                  onChange={(value) =>
                    setProductForm((current) => ({
                      ...current,
                      trackingMode:
                        value === 'serialized' || value === 'mixed' ? value : 'batch',
                    }))
                  }
                />
              </FormField>
              {addError ? <p className="text-sm text-[var(--color-danger)]">{addError}</p> : null}
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAddOpen(false)}>
              <CancelIcon />
              Cancel
            </Button>
            <Button type="submit" loading={addBusy}>
              <SaveIcon />
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
