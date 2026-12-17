import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/auth';
import { useProfile } from '../contexts/profile';

export default function Layout({ children }) {
  const { currentUser, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { generated, generationError, dismissGenerated } = useProfile();
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/login');
    } catch (error) {
      console.error('Failed to log out:', error);
    }
  };

  const navigation = [
    { name: 'Dashboard', href: '/dashboard', icon: 'dashboard' },
    { name: 'Invoices', href: '/invoices', icon: 'invoices' },
    { name: 'Quotes', href: '/quotes', icon: 'invoices' },
    { name: 'Clients', href: '/clients', icon: 'clients' },
    { name: 'Items', href: '/items', icon: 'invoices' },
    { name: 'Recurring', href: '/recurring', icon: 'recurring' },
    { name: 'Reports', href: '/reports', icon: 'reports' },
    { name: 'Settings', href: '/settings', icon: 'settings' },
  ];

  const isActivePath = (path) => {
    return location.pathname === path || location.pathname.startsWith(path + '/');
  };

  const getIcon = (iconName) => {
    const icons = {
      dashboard: (
        <svg className="nav-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2H5a2 2 0 00-2-2z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 5a2 2 0 012-2h4a2 2 0 012 2v6a2 2 0 01-2 2H10a2 2 0 01-2-2V5z" />
        </svg>
      ),
      invoices: (
        <svg className="nav-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
      clients: (
        <svg className="nav-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
      ),
      recurring: (
        <svg className="nav-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
        </svg>
      ),
      reports: (
        <svg className="nav-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
      settings: (
        <svg className="nav-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      )
    };
    return icons[iconName] || icons.dashboard;
  };
  return (
    <div className="dashboard-container">
      {/* Header */}
      <header className="app-header">
        <div className="header-inner">
          <div className="header-row">
            <div className="header-left">
              <Link to="/dashboard" className="flex items-center">
                <h1 className="page-title">Invoice App</h1>
              </Link>
              {/* Navigation */}
              <nav className="nav-desktop">
                {navigation.map((item) => (
                  <Link
                    key={item.name}
                    to={item.href}
                    className={`nav-link${isActivePath(item.href) ? ' active' : ''}`}
                  >
                    {getIcon(item.icon)}
                    <span>{item.name}</span>
                  </Link>
                ))}
              </nav>
            </div>
            <div className="header-right">
              <div className="user-info">
                {currentUser?.photoURL && (
                  <img 
                    src={currentUser.photoURL} 
                    alt="Profile" 
                    className="user-avatar"
                  />
                )}
                <div className="user-welcome">
                  Welcome, <span className="user-name">
                    {currentUser?.displayName || currentUser?.email}
                  </span>
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="logout-btn"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
        {/* Mobile Navigation */}
        <div className="nav-mobile">
          <nav className="nav-mobile-inner">
            {navigation.map((item) => (
              <Link
                key={item.name}
                to={item.href}
                className={`nav-link${isActivePath(item.href) ? ' active' : ''}`}
              >
                {getIcon(item.icon)}
                <span>{item.name}</span>
              </Link>
            ))}
          </nav>
        </div>
      </header>
      {/* Main Content */}
      <main className="app-main">
        {!online && <div className="banner warning" role="status">
          You're offline. You can keep working; changes are saved on this device and sync when you're back online.
        </div>}
        {generated.length > 0 && <div className="banner success" role="status">
          <span>Created {generated.length} repeating invoice{generated.length === 1 ? '' : 's'}:{' '}
            {generated.map((item, index) => <React.Fragment key={item.id}>{index > 0 && ', '}<Link to={`/invoices/${item.id}`}>#{item.invoiceNumber}</Link></React.Fragment>)}
          </span>
          <button type="button" className="banner-close" aria-label="Dismiss" onClick={dismissGenerated}>×</button>
        </div>}
        {generationError && <div className="banner warning" role="alert">
          <span>Repeating invoices couldn't be created: {generationError}</span>
          <button type="button" className="banner-close" aria-label="Dismiss" onClick={dismissGenerated}>×</button>
        </div>}
        {children}
      </main>
    </div>
  );
}
