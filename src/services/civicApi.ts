import {
  idbDelete,
  idbGetAll,
  idbPut,
  idbReplaceAll,
  STORE_GRIEVANCES,
  STORE_SESSIONS,
  STORE_USERS,
} from "./civicDb";
import { blobToWav16k } from "../lib/wav";

export interface BackendInfo {
  online: boolean;
  sttReady: boolean;
  sttMode: string;
  sttModel: string | null;
  provider: string;
  aiKeyConfigured: boolean;
}

export type GrievanceStatus =
  | "Registered"
  | "Under Review"
  | "Assigned to Field Team"
  | "In Progress"
  | "Resolved"
  | "Needs More Info";
export type Urgency = "Normal" | "High" | "Urgent";
export type DetectedLanguage =
  "Tamil + English" | "Malayalam + English" | "Hindi + English" | "English";
export type UserRole = "citizen" | "admin";

export interface DbUser {
  id: string;
  role: UserRole;
  identifier: string;
  name: string;
  password: string;
  department?: string;
  ward?: string;
  createdAt: string;
}

export interface CitizenUser {
  id: string;
  name: string;
  identifier: string;
  ward: string;
  role: "citizen";
}

export interface DepartmentUser {
  id: string;
  officerId: string;
  name: string;
  department: string;
  role: "admin";
}

export interface AuditEntry {
  status: GrievanceStatus;
  remark: string;
  officerName: string;
  officerId?: string;
  timestamp: string;
}

export interface ExtractedFields {
  category: string;
  description: string;
  duration: string;
  location: string;
  urgency: Urgency;
  department: string;
}

export interface Grievance extends ExtractedFields {
  trackingId: string;
  citizenId?: string;
  citizenName?: string;
  transcript: string;
  translation: string;
  language: DetectedLanguage;
  confidence: number;
  status: GrievanceStatus;
  submittedAt: string;
  updatedAt?: string;
  assignedOfficerId?: string;
  audit: AuditEntry[];
  verified: boolean;
}

export interface VoiceTurnResponse {
  sessionId: string;
  message: string;
  language: DetectedLanguage;
  confidence: number;
  fields: ExtractedFields;
  step: 1 | 2 | 3 | 4 | 5;
  action?: "confirm" | "modify" | "cancel";
}

export interface GrievanceFilters {
  status?: string;
  urgency?: string;
  language?: string;
  department?: string;
  citizenId?: string;
  search?: string;
}

export interface CreateGrievancePayload {
  fields: ExtractedFields;
  transcript: string;
  translation: string;
  language: DetectedLanguage;
  confidence: number;
  confirmed: boolean;
  citizenId?: string;
  citizenName?: string;
}

export interface RegisterCitizenPayload {
  name: string;
  identifier: string;
  password: string;
  ward?: string;
}

interface SessionRecord {
  key: "citizen" | "officer";
  user: CitizenUser | DepartmentUser;
}

export const departments = [
  "All Departments - Admin",
  "Municipal Sanitation",
  "Water Supply & Drainage",
  "Roads & PWD",
  "Electricity Board",
  "Public Health",
];
export const statuses: GrievanceStatus[] = [
  "Registered",
  "Under Review",
  "Assigned to Field Team",
  "In Progress",
  "Resolved",
  "Needs More Info",
];
export const demoPresets = [
  {
    language: "Tamil + English" as const,
    label: "தமிழ் + English",
    text: "எங்க streetல இரண்டு நாளா drainage overflow ஆகுது.",
  },
  {
    language: "Malayalam + English" as const,
    label: "മലയാളം + English",
    text: "ഞങ്ങളുടെ wardil 3 ദിവസമായി street light work ചെയ്യുന്നില്ല.",
  },
  {
    language: "Hindi + English" as const,
    label: "हिंदी + English",
    text: "हमारे sector 4 में कल से water supply नहीं आ रही है.",
  },
];

const STORE = "janvaani-grievances-v2";
const LEGACY_STORE = "janvaani-grievances-v1";
const USERS_STORE = "janvaani-users-v1";
const CITIZEN = "janvaani-citizen-v1";
const OFFICER = "janvaani-officer-v1";
const CITIZEN_TOKEN = "janvaani-citizen-token-v1";
const OFFICER_TOKEN = "janvaani-officer-token-v1";
const CHANGE = "janvaani:change";
const AUTH_CHANGE = "janvaani:auth";
const BACKEND_CHANGE = "janvaani:backend";

const API_BASE =
  (typeof import.meta !== "undefined"
    ? (import.meta.env?.["VITE_API_BASE_URL"] as string | undefined)?.trim().replace(/\/+$/, "")
    : undefined) || "/api";

let backendInfo: BackendInfo = {
  online: false,
  sttReady: false,
  sttMode: "disabled",
  sttModel: null,
  provider: "browser",
  aiKeyConfigured: false,
};

class BackendOfflineError extends Error {
  constructor(message = "Backend service unavailable") {
    super(message);
  }
}

function isTestRuntime(): boolean {
  return (
    typeof import.meta !== "undefined" &&
    (import.meta.env?.["MODE"] === "test" || Boolean(import.meta.env?.["VITEST"]))
  );
}

function setBackendInfo(next: BackendInfo) {
  backendInfo = next;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(BACKEND_CHANGE));
  }
}

export function getBackendInfo(): BackendInfo {
  return backendInfo;
}

export function isBackendSttReady(): boolean {
  return backendInfo.online && backendInfo.sttReady;
}

