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
  type DesignBoardScope,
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
type ProductFamily = { id: string; code: string; name: string };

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
    familyId: rawFamilyKey = '',
    code: rawCode = '',
    section: sectionSlug,
  } = useParams<{
    factoryId: string;
    familyId: string;
    code: string;
    section?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const factoryKey = decodeURIComponent(rawFactoryKey);
  const familyKey = decodeURIComponent(rawFamilyKey);
  const code = decodeURIComponent(rawCode);
  const navigate = useNavigate();
  const section = workstationSectionFromSlug(sectionSlug);
  const formTab = formBuilderTabFromSlug(sectionSlug, searchParams.get('tab'));

  const factories = useQuery({
    queryKey: ['factories'],
    enabled: Boolean(factoryKey),
    queryFn: () => api<{ items: Factory[] }>('/v1/factories'),
  });
  const factory = matchByIdOrCode(factories.data?.items, factoryKey);
  const factoryId = factory?.id ?? '';
  const factoryCode = factory?.code ?? factoryKey;

  const assignedFamilies = useQuery({
    queryKey: ['factory-product-groups', factoryId],
    enabled: Boolean(factoryId),
    queryFn: () =>
      api<{ items: ProductFamily[] }>(`/v1/factories/${encodeURIComponent(factoryId)}/product-groups`),
  });

  const productFamily = matchByIdOrCode(assignedFamilies.data?.items, familyKey);
  const familyCode = productFamily?.code ?? familyKey;
  const boardScope: DesignBoardScope | null =
    factoryId && productFamily?.id
      ? { factoryId, productGroupId: productFamily.id }
      : null;
  const studio = studioPath(factoryCode, familyCode);

  const [workstation, setWorkstation] = useState<WorkstationConfig | null>(null);

  const resolved = useMemo(() => {
    if (!code || !boardScope) return null;
    if (workstation?.code === code) return workstation;
    return getWorkstationFromBoard(code, boardScope);
  }, [boardScope, code, workstation]);

  const loading = factories.isLoading || assignedFamilies.isLoading;
  const missingRef =
    !loading && ((factoryKey && !factory) || (factoryId && familyKey && !productFamily));

  if (!factoryKey || !familyKey) return <Navigate to="/masters" replace />;
  if (missingRef) return <Navigate to="/masters" replace />;

  if (
    factory &&
    productFamily &&
    (looksLikeUuid(factoryKey) || looksLikeUuid(familyKey)) &&
    (factoryKey !== factory.code || familyKey !== productFamily.code)
  ) {
    const target = sectionSlug
      ? workstationPath(factory.code, productFamily.code, code, sectionSlug)
      : workstationPath(factory.code, productFamily.code, code, 'details');
    const query = searchParams.toString();
    return <Navigate to={query ? `${target}?${query}` : target} replace />;
  }

  if (!code) return <Navigate to={studio} replace />;
  if (section === null) {
    return <Navigate to={workstationPath(factoryCode, familyCode, code, 'details')} replace />;
  }
  if (!sectionSlug) {
    return <Navigate to={workstationPath(factoryCode, familyCode, code, 'details')} replace />;
  }
  if (sectionSlug === 'in-form' || sectionSlug === 'out-form') {
    const tab: FormBuilderTab = sectionSlug === 'out-form' ? 'out' : 'in';
    return (
      <Navigate
        to={`${workstationPath(factoryCode, familyCode, code, WORKSTATION_SECTION_SLUG.forms)}?tab=${tab}`}
        replace
      />
    );
  }
  if (loading || !boardScope) {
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
        onClick={() => navigate(factorySectionPath(factoryCode, 'product-families'))}
      >
        {factory?.name || factoryCode}
      </button>
      <CrumbSep />
      <button type="button" className={crumbLinkClass} onClick={() => navigate(studio)}>
        {productFamily?.name || familyCode}
      </button>
      <CrumbSep />
      <span className="truncate text-[var(--color-ink)]">{resolved.name || resolved.code}</span>
    </nav>
  );

  return (
    <WorkstationWorkspace
      open
      workstation={resolved}
      boardScope={boardScope}
      section={section}
      formTab={formTab}
      breadcrumb={breadcrumb}
      onSectionChange={(next) => {
        if (next === 'forms') {
          navigate(
            `${workstationPath(factoryCode, familyCode, code, WORKSTATION_SECTION_SLUG.forms)}?tab=${formTab}`,
          );
          return;
        }
        navigate(workstationPath(factoryCode, familyCode, code, WORKSTATION_SECTION_SLUG[next]));
      }}
      onFormTabChange={(tab) => {
        setSearchParams(tab === 'in' ? { tab: 'in' } : { tab: 'out' }, { replace: true });
      }}
      onClose={() => navigate(studio)}
      onSave={(next) => {
        upsertWorkstationOnBoard(next, boardScope);
        setWorkstation(next);
      }}
    />
  );
}
