import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { useAuth } from '@/context/AuthContext';
import {
  createCompany,
  DEFAULT_COMPANY,
  DEFAULT_COMPANY_ID,
  deleteCompanyPermanently,
  fetchCompanies,
  getCachedCompanies,
  updateCompany,
} from '@/services/tradingService';
import type { Company } from '@/types/models';

const ACTIVE_COMPANY_KEY = '@gtc_active_company_id_v1';

interface CompanyContextValue {
  companies: Company[];
  activeCompany: Company;
  activeCompanyId: string;
  isLoading: boolean;
  switchCompany: (companyId: string) => Promise<void>;
  refreshCompanies: () => Promise<void>;
  addCompany: (input: {
    name: string;
    subtitle?: string;
    address?: string;
    phone?: string;
    gstNumber?: string;
  }) => Promise<Company>;
  editCompany: (
    companyId: string,
    updates: Partial<Pick<Company, 'name' | 'subtitle' | 'address' | 'phone' | 'gstNumber'>>
  ) => Promise<void>;
  removeCompany: (companyId: string) => Promise<void>;
}

const CompanyContext = createContext<CompanyContextValue | null>(null);

export function CompanyProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [companies, setCompanies] = useState<Company[]>([DEFAULT_COMPANY]);
  const [activeCompanyId, setActiveCompanyId] = useState<string>(DEFAULT_COMPANY_ID);
  const [isLoading, setIsLoading] = useState(false);

  const refreshCompanies = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const cached = await getCachedCompanies();
      if (cached.length > 0) setCompanies(cached);
      const fresh = await fetchCompanies();
      setCompanies(fresh);
      setActiveCompanyId((curr) =>
        fresh.some((c) => c.id === curr) ? curr : DEFAULT_COMPANY_ID
      );
    } catch {
      // Keep cached companies when offline
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(ACTIVE_COMPANY_KEY)
      .then((saved) => {
        if (active && saved) {
          setActiveCompanyId(saved);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!user) {
      return () => {
        active = false;
      };
    }
    Promise.resolve()
      .then(async () => {
        const cached = await getCachedCompanies();
        if (active && cached.length > 0) setCompanies(cached);
        const fresh = await fetchCompanies();
        if (active) {
          setCompanies(fresh);
          setActiveCompanyId((curr) =>
            fresh.some((c) => c.id === curr) ? curr : DEFAULT_COMPANY_ID
          );
        }
      })
      .catch(() => {
        // Keep cached companies when offline
      });
    return () => {
      active = false;
    };
  }, [user]);

  const switchCompany = useCallback(async (companyId: string) => {
    setActiveCompanyId(companyId);
    await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, companyId).catch(() => {});
  }, []);

  const addCompany = useCallback(
    async (input: {
      name: string;
      subtitle?: string;
      address?: string;
      phone?: string;
      gstNumber?: string;
    }) => {
      if (!user) throw new Error('Not signed in');
      const created = await createCompany(input, user);
      await refreshCompanies();
      await switchCompany(created.id);
      return created;
    },
    [user, refreshCompanies, switchCompany]
  );

  const editCompany = useCallback(
    async (
      companyId: string,
      updates: Partial<Pick<Company, 'name' | 'subtitle' | 'address' | 'phone' | 'gstNumber'>>
    ) => {
      await updateCompany(companyId, updates);
      await refreshCompanies();
    },
    [refreshCompanies]
  );

  const removeCompany = useCallback(
    async (companyId: string) => {
      await deleteCompanyPermanently(companyId);
      if (activeCompanyId === companyId) {
        await switchCompany(DEFAULT_COMPANY_ID);
      }
      await refreshCompanies();
    },
    [activeCompanyId, switchCompany, refreshCompanies]
  );

  const activeCompany = useMemo(() => {
    return companies.find((c) => c.id === activeCompanyId) ?? companies[0] ?? DEFAULT_COMPANY;
  }, [companies, activeCompanyId]);

  const value = useMemo<CompanyContextValue>(
    () => ({
      companies,
      activeCompany,
      activeCompanyId: activeCompany.id,
      isLoading,
      switchCompany,
      refreshCompanies,
      addCompany,
      editCompany,
      removeCompany,
    }),
    [
      companies,
      activeCompany,
      isLoading,
      switchCompany,
      refreshCompanies,
      addCompany,
      editCompany,
      removeCompany,
    ]
  );

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

export function useCompany(): CompanyContextValue {
  const ctx = useContext(CompanyContext);
  if (!ctx) {
    throw new Error('useCompany must be used inside CompanyProvider');
  }
  return ctx;
}