export function subscribeBackendStatus(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(BACKEND_CHANGE, callback);
  return () => window.removeEventListener(BACKEND_CHANGE, callback);
}

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  token?: string | null,
): Promise<T> {
  if (typeof window === "undefined" || typeof fetch !== "function" || isTestRuntime()) {
    throw new BackendOfflineError();
  }
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new BackendOfflineError();
  }
  if (response.status >= 502 && response.status <= 504) {
    throw new BackendOfflineError();
  }
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = (await response.json()) as { detail?: unknown };
      if (typeof data.detail === "string") message = data.detail;
      else if (data.detail && typeof data.detail === "object" && "message" in data.detail) {
        message = String((data.detail as { message: unknown }).message);
      }
    } catch {
      /* Use HTTP status message. */
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

export async function checkBackendHealth(): Promise<BackendInfo> {
  try {
    const data = await apiRequest<{
      status: string;
      provider?: string;
      ai_key_configured?: boolean;
      stt_ready?: boolean;
      stt_mode?: string;
      stt_model?: string | null;
    }>("/health");
    const info: BackendInfo = {
      online: data.status === "ok",
      sttReady: Boolean(data.stt_ready),
      sttMode: data.stt_mode ?? "disabled",
      sttModel: data.stt_model ?? null,
      provider: data.provider ?? "mock",
      aiKeyConfigured: Boolean(data.ai_key_configured),
    };
    setBackendInfo(info);
    return info;
  } catch {
    const offline: BackendInfo = {
      online: false,
      sttReady: false,
      sttMode: "disabled",
      sttModel: null,
      provider: "browser",
      aiKeyConfigured: false,
    };
    setBackendInfo(offline);
    return offline;
  }
}

const sessions = new Map<
  string,
  { fields: ExtractedFields; language: DetectedLanguage; ready: boolean }
>();

let hydrationPromise: Promise<void> | null = null;
let localMutationsOccurred = false;

export const emptyFields = (): ExtractedFields => ({
  category: "",
  description: "",
  duration: "",
  location: "",
  urgency: "Normal",
  department: "",
});

function seedUsers(): DbUser[] {
  return [
    {
      id: "CIT-001",
      role: "citizen",
      identifier: "meera@citizen.demo",
      name: "Meera Krishnan",
      password: "citizen123",
      ward: "Anna Nagar, Chennai",
      createdAt: "2026-11-20T09:00:00Z",
    },
    {
      id: "CIT-002",
      role: "citizen",
      identifier: "arun@citizen.demo",
      name: "Arun Nair",
      password: "citizen123",
      ward: "Ward 12, Kochi",
      createdAt: "2026-11-21T09:00:00Z",
    },
    {
      id: "CIT-003",
      role: "citizen",
      identifier: "rohan@citizen.demo",
      name: "Rohan Sharma",
      password: "citizen123",
      ward: "Sector 4, Gurugram",
      createdAt: "2026-11-22T09:00:00Z",
    },
    {
      id: "ADM-ALL-01",
      role: "admin",
      identifier: "ADMIN-001",
      name: "Ananya Sharma",
      password: "admin123",
      department: "All Departments - Admin",
      createdAt: "2026-11-01T08:00:00Z",
    },
    {
      id: "ADM-SAN-01",
      role: "admin",
      identifier: "SAN-001",
      name: "Kavitha Nair",
      password: "san123",
      department: "Municipal Sanitation",
      createdAt: "2026-11-01T08:00:00Z",
    },
    {
      id: "ADM-WSD-01",
      role: "admin",
      identifier: "WSD-001",
      name: "Rajesh Verma",
      password: "wsd123",
      department: "Water Supply & Drainage",
      createdAt: "2026-11-01T08:00:00Z",
    },
    {
      id: "ADM-PWD-01",
      role: "admin",
      identifier: "PWD-001",
      name: "Suresh Babu",
      password: "pwd123",
      department: "Roads & PWD",
      createdAt: "2026-11-01T08:00:00Z",
    },
    {
      id: "ADM-ELC-01",
      role: "admin",
      identifier: "ELC-001",
      name: "Priya Menon",
      password: "elc123",
      department: "Electricity Board",
      createdAt: "2026-11-01T08:00:00Z",
    },
    {
      id: "ADM-PHL-01",
      role: "admin",
      identifier: "PHL-001",
      name: "Dr. Arjun Rao",
      password: "phl123",
      department: "Public Health",
      createdAt: "2026-11-01T08:00:00Z",
    },
  ];
}

function seedGrievances(): Grievance[] {
  const rows: Array<Omit<Grievance, "audit" | "verified">> = [
    {
      trackingId: "CIV-2026-4821",
      citizenId: "CIT-001",
      citizenName: "Meera Krishnan",
      category: "Drainage overflow",
      description: "Drainage has been overflowing on the street for two days.",
      duration: "2 days",
      location: "Anna Nagar, Chennai",
      urgency: "Urgent",
      department: "Municipal Sanitation",
      transcript: demoPresets[0]?.text ?? "",
      translation: "Drainage has been overflowing on our street for two days.",
      language: "Tamil + English",
      confidence: 96,
      status: "In Progress",
      submittedAt: "2026-11-29T08:30:00Z",
      updatedAt: "2026-11-29T10:00:00Z",
      assignedOfficerId: "SAN-001",
    },
    {
      trackingId: "CIV-2026-4818",
      citizenId: "CIT-002",
      citizenName: "Arun Nair",
      category: "Street light",
      description: "Street lights are not working in the ward.",
      duration: "3 days",
      location: "Ward 12, Kochi",
      urgency: "High",
      department: "Electricity Board",
      transcript: demoPresets[1]?.text ?? "",
      translation: "The street light in our ward has not been working for three days.",
      language: "Malayalam + English",
      confidence: 94,
      status: "Under Review",
      submittedAt: "2026-11-28T10:15:00Z",
      updatedAt: "2026-11-29T10:00:00Z",
      assignedOfficerId: "ELC-001",
    },
    {
      trackingId: "CIV-2026-4815",
      citizenId: "CIT-003",
      citizenName: "Rohan Sharma",
      category: "Water supply",
      description: "No water supply in Sector 4 since yesterday.",
      duration: "1 day",
      location: "Sector 4, Gurugram",
      urgency: "High",
      department: "Water Supply & Drainage",
      transcript: demoPresets[2]?.text ?? "",
      translation: "There has been no water supply in our Sector 4 since yesterday.",
      language: "Hindi + English",
      confidence: 98,
      status: "Registered",
      submittedAt: "2026-11-28T07:45:00Z",
      updatedAt: "2026-11-28T07:45:00Z",
    },
    {
      trackingId: "CIV-2026-4809",
      citizenId: "CIT-001",
      citizenName: "Meera Krishnan",
      category: "Road damage",
      description: "Large pothole at the bus stop creates a safety hazard.",
      duration: "1 week",
      location: "T. Nagar, Chennai",
      urgency: "High",
      department: "Roads & PWD",
      transcript: "எங்க bus stop பக்கத்துல பெரிய pothole இருக்கு, ஒரு வாரமா repair பண்ணல.",
      translation:
        "There is a large pothole near our bus stop that has not been repaired for a week.",
      language: "Tamil + English",
      confidence: 93,
      status: "Resolved",
      submittedAt: "2026-11-26T09:00:00Z",
      updatedAt: "2026-11-29T10:00:00Z",
      assignedOfficerId: "PWD-001",
    },
    {
      trackingId: "CIV-2026-4804",
      citizenId: "CIT-002",
      citizenName: "Arun Nair",
      category: "Waste collection",
      description: "Garbage has not been collected from the market.",
      duration: "4 days",
      location: "Palayam Market, Thiruvananthapuram",
      urgency: "Normal",
      department: "Municipal Sanitation",
      transcript: "marketil 4 ദിവസമായി garbage collect ചെയ്യുന്നില്ല.",
      translation: "Garbage has not been collected from the market for four days.",
      language: "Malayalam + English",
      confidence: 95,
      status: "Assigned to Field Team",
      submittedAt: "2026-11-25T06:20:00Z",
      updatedAt: "2026-11-29T10:00:00Z",
      assignedOfficerId: "SAN-001",
    },
    {
      trackingId: "CIV-2026-4798",
      citizenId: "CIT-003",
      citizenName: "Rohan Sharma",
      category: "Public health",
      description: "Mosquito breeding in stagnant water near the park.",
      duration: "5 days",
      location: "Lajpat Nagar, New Delhi",
      urgency: "Urgent",
      department: "Public Health",
      transcript: "हमारे park के पास 5 दिन से पानी जमा है और mosquitoes बहुत हैं।",
      translation:
        "Water has been stagnant near our park for five days and there are many mosquitoes.",
      language: "Hindi + English",
      confidence: 91,
      status: "Resolved",
      submittedAt: "2026-11-24T11:30:00Z",
      updatedAt: "2026-11-29T10:00:00Z",
      assignedOfficerId: "PHL-001",
    },
  ];
  return rows.map((row) => ({
    ...row,
    verified: row.status === "Resolved",
    audit: [
      {
        status: "Registered",
        remark: "Grievance registered and routed to the department.",
        officerName: "JanVaani Assistant",
        timestamp: row.submittedAt,
      },
      ...(row.status === "Registered"
        ? []
        : [
            {
              status: row.status,
              remark:
                row.status === "Resolved"
                  ? "Issue resolved and verified on site"
                  : row.status === "In Progress"
                    ? "Field crew dispatched for inspection"
                    : "Complaint received. Department review is underway.",
              officerName: "Department Officer",
              ...(row.assignedOfficerId !== undefined && { officerId: row.assignedOfficerId }),
              timestamp: "2026-11-29T10:00:00Z",
            },
          ]),
    ],
  }));
}

function readUsers(): DbUser[] {
  if (typeof window === "undefined") return [];
  const stored = window.localStorage.getItem(USERS_STORE);
  if (stored) {
    try {
      const parsed: unknown = JSON.parse(stored);
      if (Array.isArray(parsed)) return parsed as DbUser[];
    } catch {
      /* Reset invalid user store. */
    }
  }
  const rows = seedUsers();
  window.localStorage.setItem(USERS_STORE, JSON.stringify(rows));
  return rows;
}

function writeUsers(rows: DbUser[]) {
  localMutationsOccurred = true;
  window.localStorage.setItem(USERS_STORE, JSON.stringify(rows));
  window.dispatchEvent(new Event(AUTH_CHANGE));
  void idbReplaceAll(STORE_USERS, rows);
}

const seedGrievanceById = new Map(seedGrievances().map((row) => [row.trackingId, row]));

function migrateLegacyGrievances(rows: Grievance[]): { rows: Grievance[]; changed: boolean } {
  let changed = false;
  const next = rows.map((row): Grievance => {
    const seed = seedGrievanceById.get(row.trackingId);
    if (!seed) return row;
    if (row.citizenId && row.citizenName && row.updatedAt) return row;
    changed = true;
    const citizenId = row.citizenId ?? seed.citizenId;
    const citizenName = row.citizenName ?? seed.citizenName;
    const assignedOfficerId = row.assignedOfficerId ?? seed.assignedOfficerId;
    return {
      ...row,
      ...(citizenId !== undefined && { citizenId }),
      ...(citizenName !== undefined && { citizenName }),
      updatedAt: row.updatedAt ?? seed.updatedAt ?? row.submittedAt,
      ...(assignedOfficerId !== undefined && { assignedOfficerId }),
    };
  });
  return { rows: next, changed };
}

function read(): Grievance[] {
  if (typeof window === "undefined") return [];
  window.localStorage.removeItem(LEGACY_STORE);
  const stored = window.localStorage.getItem(STORE);
  if (stored) {
    try {
      const parsed: unknown = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        const migrated = migrateLegacyGrievances(parsed as Grievance[]);
        if (migrated.changed) {
          window.localStorage.setItem(STORE, JSON.stringify(migrated.rows));
        }
        return migrated.rows;
      }
    } catch {
      /* Reset invalid prototype data. */
    }
  }
  const rows: Grievance[] = [];
  window.localStorage.setItem(STORE, JSON.stringify(rows));
  return rows;
}

