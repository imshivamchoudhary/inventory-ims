import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const token = localStorage.getItem('ims_token');
    if (!token) {
      setUser(null);
      setWorkspaces([]);
      setLoading(false);
      return;
    }
    try {
      const data = await apiFetch('/auth/me');
      setUser(data.user);
      setWorkspaces(data.workspaces || []);
    } catch {
      localStorage.removeItem('ims_token');
      setUser(null);
      setWorkspaces([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (email, password) => {
    const data = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    localStorage.setItem('ims_token', data.token);
    setUser(data.user);
    setWorkspaces(data.workspaces || []);
    return data;
  };

  const register = async (payload) => {
    const data = await apiFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    localStorage.setItem('ims_token', data.token);
    setUser(data.user);
    setWorkspaces(data.workspaces || []);
    return data;
  };

  const logout = () => {
    localStorage.removeItem('ims_token');
    localStorage.removeItem('ims_active_workspace_id');
    setUser(null);
    setWorkspaces([]);
  };

  return (
    <AuthContext.Provider
      value={{ user, workspaces, setWorkspaces, loading, login, register, logout, refreshMe }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
