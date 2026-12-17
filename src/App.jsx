import React, { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { useAuth } from './contexts/auth';
import { ProfileProvider } from './contexts/ProfileContext';
import ErrorBoundary from './components/ErrorBoundary';
import Layout from './layouts/Layout';
import Login from './pages/Login';
import './styles/global.css';

// Screens load on demand so the first page opens faster (the PDF library is only fetched when needed).
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Invoices = lazy(() => import('./pages/Invoices'));
const Quotes = lazy(() => import('./pages/Quotes'));
const InvoiceCreate = lazy(() => import('./pages/InvoiceCreate'));
const InvoiceEdit = lazy(() => import('./pages/InvoiceEdit'));
const QuoteCreate = lazy(() => import('./pages/QuoteCreate'));
const QuoteEdit = lazy(() => import('./pages/QuoteEdit'));
const DocumentView = lazy(() => import('./pages/DocumentView'));
const Clients = lazy(() => import('./pages/Clients'));
const Items = lazy(() => import('./pages/Items'));
const Reports = lazy(() => import('./pages/Reports'));
const Recurring = lazy(() => import('./pages/Recurring'));
const Settings = lazy(() => import('./pages/Settings'));

const Loading = () => <div className="centered-screen"><div className="spinner"></div></div>;

function ProtectedRoutes() {
  const { currentUser } = useAuth();
  const location = useLocation();
  if (!currentUser) return <Navigate to="/login" />;
  return (
    <ProfileProvider>
      <Layout>
        <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/invoices" element={<Invoices />} />
              <Route path="/invoices/new" element={<InvoiceCreate />} />
              <Route path="/invoices/:id" element={<DocumentView type="invoice" />} />
              <Route path="/invoices/:id/edit" element={<InvoiceEdit />} />
              <Route path="/quotes" element={<Quotes />} />
              <Route path="/quotes/new" element={<QuoteCreate />} />
              <Route path="/quotes/:id" element={<DocumentView type="quote" />} />
              <Route path="/quotes/:id/edit" element={<QuoteEdit />} />
              <Route path="/clients" element={<Clients />} />
              <Route path="/items" element={<Items />} />
              <Route path="/recurring" element={<Recurring />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/dashboard" />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </Layout>
    </ProfileProvider>
  );
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <div className="App">
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/*" element={<ProtectedRoutes />} />
          </Routes>
        </div>
      </Router>
    </AuthProvider>
  );
}

export default App;