function write(rows: Grievance[]) {
  localMutationsOccurred = true;
  window.localStorage.setItem(STORE, JSON.stringify(rows));
  window.dispatchEvent(new Event(CHANGE));
  void idbReplaceAll(STORE_GRIEVANCES, rows);
}

function toCitizenUser(user: DbUser): CitizenUser {
  return {
    id: user.id,
    name: user.name,
    identifier: user.identifier,
    ward: user.ward ?? "",
    role: "citizen",
  };
}

function toDepartmentUser(user: DbUser): DepartmentUser {
  return {
    id: user.id,
    officerId: user.identifier,
    name: user.name,
    department: user.department ?? departments[0] ?? "All Departments - Admin",
    role: "admin",
  };
}

export function hydrateDatabase(): Promise<void> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve();
  }
  if (hydrationPromise) return hydrationPromise;

  hydrationPromise = (async () => {
    const [dbUsers, dbGrievances, dbSessions] = await Promise.all([
      idbGetAll<DbUser>(STORE_USERS),
      idbGetAll<Grievance>(STORE_GRIEVANCES),
      idbGetAll<SessionRecord>(STORE_SESSIONS),
    ]);

    if (localMutationsOccurred) return;

    if (dbUsers && dbUsers.length > 0) {
      window.localStorage.setItem(USERS_STORE, JSON.stringify(dbUsers));
    } else {
      await idbReplaceAll(STORE_USERS, readUsers());
    }

    if (dbGrievances && dbGrievances.length > 0) {
      const migrated = migrateLegacyGrievances(dbGrievances);
      window.localStorage.setItem(STORE, JSON.stringify(migrated.rows));
      if (migrated.changed) {
        await idbReplaceAll(STORE_GRIEVANCES, migrated.rows);
      }
      window.dispatchEvent(new Event(CHANGE));
    } else {
      await idbReplaceAll(STORE_GRIEVANCES, read());
    }

    if (dbSessions && dbSessions.length > 0) {
      const citizenSession = dbSessions.find((item) => item.key === "citizen");
      const officerSession = dbSessions.find((item) => item.key === "officer");
      if (citizenSession) {
        window.localStorage.setItem(CITIZEN, JSON.stringify(citizenSession.user));
      }
      if (officerSession) {
        window.localStorage.setItem(OFFICER, JSON.stringify(officerSession.user));
      }
      window.dispatchEvent(new Event(AUTH_CHANGE));
    } else {
      const currentCitizen = getCitizenUser();
      const currentOfficer = getDepartmentOfficer();
      if (currentCitizen) {
        await idbPut<SessionRecord>(STORE_SESSIONS, { key: "citizen", user: currentCitizen });
      }
      if (currentOfficer) {
        await idbPut<SessionRecord>(STORE_SESSIONS, { key: "officer", user: currentOfficer });
      }
    }
  })();

  return hydrationPromise;
}

