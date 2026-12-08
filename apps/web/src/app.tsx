import { useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AppShell, type NavModule } from '@imake/ui';
import { loadSession, saveSession, type Session } from './api.js';
import { BoardPage } from './pages/board.js';
import { ImportsPage } from './pages/imports.js';
import { LedgerPage } from './pages/ledger.js';
import { LoginPage } from './pages/login.js';
import { FactoryPage } from './pages/factory-page.js';
import { ProductFamiliesPage } from './pages/product-families.js';
import { ProductFamilyPage } from './pages/product-family-page.js';
import { ProductsPage } from './pages/products.js';
import { DatasetDetailPage, DatasetsPage } from './pages/datasets.js';
import { RegistryPage } from './pages/registry.js';
import { StudioPage } from './pages/studio.js';
import { WorkstationPage } from './pages/studio/workstation-page.js';
import { WorkOrdersPage } from './pages/work-orders.js';

const floorIcon = (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <rect x="14" y="14" width="7" height="7" rx="1" />
  </svg>
);

const planIcon = (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
    <rect x="9" y="3" width="6" height="4" rx="1" />
    <path d="M9 12h6M9 16h4" />
  </svg>
);

const configurationIcon = (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" />
    <path d="M1 14h6M9 8h6M17 16h6" />
  </svg>
);

const modules: NavModule[] = [
  {
    id: 'floor',
    label: 'Floor',
    icon: floorIcon,
    groups: [{ label: 'Floor', items: [
      { to: '/', label: 'Machine board', permission: 'factories.view' },
      { to: '/ledger', label: 'Ledger', permission: 'ledger.view' },
    ] }],
  },
  {
    id: 'plan',
    label: 'Plan',
    icon: planIcon,
    groups: [{ label: 'Plan', items: [
      { to: '/work-orders', label: 'Work orders', permission: 'work_orders.view' },
      { to: '/imports', label: 'CSV imports', permission: 'work_orders.create' },
    ] }],
  },
  {
    id: 'design',
    label: 'Configuration',
    icon: configurationIcon,
    groups: [{ label: 'Configuration', items: [
      { to: '/masters', label: 'Factories', permission: 'factories.manage' },
      { to: '/masters/products', label: 'Products', permission: 'products.manage' },
      { to: '/masters/product-families', label: 'Product families', permission: 'factories.manage' },
      { to: '/masters/datasets', label: 'Datasets', permission: 'factories.manage' },
    ] }],
  },
];

function LegacyFamilyStudioRedirect({ rest }: { rest?: boolean }) {
  const { factoryId = '', groupId = '', familyId = '', code = '', section = '' } = useParams<{
    factoryId: string;
    groupId?: string;
    familyId?: string;
    code?: string;
    section?: string;
  }>();
  const factory = encodeURIComponent(decodeURIComponent(factoryId));
  const family = encodeURIComponent(decodeURIComponent(familyId || groupId || ''));
  if (!rest) {
    return <Navigate to={`/masters/factories/${factory}/product-families/${family}/studio`} replace />;
  }
  const ws = encodeURIComponent(decodeURIComponent(code));
  if (section) {
    return (
      <Navigate
        to={`/masters/factories/${factory}/product-families/${family}/studio/workstations/${ws}/${encodeURIComponent(decodeURIComponent(section))}`}
        replace
      />
    );
  }
  return (
    <Navigate
      to={`/masters/factories/${factory}/product-families/${family}/studio/workstations/${ws}`}
      replace
    />
  );
}

function LegacyGlobalFamilyStudioRedirect() {
  const { familyId = '' } = useParams<{ familyId: string }>();
  return <Navigate to="/masters/product-families" replace state={{ fromStudio: familyId }} />;
}

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const navigate = useNavigate();
  const location = useLocation();
  if (!session) return <LoginPage onLogin={(next) => { saveSession(next); setSession(next); }} />;
  return (
    <AppShell
      title="iMake"
      tenantName="Manufacturing"
      userName={session.user.name}
      userEmail={session.user.email}
      userRole="Signed in"
      modules={modules}
      can={() => true}
      currentPath={location.pathname}
      onNavigate={navigate}
      onLogout={() => { saveSession(null); setSession(null); }}
    >
      <Routes>
        <Route path="/" element={<BoardPage />} />
        <Route path="/work-orders" element={<WorkOrdersPage />} />
        <Route path="/imports" element={<ImportsPage />} />
        <Route path="/studio" element={<Navigate to="/masters" replace />} />
        <Route path="/warehouses" element={<Navigate to="/masters" replace />} />
        <Route path="/masters" element={<RegistryPage />} />
        <Route path="/masters/products" element={<ProductsPage />} />
        <Route path="/masters/product-families" element={<ProductFamiliesPage />} />
        <Route path="/masters/datasets" element={<DatasetsPage />} />
        <Route path="/masters/datasets/:code" element={<DatasetDetailPage />} />
        <Route
          path="/masters/product-families/:familyId/studio"
          element={<LegacyGlobalFamilyStudioRedirect />}
        />
        <Route
          path="/masters/product-families/:familyId/studio/workstations/:code"
          element={<LegacyGlobalFamilyStudioRedirect />}
        />
        <Route
          path="/masters/product-families/:familyId/studio/workstations/:code/:section"
          element={<LegacyGlobalFamilyStudioRedirect />}
        />
        <Route path="/masters/product-families/:familyId" element={<ProductFamilyPage />} />
        <Route path="/masters/product-families/:familyId/:section" element={<ProductFamilyPage />} />
        <Route path="/masters/factories/:factoryId" element={<FactoryPage />} />
        <Route path="/masters/factories/:factoryId/:section" element={<FactoryPage />} />
        <Route
          path="/masters/factories/:factoryId/product-families/:familyId/studio"
          element={<StudioPage />}
        />
        <Route
          path="/masters/factories/:factoryId/product-families/:familyId/studio/workstations/:code"
          element={<WorkstationPage />}
        />
        <Route
          path="/masters/factories/:factoryId/product-families/:familyId/studio/workstations/:code/:section"
          element={<WorkstationPage />}
        />
        <Route
          path="/masters/factories/:factoryId/product-groups/:groupId/studio"
          element={<LegacyFamilyStudioRedirect />}
        />
        <Route
          path="/masters/factories/:factoryId/product-groups/:groupId/studio/workstations/:code"
          element={<LegacyFamilyStudioRedirect rest />}
        />
        <Route
          path="/masters/factories/:factoryId/product-groups/:groupId/studio/workstations/:code/:section"
          element={<LegacyFamilyStudioRedirect rest />}
        />
        <Route path="/ledger" element={<LedgerPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}
