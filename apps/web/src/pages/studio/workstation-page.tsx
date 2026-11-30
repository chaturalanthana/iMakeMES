import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import {
  factorySectionPath,
  getWorkstationFromBoard,
  looksLikeUuid,
  matchByIdOrCode,
  studioPath,
  upsertWorkstationOnBoard,
  workstationPath,
} from './design-board.js';
import {
  WorkstationWorkspace,
  WORKSTATION_SECTION_SLUG,
  formBuilderTabFromSlug,
  workstationSectionFromSlug,
  type FormBuilderTab,
  type WorkstationConfig,
} from './workstation-workspace.js';

type Factory = { id: string; code: string; name: string };
type ProductGroup = { id: string; code: string; name: string };

const crumbLinkClass =
  'truncate text-[var(--color-muted)] transition-colors hover:text-[var(--color-brand)]';

function CrumbSep() {
  return (
    <span className="text-[var(--color-line)]" aria-hidden>
      /
    </span>
  );
}

export function WorkstationPage() {
  const {
    factoryId: rawFactoryKey = '',
    groupId: rawGroupKey = '',
    code: rawCode = '',
    section: sectionSlug,
  } = useParams<{
    factoryId: string;
    groupId: string;
    code: string;
    section?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const factoryKey = decodeURIComponent(rawFactoryKey);
  const groupKey = decodeURIComponent(rawGroupKey);
  const code = decodeURIComponent(rawCode);
  const navigate = useNavigate();
  const section = workstationSectionFromSlug(sectionSlug);
  const formTab = formBuilderTabFromSlug(sectionSlug, searchParams.get('tab'));

  const factories = useQuery({
    queryKey: ['factories'],
    enabled: Boolean(factoryKey),
    queryFn: () => api<{ items: Factory[] }>('/v1/factories'),
  });
  const productGroups = useQuery({
    queryKey: ['product-groups'],
    enabled: Boolean(groupKey),
    queryFn: () => api<{ items: ProductGroup[] }>('/v1/product-groups'),
  });

  const factory = matchByIdOrCode(factories.data?.items, factoryKey);
  const productGroup = matchByIdOrCode(productGroups.data?.items, groupKey);
  const factoryCode = factory?.code ?? factoryKey;
  const groupCode = productGroup?.code ?? groupKey;
  const boardGroupId = productGroup?.id ?? null;
  const studio = studioPath(factoryCode, groupCode);

  const [workstation, setWorkstation] = useState<WorkstationConfig | null>(null);

  const resolved = useMemo(() => {
    if (!code || !boardGroupId) return null;
    if (workstation?.code === code) return workstation;
    return getWorkstationFromBoard(code, boardGroupId);
  }, [boardGroupId, code, workstation]);

  const loading = factories.isLoading || productGroups.isLoading;
  const missingRef =
    !loading && ((factoryKey && !factory) || (groupKey && !productGroup));

  if (!factoryKey || !groupKey) return <Navigate to="/masters" replace />;
  if (missingRef) return <Navigate to="/masters" replace />;

  if (
    factory &&
    productGroup &&
    (looksLikeUuid(factoryKey) || looksLikeUuid(groupKey)) &&
    (factoryKey !== factory.code || groupKey !== productGroup.code)
  ) {
    const target = sectionSlug
      ? workstationPath(factory.code, productGroup.code, code, sectionSlug)
      : workstationPath(factory.code, productGroup.code, code, 'details');
    const query = searchParams.toString();
    return <Navigate to={query ? `${target}?${query}` : target} replace />;
  }

  if (!code) return <Navigate to={studio} replace />;
  if (section === null) {
    return <Navigate to={workstationPath(factoryCode, groupCode, code, 'details')} replace />;
  }
  if (!sectionSlug) {
    return <Navigate to={workstationPath(factoryCode, groupCode, code, 'details')} replace />;
  }
  if (sectionSlug === 'in-form' || sectionSlug === 'out-form') {
    const tab: FormBuilderTab = sectionSlug === 'out-form' ? 'out' : 'in';
    return (
      <Navigate
        to={`${workstationPath(factoryCode, groupCode, code, WORKSTATION_SECTION_SLUG.forms)}?tab=${tab}`}
        replace
      />
    );
  }
  if (loading || !boardGroupId) {
    return (
      <div className="ibilz-page">
        <p className="text-sm text-[var(--color-muted)]">Loading workstation…</p>
      </div>
    );
  }
  if (!resolved) return <Navigate to={studio} replace />;

  const breadcrumb: ReactNode = (
    <nav
      aria-label="Breadcrumb"
      className="mb-2 flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold"
    >
      <button
        type="button"
        className={crumbLinkClass}
        onClick={() => navigate(factorySectionPath(factoryCode, 'product-groups'))}
      >
        {factory?.name || factoryCode}
      </button>
      <CrumbSep />
      <button type="button" className={crumbLinkClass} onClick={() => navigate(studio)}>
        {productGroup?.name || groupCode}
      </button>
      <CrumbSep />
      <span className="truncate text-[var(--color-ink)]">{resolved.name || resolved.code}</span>
    </nav>
  );

  return (
    <WorkstationWorkspace
      open
      workstation={resolved}
      productGroupId={boardGroupId}
      section={section}
      formTab={formTab}
      breadcrumb={breadcrumb}
      onSectionChange={(next) => {
        if (next === 'forms') {
          navigate(
            `${workstationPath(factoryCode, groupCode, code, WORKSTATION_SECTION_SLUG.forms)}?tab=${formTab}`,
          );
          return;
        }
        navigate(workstationPath(factoryCode, groupCode, code, WORKSTATION_SECTION_SLUG[next]));
      }}
      onFormTabChange={(tab) => {
        setSearchParams(tab === 'in' ? { tab: 'in' } : { tab: 'out' }, { replace: true });
      }}
      onClose={() => navigate(studio)}
      onSave={(next) => {
        upsertWorkstationOnBoard(next, boardGroupId);
        setWorkstation(next);
      }}
    />
  );
}