export function subscribeGrievances(callback: () => void) {
  const storage = (event: StorageEvent) => {
    if (event.key === STORE || event.key === null) callback();
  };
  window.addEventListener(CHANGE, callback);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(CHANGE, callback);
    window.removeEventListener("storage", storage);
  };
}

export function subscribeAuth(callback: () => void) {
  const storage = (event: StorageEvent) => {
    if (
      event.key === CITIZEN ||
      event.key === OFFICER ||
      event.key === USERS_STORE ||
      event.key === null
    )
      callback();
  };
  window.addEventListener(AUTH_CHANGE, callback);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(AUTH_CHANGE, callback);
    window.removeEventListener("storage", storage);
  };
}

export function getDemoCitizenAccounts(): Array<
  Pick<DbUser, "id" | "name" | "identifier" | "ward">
> {
  return readUsers()
    .filter((u) => u.role === "citizen")
    .slice(0, 3)
    .map((u) => ({
      id: u.id,
      name: u.name,
      identifier: u.identifier,
      ...(u.ward !== undefined && { ward: u.ward }),
    }));
}

export function getDepartmentDemoCredentials(department: string): {
  officerId: string;
  password: string;
  name: string;
} | null {
  const match = readUsers().find((u) => u.role === "admin" && u.department === department);
  if (!match) return null;
  return { officerId: match.identifier, password: match.password, name: match.name };
}

export function registerCitizen(payload: RegisterCitizenPayload): CitizenUser {
  const name = payload.name.trim();
  const identifier = payload.identifier.trim();
  const password = payload.password.trim();
  const ward = payload.ward?.trim() ?? "";

  if (!name || !identifier || !password) {
    throw new Error("Enter your name, email or phone, and password.");
  }
  if (password.length < 4) {
    throw new Error("Password must be at least 4 characters.");
  }

  const users = readUsers();
  const exists = users.some((u) => u.identifier.toLowerCase() === identifier.toLowerCase());
  if (exists) {
    throw new Error("An account with this email or phone already exists.");
  }

  const nextNum =
    Math.max(
      3,
      ...users.filter((u) => u.role === "citizen").map((u) => Number(u.id.split("-").at(-1)) || 0),
    ) + 1;
  const newUser: DbUser = {
    id: `CIT-${String(nextNum).padStart(3, "0")}`,
    role: "citizen",
    identifier,
    name,
    password,
    ...(ward && { ward }),
    createdAt: new Date().toISOString(),
  };

  writeUsers([...users, newUser]);
  const session = toCitizenUser(newUser);
  localMutationsOccurred = true;
  window.localStorage.setItem(CITIZEN, JSON.stringify(session));
  window.dispatchEvent(new Event(AUTH_CHANGE));
  void idbPut<SessionRecord>(STORE_SESSIONS, { key: "citizen", user: session });
  return session;
}

