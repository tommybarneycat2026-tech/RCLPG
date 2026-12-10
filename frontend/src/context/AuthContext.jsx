import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearSession, getStoredAdmin, getToken, getExpiry, isSessionExpired, saveSession } from '../api/client';
import { connectRealtime, disconnectRealtime, subscribeRealtime } from '../utils/realtime';
import { isAdministratorRole } from '../utils/roles';
import { millisecondsUntilManilaMidnight } from '../utils/dates';

const AuthContext = createContext(null);

function scheduleMidnightLogout(onExpire) {
  const ms = millisecondsUntilManilaMidnight();
  return window.setTimeout(onExpire, ms);
}

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(getStoredAdmin());
  const [loading, setLoading] = useState(true);
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState(() => localStorage.getItem('rclpg_selected_branch_id') || '');

  const logout = () => {
    clearSession();
    disconnectRealtime();
    setAdmin(null);
  };

  const refreshAdmin = async () => {
    const result = await api.me();
    if (result.admin) {
      saveSession({
        token: getToken(),
        expiresAt: getExpiry(),
        admin: result.admin,
      });
      setAdmin(result.admin);
    }
    return result.admin;
  };

  useEffect(() => {
    if (isSessionExpired()) {
      logout();
      setLoading(false);
      return;
    }

    if (getStoredAdmin()) {
      api.me()
        .then((result) => {
          if (result.admin) {
            saveSession({
              token: getToken(),
              expiresAt: getExpiry(),
              admin: result.admin,
            });
            setAdmin(result.admin);
          }
        })
        .catch(() => logout())
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }

    const timer = scheduleMidnightLogout(() => {
      logout();
      window.location.href = '/login?expired=1';
    });

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token || isSessionExpired() || !admin?.adminId) {
      disconnectRealtime();
      return undefined;
    }

    connectRealtime(token);

    const unsubscribeAuth = subscribeRealtime('auth:updated', async (payload) => {
      if (payload?.adminId && payload.adminId === admin.adminId) {
        await refreshAdmin();
      }
    });

    const unsubscribeSession = subscribeRealtime('auth:session-ended', (payload) => {
      if (!payload?.adminId || payload.adminId === admin.adminId) {
        logout();
        window.location.href = '/login?session-ended=1';
      }
    });

    return () => {
      unsubscribeAuth();
      unsubscribeSession();
    };
  }, [admin?.adminId]);

  // Re-reads the branch list from the database so every branch card (and the
  // branch switcher folder) matches the current number of branches.
  const isAdministrator = isAdministratorRole(admin?.role);
  // Staff with no assigned branch are "All Branches" staff: like administrators,
  // they pick their working branch with the branch switcher.
  const hasAllBranchAccess = Boolean(admin) && !isAdministrator && !admin?.branchId;
  const canSwitchBranch = isAdministrator || hasAllBranchAccess;

  const refreshBranches = useCallback(async () => {
    if (!canSwitchBranch || !getToken()) return [];
    try {
      const r = await api.getBranches();
      const next = r.data || [];
      setBranches(next);
      return next;
    } catch {
      return null;
    }
  }, [canSwitchBranch]);

  useEffect(() => {
    if (canSwitchBranch && getToken()) {
      api.getBranches().then((r) => setBranches(r.data || [])).catch(() => setBranches([]));
    }
  }, [canSwitchBranch]);

  const switchBranch = (branchId) => {
    const next = branchId || '';
    setSelectedBranchId(next);
    if (next) localStorage.setItem('rclpg_selected_branch_id', next);
    else localStorage.removeItem('rclpg_selected_branch_id');
  };

  const value = useMemo(
    () => ({
      admin,
      loading,
      isAuthenticated: Boolean(admin) && !isSessionExpired(),
      isAdministrator,
      hasAllBranchAccess,
      canSwitchBranch,
      // Branch a staff member is working in: their assigned branch, or the
      // branch selected in the switcher for "All Branches" staff ('' = all).
      staffBranchId: admin?.branchId
        || (hasAllBranchAccess && selectedBranchId && selectedBranchId !== 'all' ? selectedBranchId : ''),
      login: async (username, password) => {
        const result = await api.login(username, password);
        saveSession(result);
        setAdmin(result.admin);
        return result;
      },
      refreshAdmin,
      logout,
      branches,
      refreshBranches,
      selectedBranchId,
      switchBranch,
    }),
    [admin, loading, branches, refreshBranches, selectedBranchId, isAdministrator, hasAllBranchAccess, canSwitchBranch]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
