import { beforeEach, describe, expect, it } from "vitest";
import { encodeWav16k, encodeWav16kBuffer } from "@/lib/wav";
import {
  clearAgentSession,
  createGrievance,
  demoPresets,
  detectLanguage,
  getCitizenUser,
  getDepartmentOfficer,
  getGrievanceById,
  getGrievances,
  loginCitizen,
  loginDepartmentOfficer,
  logoutCitizen,
  logoutDepartmentOfficer,
  registerCitizen,
  sendAgentTurn,
  subscribeAuth,
  subscribeGrievances,
  updateGrievanceStatus,
  type CreateGrievancePayload,
} from "@/services/civicApi";

const payload: CreateGrievancePayload = {
  fields: {
    category: "Drainage overflow",
    description: "Drainage overflowing",
    location: "Anna Nagar, Chennai",
    duration: "2 days",
    urgency: "Urgent",
    department: "Municipal Sanitation",
  },
  transcript: "எங்க streetல இரண்டு நாளா drainage overflow ஆகுது.",
  translation: "Drainage overflowing for two days.",
  language: "Tamil + English",
  confidence: 96,
  confirmed: true,
};
beforeEach(() => {
  window.localStorage.clear();
  clearAgentSession("test");
});
describe("JanVaani prototype rules", () => {
  it("starts with zero complaints while keeping user and admin accounts intact", () => {
    expect(getGrievances()).toHaveLength(0);
    const citizen = loginCitizen("meera@citizen.demo", "citizen123");
    expect(citizen.id).toBe("CIT-001");
    const admin = loginDepartmentOfficer("All Departments - Admin", "ADMIN-001", "admin123");
    expect(admin.officerId).toBe("ADMIN-001");
  });
  it("strictly blocks registration without explicit confirmation", () => {
    expect(() => createGrievance({ ...payload, confirmed: false })).toThrow(
      "Explicit citizen confirmation",
    );
    expect(getGrievances()).toHaveLength(0);
  });
  it("requires complete location and duration before registration", () => {
    expect(() =>
      createGrievance({ ...payload, fields: { ...payload.fields, location: "" } }),
    ).toThrow("Complete the grievance details");
    expect(() =>
      createGrievance({ ...payload, fields: { ...payload.fields, duration: "" } }),
    ).toThrow("Complete the grievance details");
  });
  it("routes the Tamil drainage sample to sanitation and collects missing street information", () => {
    const turn = sendAgentTurn("test", demoPresets[0]?.text ?? "");
    expect(turn.fields.department).toBe("Municipal Sanitation");
    expect(turn.fields.duration).toBe("2 days");
    expect(turn.fields.location).toBe("");
    expect(turn.step).toBe(3);
    const details = sendAgentTurn("test", "Anna Nagar, Chennai");
    expect(details.fields.category).toBe("Drainage overflow");
    expect(details.fields.location).toBe("Anna Nagar, Chennai");
    expect(details.step).toBe(4);
    expect(getGrievances()).toHaveLength(0);
  });
  it("routes Malayalam street lights to Electricity Board", () => {
    const turn = sendAgentTurn("test", demoPresets[1]?.text ?? "");
    expect(turn.fields.department).toBe("Electricity Board");
    expect(turn.fields.duration).toBe("3 days");
    expect(turn.language).toBe("Malayalam + English");
  });
  it("routes Hindi water supply to Water Supply & Drainage", () => {
    const turn = sendAgentTurn("test", demoPresets[2]?.text ?? "");
    expect(turn.fields.department).toBe("Water Supply & Drainage");
    expect(turn.fields.duration).toBe("1 day");
    expect(turn.language).toBe("Hindi + English");
  });
  it("asks for clarification without inventing a location on low-confidence audio", () => {
    const turn = sendAgentTurn("test", "[low-confidence]");
    expect(turn.confidence).toBe(42);
    expect(turn.fields.location).toBe("");
    expect(turn.message).toBe("I couldn't clearly hear the street name. Could you repeat that?");
    expect(turn.step).toBe(3);
  });
  it("auto-detects native scripts without a manual language selection", () => {
    expect(detectLanguage("எங்க streetல")).toBe("Tamil + English");
    expect(detectLanguage("ഞങ്ങളുടെ wardil")).toBe("Malayalam + English");
    expect(detectLanguage("हमारे sector 4")).toBe("Hindi + English");
  });
  it("generates unique tracking IDs and puts new confirmed reports at the top", () => {
    const first = createGrievance(payload);
    const second = createGrievance(payload);
    expect(first.trackingId).toBe("CIV-2026-4822");
    expect(second.trackingId).toBe("CIV-2026-4823");
    expect(getGrievances()[0]?.trackingId).toBe(second.trackingId);
    expect(getGrievanceById(first.trackingId)?.status).toBe("Registered");
  });
  it("preserves chronological officer audit entries and syncs citizen status reads", () => {
    const created = createGrievance(payload);
    updateGrievanceStatus(created.trackingId, {
      status: "Resolved",
      remark: "Issue resolved and verified on site",
      officerName: "Ananya Sharma",
    });
    const updated = getGrievanceById(created.trackingId);
    expect(updated?.status).toBe("Resolved");
    expect(updated?.verified).toBe(true);
    expect(updated?.audit).toHaveLength(2);
    expect(updated?.audit.at(-1)?.officerName).toBe("Ananya Sharma");
    expect(updated?.audit.at(-1)?.remark).toBe("Issue resolved and verified on site");
  });
  it("notifies same-tab subscribers and other-tab storage subscribers", () => {
    let notifications = 0;
    const unsubscribe = subscribeGrievances(() => {
      notifications += 1;
    });
    createGrievance(payload);
    expect(notifications).toBe(1);
    window.dispatchEvent(new StorageEvent("storage", { key: "janvaani-grievances-v2" }));
    expect(notifications).toBe(2);
    unsubscribe();
    createGrievance(payload);
    expect(notifications).toBe(2);
  });
  it("scopes department queries while admin can read all reports", () => {
    createGrievance(payload);
    createGrievance({
      ...payload,
      fields: {
        ...payload.fields,
        category: "Street light",
        department: "Electricity Board",
      },
    });
    const officer = loginDepartmentOfficer("Electricity Board", "ELC-001", "elc123");
    expect(officer.name).toBe("Priya Menon");
    expect(getGrievances({ department: officer.department })).toHaveLength(1);
    expect(getGrievances({ department: "All Departments - Admin" })).toHaveLength(2);
  });
  it("validates department admin credentials per department in the database", () => {
    expect(() => loginDepartmentOfficer("Electricity Board", "SAN-001", "san123")).toThrow(
      "Invalid officer ID, password, or department",
    );
    expect(() => loginDepartmentOfficer("Electricity Board", "ELC-001", "wrong")).toThrow(
      "Invalid officer ID, password, or department",
    );
    const admin = loginDepartmentOfficer("Municipal Sanitation", "SAN-001", "san123");
    expect(admin.department).toBe("Municipal Sanitation");
    expect(getDepartmentOfficer()?.officerId).toBe("SAN-001");
    logoutDepartmentOfficer();
    expect(getDepartmentOfficer()).toBeNull();
  });
  it("registers and authenticates citizens and scopes grievances to the logged-in user", () => {
    let authEvents = 0;
    const unsubscribe = subscribeAuth(() => {
      authEvents += 1;
    });
    const created = registerCitizen({
      name: "Deepa R",
      identifier: "deepa@example.com",
      password: "secret",
      ward: "Velachery, Chennai",
    });
    expect(created.id).toBe("CIT-004");
    expect(getCitizenUser()?.name).toBe("Deepa R");
    expect(() =>
      registerCitizen({
        name: "Deepa Duplicate",
        identifier: "deepa@example.com",
        password: "secret",
      }),
    ).toThrow("already exists");

    const grievance = createGrievance(payload);
    expect(grievance.citizenId).toBe("CIT-004");
    expect(grievance.citizenName).toBe("Deepa R");
    expect(getGrievances({ citizenId: "CIT-004" })).toHaveLength(1);
    expect(getGrievances({ citizenId: "CIT-001" })).toHaveLength(0);

    const officer = loginDepartmentOfficer("Municipal Sanitation", "SAN-001", "san123");
    updateGrievanceStatus(grievance.trackingId, {
      status: "In Progress",
      remark: "Sanitation crew assigned",
      officerName: officer.name,
      officerId: officer.officerId,
    });
    const updated = getGrievanceById(grievance.trackingId);
    expect(updated?.status).toBe("In Progress");
    expect(updated?.assignedOfficerId).toBe("SAN-001");
    expect(updated?.audit.at(-1)?.officerId).toBe("SAN-001");

    logoutCitizen();
    expect(getCitizenUser()).toBeNull();
    const signedBackIn = loginCitizen("deepa@example.com", "secret");
    expect(signedBackIn.id).toBe("CIT-004");
    expect(authEvents).toBeGreaterThanOrEqual(4);
    unsubscribe();
  });
  it("syncs 3 users' complaints so admin sees all and each department sees only its own", () => {
    const u1 = registerCitizen({ name: "User One", identifier: "u1@test.in", password: "pass1" });
    const c1 = createGrievance({
      ...payload,
      fields: {
        ...payload.fields,
        category: "Drainage overflow",
        department: "Municipal Sanitation",
      },
    });
    logoutCitizen();

    const u2 = registerCitizen({ name: "User Two", identifier: "u2@test.in", password: "pass2" });
    const c2 = createGrievance({
      ...payload,
      fields: {
        ...payload.fields,
        category: "Street light",
        department: "Electricity Board",
      },
    });
    logoutCitizen();

    const u3 = registerCitizen({ name: "User Three", identifier: "u3@test.in", password: "pass3" });
    const c3 = createGrievance({
      ...payload,
      fields: {
        ...payload.fields,
        category: "Road damage",
        department: "Roads & PWD",
      },
    });
    logoutCitizen();

    expect(getGrievances({ citizenId: u1.id }).map((g) => g.trackingId)).toEqual([c1.trackingId]);
    expect(getGrievances({ citizenId: u2.id }).map((g) => g.trackingId)).toEqual([c2.trackingId]);
    expect(getGrievances({ citizenId: u3.id }).map((g) => g.trackingId)).toEqual([c3.trackingId]);

    const admin = loginDepartmentOfficer("All Departments - Admin", "ADMIN-001", "admin123");
    const adminIds = getGrievances({ department: admin.department }).map((g) => g.trackingId);
    expect(adminIds).toEqual(expect.arrayContaining([c1.trackingId, c2.trackingId, c3.trackingId]));
    expect(adminIds).toHaveLength(3);

    const elec = loginDepartmentOfficer("Electricity Board", "ELC-001", "elc123");
    const elecIds = getGrievances({ department: elec.department }).map((g) => g.trackingId);
    expect(elecIds).toContain(c2.trackingId);
    expect(elecIds).not.toContain(c1.trackingId);
    expect(elecIds).not.toContain(c3.trackingId);

    const roads = loginDepartmentOfficer("Roads & PWD", "PWD-001", "pwd123");
    const roadsIds = getGrievances({ department: roads.department }).map((g) => g.trackingId);
    expect(roadsIds).toContain(c3.trackingId);
    expect(roadsIds).not.toContain(c1.trackingId);
    expect(roadsIds).not.toContain(c2.trackingId);
  });
  it("migrates legacy grievance records missing citizenId and clears legacy pre-DB sessions", () => {
    const legacyRow = {
      ...payload.fields,
      trackingId: "CIV-2026-4821",
      transcript: payload.transcript,
      translation: payload.translation,
      language: payload.language,
      confidence: 96,
      status: "In Progress",
      submittedAt: "2026-11-29T08:30:00Z",
      audit: [],
      verified: false,
    };
    window.localStorage.setItem("janvaani-grievances-v2", JSON.stringify([legacyRow]));
    window.localStorage.setItem(
      "janvaani-officer-v1",
      JSON.stringify({ officerId: "DEMO-001", name: "Ananya Sharma", department: "Roads & PWD" }),
    );
    expect(getGrievances({ citizenId: "CIT-001" })).toHaveLength(1);
    expect(getDepartmentOfficer()).toBeNull();
  });
  it("encodes 16 kHz mono 16-bit PCM WAV headers compatible with backend STT", () => {
    const samples = new Float32Array([0, 0.5, -0.5, 0]);
    const wav = encodeWav16k(samples);
    const buffer = encodeWav16kBuffer(samples);
    const view = new DataView(buffer);
    const ascii = (offset: number, len: number) =>
      String.fromCharCode(...new Uint8Array(view.buffer, offset, len));
    expect(wav.type).toBe("audio/wav");
    expect(ascii(0, 4)).toBe("RIFF");
    expect(ascii(8, 4)).toBe("WAVE");
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(8);
  });
});