export function loginCitizen(identifier: string, password: string): CitizenUser {
  const cleanId = identifier.trim();
  const cleanPassword = password.trim();
  if (!cleanId || !cleanPassword) {
    throw new Error("Enter your email or phone and password.");
  }

  const user = readUsers().find(
    (u) =>
      u.role === "citizen" &&
      u.identifier.toLowerCase() === cleanId.toLowerCase() &&
      u.password === cleanPassword,
  );
  if (!user) {
    throw new Error("Invalid email/phone or password.");
  }

  const session = toCitizenUser(user);
  localMutationsOccurred = true;
  window.localStorage.setItem(CITIZEN, JSON.stringify(session));
  window.dispatchEvent(new Event(AUTH_CHANGE));
  void idbPut<SessionRecord>(STORE_SESSIONS, { key: "citizen", user: session });
  return session;
}

export function loginDemoCitizen(citizenId = "CIT-001"): CitizenUser {
  const user = readUsers().find((u) => u.role === "citizen" && u.id === citizenId);
  if (!user) throw new Error("Demo citizen account not found.");
  const session = toCitizenUser(user);
  localMutationsOccurred = true;
  window.localStorage.setItem(CITIZEN, JSON.stringify(session));
  window.dispatchEvent(new Event(AUTH_CHANGE));
  void idbPut<SessionRecord>(STORE_SESSIONS, { key: "citizen", user: session });
  return session;
}

export function getCitizenUser(): CitizenUser | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(CITIZEN);
    if (!value) return null;
    const parsed = JSON.parse(value) as Partial<CitizenUser>;
    if (parsed.role !== "citizen" || !parsed.id || !parsed.identifier) {
      window.localStorage.removeItem(CITIZEN);
      return null;
    }
    return parsed as CitizenUser;
  } catch {
    return null;
  }
}

export function logoutCitizen() {
  if (typeof window === "undefined") return;
  localMutationsOccurred = true;
  window.localStorage.removeItem(CITIZEN);
  window.localStorage.removeItem(CITIZEN_TOKEN);
  window.dispatchEvent(new Event(AUTH_CHANGE));
  void idbDelete(STORE_SESSIONS, "citizen");
}

function mergeScopedGrievances(
  incoming: Grievance[],
  scope: { role: "citizen"; citizenId: string } | { role: "admin"; department: string },
) {
  const existing = read();
  const inScope = (g: Grievance) =>
    scope.role === "citizen"
      ? g.citizenId === scope.citizenId
      : scope.department === departments[0] || g.department === scope.department;
  const preserved = existing.filter((g) => !inScope(g));
  const incomingIds = new Set(incoming.map((g) => g.trackingId));
  const merged = [...incoming, ...preserved.filter((g) => !incomingIds.has(g.trackingId))];
  merged.sort((a, b) => (b.submittedAt > a.submittedAt ? 1 : -1));
  write(merged);
}

export async function refreshGrievancesFromBackend(
  preferredRole?: "citizen" | "official",
): Promise<boolean> {
  if (typeof window === "undefined" || isTestRuntime()) return false;
  const citizen = getCitizenUser();
  const officer = getDepartmentOfficer();
  const citizenToken = window.localStorage.getItem(CITIZEN_TOKEN);
  const officerToken = window.localStorage.getItem(OFFICER_TOKEN);

  const tryCitizen = async () => {
    if (!citizen || !citizenToken) return false;
    const data = await apiRequest<{ grievances: Grievance[] }>("/v1/grievances", {}, citizenToken);
    mergeScopedGrievances(data.grievances, { role: "citizen", citizenId: citizen.id });
    return true;
  };
  const tryOfficer = async () => {
    if (!officer || !officerToken) return false;
    const data = await apiRequest<{ grievances: Grievance[] }>("/v1/grievances", {}, officerToken);
    mergeScopedGrievances(data.grievances, { role: "admin", department: officer.department });
    return true;
  };

  try {
    if (preferredRole === "official") {
      if (await tryOfficer()) return true;
      return await tryCitizen();
    }
    if (preferredRole === "citizen") {
      if (await tryCitizen()) return true;
      return await tryOfficer();
    }
    const [okOfficer, okCitizen] = await Promise.all([
      tryOfficer().catch(() => false),
      tryCitizen().catch(() => false),
    ]);
    return okOfficer || okCitizen;
  } catch {
    return false;
  }
}

function persistCitizenSession(session: CitizenUser, token?: string) {
  localMutationsOccurred = true;
  window.localStorage.setItem(CITIZEN, JSON.stringify(session));
  if (token) window.localStorage.setItem(CITIZEN_TOKEN, token);
  window.dispatchEvent(new Event(AUTH_CHANGE));
  void idbPut<SessionRecord>(STORE_SESSIONS, { key: "citizen", user: session });
}

function persistOfficerSession(officer: DepartmentUser, token?: string) {
  localMutationsOccurred = true;
  window.localStorage.setItem(OFFICER, JSON.stringify(officer));
  if (token) window.localStorage.setItem(OFFICER_TOKEN, token);
  window.dispatchEvent(new Event(AUTH_CHANGE));
  void idbPut<SessionRecord>(STORE_SESSIONS, { key: "officer", user: officer });
}

export async function registerCitizenAsync(payload: RegisterCitizenPayload): Promise<CitizenUser> {
  try {
    const data = await apiRequest<{ user: CitizenUser; access_token: string }>(
      "/v1/auth/register",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    persistCitizenSession(data.user, data.access_token);
    await refreshGrievancesFromBackend("citizen");
    return data.user;
  } catch (error) {
    if (error instanceof BackendOfflineError) return registerCitizen(payload);
    throw error;
  }
}

export async function loginCitizenAsync(
  identifier: string,
  password: string,
): Promise<CitizenUser> {
  try {
    const data = await apiRequest<{ user: CitizenUser; access_token: string }>("/v1/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "citizen", identifier, password }),
    });
    persistCitizenSession(data.user, data.access_token);
    await refreshGrievancesFromBackend("citizen");
    return data.user;
  } catch (error) {
    if (error instanceof BackendOfflineError) return loginCitizen(identifier, password);
    throw error;
  }
}

