import { useEffect, useState } from "react";
import {
  checkBackendHealth,
  getBackendInfo,
  getCitizenUser,
  getDepartmentOfficer,
  getGrievances,
  hydrateDatabase,
  refreshGrievancesFromBackend,
  subscribeAuth,
  subscribeBackendStatus,
  subscribeGrievances,
  type BackendInfo,
  type CitizenUser,
  type DepartmentUser,
  type Grievance,
} from "@/services/civicApi";

export function useGrievances() {
  const [grievances, setGrievances] = useState<Grievance[]>([]);
  useEffect(() => {
    const refresh = () => setGrievances(getGrievances());
    refresh();
    void hydrateDatabase().then(() => refreshGrievancesFromBackend());
    return subscribeGrievances(refresh);
  }, []);
  return grievances;
}

export function useCitizenAuth() {
  const [citizen, setCitizen] = useState<CitizenUser | null>(null);
  useEffect(() => {
    const refresh = () => setCitizen(getCitizenUser());
    refresh();
    void hydrateDatabase();
    return subscribeAuth(refresh);
  }, []);
  return citizen;
}

export function useOfficerAuth() {
  const [officer, setOfficer] = useState<DepartmentUser | null>(null);
  useEffect(() => {
    const refresh = () => setOfficer(getDepartmentOfficer());
    refresh();
    void hydrateDatabase();
    return subscribeAuth(refresh);
  }, []);
  return officer;
}

export function useBackendStatus() {
  const [status, setStatus] = useState<BackendInfo>(() => getBackendInfo());
  useEffect(() => {
    void checkBackendHealth();
    return subscribeBackendStatus(() => setStatus(getBackendInfo()));
  }, []);
  return status;
}
