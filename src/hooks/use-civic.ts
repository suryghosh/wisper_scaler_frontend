import { useEffect, useState } from "react";
import {
  getCitizenUser,
  getDepartmentOfficer,
  getGrievances,
  hydrateDatabase,
  subscribeAuth,
  subscribeGrievances,
  type CitizenUser,
  type DepartmentUser,
  type Grievance,
} from "@/services/civicApi";

export function useGrievances() {
  const [grievances, setGrievances] = useState<Grievance[]>([]);
  useEffect(() => {
    const refresh = () => setGrievances(getGrievances());
    refresh();
    void hydrateDatabase();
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