export async function loginDemoCitizenAsync(citizenId = "CIT-001"): Promise<CitizenUser> {
  const demo = readUsers().find((u) => u.role === "citizen" && u.id === citizenId);
  if (!demo) throw new Error("Demo citizen account not found.");
  return loginCitizenAsync(demo.identifier, demo.password);
}

export async function logoutCitizenAsync(): Promise<void> {
  const token = typeof window !== "undefined" ? window.localStorage.getItem(CITIZEN_TOKEN) : null;
  logoutCitizen();
  if (token) {
    await apiRequest("/v1/auth/logout", { method: "POST" }, token).catch(() => undefined);
  }
}

export async function loginDepartmentOfficerAsync(
  department: string,
  officerId: string,
  password: string,
): Promise<DepartmentUser> {
  try {
    const data = await apiRequest<{ user: DepartmentUser; access_token: string }>(
      "/v1/auth/login",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "admin", department, identifier: officerId, password }),
      },
    );
    persistOfficerSession(data.user, data.access_token);
    await refreshGrievancesFromBackend("official");
    return data.user;
  } catch (error) {
    if (error instanceof BackendOfflineError) {
      return loginDepartmentOfficer(department, officerId, password);
    }
    throw error;
  }
}

export async function loginDemoDepartmentOfficerAsync(department: string): Promise<DepartmentUser> {
  const admin = readUsers().find((u) => u.role === "admin" && u.department === department);
  if (!admin) throw new Error("Demo department admin account not found.");
  return loginDepartmentOfficerAsync(department, admin.identifier, admin.password);
}

export async function logoutDepartmentOfficerAsync(): Promise<void> {
  const token = typeof window !== "undefined" ? window.localStorage.getItem(OFFICER_TOKEN) : null;
  logoutDepartmentOfficer();
  if (token) {
    await apiRequest("/v1/auth/logout", { method: "POST" }, token).catch(() => undefined);
  }
}

export async function createGrievanceAsync(payload: CreateGrievancePayload): Promise<Grievance> {
  if (payload.confirmed !== true) {
    throw new Error("Explicit citizen confirmation is required before registration.");
  }
  const token = typeof window !== "undefined" ? window.localStorage.getItem(CITIZEN_TOKEN) : null;
  if (!token) {
    return createGrievance(payload);
  }
  try {
    const grievance = await apiRequest<Grievance>(
      "/v1/grievances",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fields: payload.fields,
          transcript: payload.transcript,
          translation: payload.translation,
          language: payload.language,
          confidence: payload.confidence,
          confirmed: payload.confirmed,
        }),
      },
      token,
    );
    const existing = read().filter((g) => g.trackingId !== grievance.trackingId);
    write([grievance, ...existing]);
    return grievance;
  } catch (error) {
    if (error instanceof BackendOfflineError) return createGrievance(payload);
    throw error;
  }
}

export async function updateGrievanceStatusAsync(
  trackingId: string,
  update: { status: GrievanceStatus; remark: string; officerName: string; officerId?: string },
): Promise<Grievance> {
  const token = typeof window !== "undefined" ? window.localStorage.getItem(OFFICER_TOKEN) : null;
  if (!token) {
    return updateGrievanceStatus(trackingId, update);
  }
  try {
    const updated = await apiRequest<Grievance>(
      `/v1/grievances/${encodeURIComponent(trackingId)}/status`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: update.status,
          remark: update.remark,
          officerName: update.officerName,
        }),
      },
      token,
    );
    const rows = read();
    const index = rows.findIndex((g) => g.trackingId === trackingId);
    if (index >= 0) rows[index] = updated;
    else rows.unshift(updated);
    write(rows);
    return updated;
  } catch (error) {
    if (error instanceof BackendOfflineError) return updateGrievanceStatus(trackingId, update);
    throw error;
  }
}

export function getGrievances(filters: GrievanceFilters = {}): Grievance[] {
  return read().filter(
    (g) =>
      (!filters.status || g.status === filters.status) &&
      (!filters.urgency || g.urgency === filters.urgency) &&
      (!filters.language || g.language === filters.language) &&
      (!filters.citizenId || g.citizenId === filters.citizenId) &&
      (!filters.department ||
        filters.department === departments[0] ||
        g.department === filters.department) &&
      (!filters.search ||
        `${g.trackingId} ${g.location} ${g.category} ${g.description}`
          .toLowerCase()
          .includes(filters.search.toLowerCase())),
  );
}

export function getGrievanceById(trackingId: string) {
  return read().find((g) => g.trackingId.toLowerCase() === trackingId.trim().toLowerCase());
}

export function createGrievance(payload: CreateGrievancePayload): Grievance {
  if (payload.confirmed !== true)
    throw new Error("Explicit citizen confirmation is required before registration.");
  if (
    !payload.fields.location ||
    !payload.fields.category ||
    !payload.fields.description ||
    !payload.fields.duration
  )
    throw new Error("Complete the grievance details before registration.");
  const rows = read();
  const number =
    Math.max(4821, ...rows.map((g) => Number(g.trackingId.split("-").at(-1)) || 0)) + 1;
  const submittedAt = new Date().toISOString();
  const activeCitizen = getCitizenUser();
  const citizenId = payload.citizenId ?? activeCitizen?.id;
  const citizenName = payload.citizenName ?? activeCitizen?.name;
  const grievance: Grievance = {
    ...payload.fields,
    trackingId: `CIV-2026-${number}`,
    ...(citizenId !== undefined && { citizenId }),
    ...(citizenName !== undefined && { citizenName }),
    transcript: payload.transcript,
    translation: payload.translation,
    language: payload.language,
    confidence: payload.confidence,
    submittedAt,
    updatedAt: submittedAt,
    status: "Registered",
    verified: false,
    audit: [
      {
        status: "Registered",
        remark: "Confirmed by citizen. Forwarded to the department in prototype mode.",
        officerName: "JanVaani Assistant",
        timestamp: submittedAt,
      },
    ],
  };
  write([grievance, ...rows]);
  return grievance;
}

export function updateGrievanceStatus(
  trackingId: string,
  update: { status: GrievanceStatus; remark: string; officerName: string; officerId?: string },
) {
  if (!update.remark.trim()) throw new Error("Please add an official remark.");
  if (!statuses.includes(update.status)) throw new Error("Invalid grievance status.");
  const rows = read();
  const grievance = rows.find((g) => g.trackingId === trackingId);
  if (!grievance) throw new Error("Grievance not found.");
  const timestamp = new Date().toISOString();
  grievance.status = update.status;
  grievance.verified = update.status === "Resolved";
  grievance.updatedAt = timestamp;
  if (update.officerId) grievance.assignedOfficerId = update.officerId;
  grievance.audit.push({
    status: update.status,
    officerName: update.officerName,
    ...(update.officerId !== undefined && { officerId: update.officerId }),
    remark: update.remark.trim(),
    timestamp,
  });
  write(rows);
  return grievance;
}

export function loginDepartmentOfficer(
  department: string,
  officerId: string,
  password: string,
): DepartmentUser {
  const cleanId = officerId.trim();
  const cleanPassword = password.trim();
  if (!department || !cleanId || !cleanPassword)
    throw new Error("Enter your department, officer ID and password.");

  const admin = readUsers().find(
    (u) =>
      u.role === "admin" &&
      u.department === department &&
      u.identifier.toLowerCase() === cleanId.toLowerCase() &&
      u.password === cleanPassword,
  );
  if (!admin) {
    throw new Error("Invalid officer ID, password, or department.");
  }

  const officer = toDepartmentUser(admin);
  localMutationsOccurred = true;
  window.localStorage.setItem(OFFICER, JSON.stringify(officer));
  window.dispatchEvent(new Event(AUTH_CHANGE));
  void idbPut<SessionRecord>(STORE_SESSIONS, { key: "officer", user: officer });
  return officer;
}

export function loginDemoDepartmentOfficer(department: string): DepartmentUser {
  const admin = readUsers().find((u) => u.role === "admin" && u.department === department);
  if (!admin) throw new Error("Demo department admin account not found.");
  const officer = toDepartmentUser(admin);
  localMutationsOccurred = true;
  window.localStorage.setItem(OFFICER, JSON.stringify(officer));
  window.dispatchEvent(new Event(AUTH_CHANGE));
  void idbPut<SessionRecord>(STORE_SESSIONS, { key: "officer", user: officer });
  return officer;
}

export function getDepartmentOfficer(): DepartmentUser | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(OFFICER);
    if (!value) return null;
    const parsed = JSON.parse(value) as Partial<DepartmentUser>;
    if (parsed.role !== "admin" || !parsed.department || !parsed.officerId) {
      window.localStorage.removeItem(OFFICER);
      return null;
    }
    return parsed as DepartmentUser;
  } catch {
    return null;
  }
}

export function logoutDepartmentOfficer() {
  if (typeof window === "undefined") return;
  localMutationsOccurred = true;
  window.localStorage.removeItem(OFFICER);
  window.localStorage.removeItem(OFFICER_TOKEN);
  window.dispatchEvent(new Event(AUTH_CHANGE));
  void idbDelete(STORE_SESSIONS, "officer");
}

export function detectLanguage(message: string): DetectedLanguage {
  if (/[\u0B80-\u0BFF]/.test(message)) return "Tamil + English";
  if (/[\u0D00-\u0D7F]/.test(message)) return "Malayalam + English";
  if (/[\u0900-\u097F]/.test(message)) return "Hindi + English";
  return "English";
}

function localGuidance(
  language: DetectedLanguage,
  key: "location" | "duration" | "uncertain",
): string {
  const guidance = {
    "Tamil + English": {
      location: "உங்கள் street name மற்றும் area சொல்ல முடியுமா?",
      duration: "இந்த பிரச்சனை எத்தனை நாட்களாக இருக்கிறது?",
      uncertain: "Street name தெளிவாகக் கேட்கவில்லை. மீண்டும் சொல்ல முடியுமா?",
    },
    "Malayalam + English": {
      location: "നിങ്ങളുടെ street name ഉം area ഉം പറയാമോ?",
      duration: "ഈ പ്രശ്നം എത്ര ദിവസമായി ഉണ്ട്?",
      uncertain: "Street name വ്യക്തമായി കേട്ടില്ല. വീണ്ടും പറയാമോ?",
    },
    "Hindi + English": {
      location: "कृपया अपनी street का नाम और area बताएं।",
      duration: "यह समस्या कितने दिनों से है?",
      uncertain: "Street name साफ़ नहीं सुनाई दिया। क्या आप दोबारा बता सकते हैं?",
    },
    English: {
      location: "Could you tell me your street name and area?",
      duration: "How long has this problem been happening?",
      uncertain: "I couldn't clearly hear the street name. Could you repeat that?",
    },
  };
  return guidance[language][key];
}

export function sendAgentTurn(sessionId: string, message: string): VoiceTurnResponse {
  const existing = sessions.get(sessionId);
  const language =
    detectLanguage(message) === "English" && existing ? existing.language : detectLanguage(message);
  const fields = { ...(existing?.fields ?? emptyFields()) };
  const lower = message.toLowerCase();
  if (
    existing?.ready &&
    /^(yes|confirm|yes\/confirm|ஆம்|சரி|അതെ|हाँ|हां)[.!\s]*$/i.test(message.trim())
  )
    return {
      sessionId,
      fields,
      language,
      confidence: 96,
      step: 4,
      action: "confirm",
      message: "Your confirmation has been received.",
    };
  if (/^(cancel|रद्द|வேண்டாம்|റദ്ദാക്കുക)[.!\s]*$/i.test(message.trim())) {
    sessions.delete(sessionId);
    return {
      sessionId,
      fields: emptyFields(),
      language,
      confidence: 96,
      step: 1,
      action: "cancel",
      message: "Cancelled. Nothing has been registered.",
    };
  }
  if (/^(modify|edit|change)[.!\s]*$/i.test(message.trim())) {
    sessions.set(sessionId, { fields, language, ready: false });
    return {
      sessionId,
      fields,
      language,
      confidence: 96,
      step: 3,
      action: "modify",
      message: "Tell me the corrected details, or edit them below.",
    };
  }
  if (message === "[low-confidence]") {
    sessions.set(sessionId, { fields, language, ready: false });
    return {
      sessionId,
      fields,
      language,
      confidence: 42,
      step: 3,
      message: localGuidance(language, "uncertain"),
    };
  }
  const isIssue =
    /drain|overflow|street.?light|water|pothole|road|garbage|waste|mosquito|पानी|കുപ്പ്|குப்பை/i.test(
      message,
    );
  if (isIssue) {
    fields.description = message;
    if (/drain|overflow/i.test(lower)) {
      fields.category = "Drainage overflow";
      fields.department = "Municipal Sanitation";
      fields.urgency = "Urgent";
      fields.description = "Drainage has been overflowing on the street.";
    } else if (/street.?light/i.test(lower)) {
      fields.category = "Street light";
      fields.department = "Electricity Board";
      fields.urgency = "High";
      fields.description = "The street light is not working.";
    } else if (/water|पानी/i.test(lower)) {
      fields.category = "Water supply";
      fields.department = "Water Supply & Drainage";
      fields.urgency = "High";
      fields.description = "The area has no water supply.";
    } else if (/road|pothole/i.test(lower)) {
      fields.category = "Road damage";
      fields.department = "Roads & PWD";
      fields.urgency = "High";
      fields.description = "Road damage needs inspection and repair.";
    } else if (/garbage|waste|കുപ്പ്|குப்பை/i.test(lower)) {
      fields.category = "Waste collection";
      fields.department = "Municipal Sanitation";
      fields.description = "Waste collection is required in the area.";
    } else {
      fields.category = "Public health";
      fields.department = "Public Health";
      fields.urgency = "High";
      fields.description = "A public health concern needs inspection.";
    }
  }
  const duration = message.match(/\b(\d+)\s*(days?|ദിവസ|दिन|நாள்|weeks?|hours?)/i);
  if (duration)
    fields.duration = `${duration[1]} ${/week/i.test(duration[2] ?? "") ? "weeks" : /hour/i.test(duration[2] ?? "") ? "hours" : "days"}`;
  if (/இரண்டு|two days/i.test(message)) fields.duration = "2 days";
  if (/कल से|yesterday|நேற்று/i.test(message)) fields.duration = "1 day";
  const location = message.match(/(?:at|in|near)\s+([\w\s,.-]+?)(?:\s+(?:for|since)\b|[.!]|$)/i);
  if (location && !/our|my|the (?:ward|street)/i.test(location[1] ?? ""))
    fields.location = (location[1] ?? "").trim();
  if (existing?.fields.category && !isIssue && !duration && message !== "[low-confidence]")
    fields.location = message.trim();
  if (!fields.category) {
    sessions.set(sessionId, { fields, language, ready: false });
    return {
      sessionId,
      fields,
      language,
      confidence: 65,
      step: 2,
      message:
        "Tell me about the problem: drainage, water supply, street lights, roads, waste, or public health.",
    };
  }
  const ready = Boolean(fields.location && fields.duration);
  sessions.set(sessionId, { fields, language, ready });
  return {
    sessionId,
    fields,
    language,
    confidence: 96,
    step: ready ? 4 : 3,
    message: ready
      ? `You are reporting ${fields.category.toLowerCase()} at ${fields.location} for ${fields.duration}. This complaint will be forwarded to ${fields.department}. Shall I register it?`
      : localGuidance(language, fields.location ? "duration" : "location"),
  };
}

export function clearAgentSession(sessionId: string) {
  sessions.delete(sessionId);
}

export async function transcribeAudio(
  audioBlob: Blob,
  language: "auto" | "en" | "ta" | "ml" | "hi" = "auto",
): Promise<{ text: string; simulated: boolean; model?: string }> {
  try {
    const wavBlob = audioBlob.type === "audio/wav" ? audioBlob : await blobToWav16k(audioBlob);
    const result = await apiRequest<{ text: string; model?: string }>(
      `/v1/stt/transcribe?language=${encodeURIComponent(language)}`,
      {
        method: "POST",
        headers: { "Content-Type": "audio/wav" },
        body: wavBlob,
      },
    );
    return {
      text: result.text.trim(),
      simulated: false,
      ...(result.model !== undefined && { model: result.model }),
    };
  } catch (error) {
    if (error instanceof BackendOfflineError) {
      return { text: "", simulated: true };
    }
    throw error;
  }
}

export function speakText(
  text: string,
  language: DetectedLanguage = "English",
  onEnd?: () => void,
): boolean {
  if (!("speechSynthesis" in window)) {
    onEnd?.();
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang =
    language === "Tamil + English"
      ? "ta-IN"
      : language === "Malayalam + English"
        ? "ml-IN"
        : language === "Hindi + English"
          ? "hi-IN"
          : "en-IN";
  utterance.rate = 0.88;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeech() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

export function initialsFor(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function formatTime(timestamp: string) {
  return new Date(timestamp).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function statusStage(status: GrievanceStatus) {
  return status === "Resolved"
    ? 3
    : status === "In Progress" || status === "Assigned to Field Team"
      ? 2
      : status === "Under Review" || status === "Needs More Info"
        ? 1
        : 0;
}
