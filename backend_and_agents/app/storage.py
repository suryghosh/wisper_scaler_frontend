"""SQLite prototype storage with atomic filing, compare-and-swap updates, and portal user/grievance stores."""
import hashlib
import json
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import HTTPException

from app.models import (
    LoginRequest,
    PortalCreateGrievanceRequest,
    PortalStatusUpdateRequest,
    RegisterUserRequest,
    Session,
    StatusRequest,
)
from app.templates import DEPARTMENTS, VERSION, missing_fields, normalize


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def password_hash(password: str) -> str:
    return hashlib.sha256(f"janvaani-salt:{password}".encode("utf-8")).hexdigest()


TRANSITIONS = {
    "registered": {"assigned"}, "assigned": {"in_progress"},
    "in_progress": {"resolved"}, "resolved": {"closed", "reopened"},
    "closed": {"reopened"}, "reopened": {"assigned", "in_progress"},
}

PORTAL_DEPARTMENTS = [
    "All Departments - Admin",
    "Municipal Sanitation",
    "Water Supply & Drainage",
    "Roads & PWD",
    "Electricity Board",
    "Public Health",
]


def _seed_users() -> list[tuple[str, str, str, str, str, str | None, str | None, str]]:
    created = "2026-11-01T08:00:00Z"
    return [
        ("CIT-001", "citizen", "meera@citizen.demo", "Meera Krishnan", password_hash("citizen123"), None, "Anna Nagar, Chennai", created),
        ("CIT-002", "citizen", "arun@citizen.demo", "Arun Nair", password_hash("citizen123"), None, "Ward 12, Kochi", created),
        ("CIT-003", "citizen", "rohan@citizen.demo", "Rohan Sharma", password_hash("citizen123"), None, "Sector 4, Gurugram", created),
        ("ADM-ALL-01", "admin", "ADMIN-001", "Ananya Sharma", password_hash("admin123"), "All Departments - Admin", None, created),
        ("ADM-SAN-01", "admin", "SAN-001", "Kavitha Nair", password_hash("san123"), "Municipal Sanitation", None, created),
        ("ADM-WSD-01", "admin", "WSD-001", "Rajesh Verma", password_hash("wsd123"), "Water Supply & Drainage", None, created),
        ("ADM-PWD-01", "admin", "PWD-001", "Suresh Babu", password_hash("pwd123"), "Roads & PWD", None, created),
        ("ADM-ELC-01", "admin", "ELC-001", "Priya Menon", password_hash("elc123"), "Electricity Board", None, created),
        ("ADM-PHL-01", "admin", "PHL-001", "Dr. Arjun Rao", password_hash("phl123"), "Public Health", None, created),
    ]


def _seed_portal_grievances() -> list[dict]:
    rows = [
        {
            "trackingId": "CIV-2026-4821",
            "citizenId": "CIT-001",
            "citizenName": "Meera Krishnan",
            "category": "Drainage overflow",
            "description": "Drainage has been overflowing on the street for two days.",
            "duration": "2 days",
            "location": "Anna Nagar, Chennai",
            "urgency": "Urgent",
            "department": "Municipal Sanitation",
            "transcript": "எங்க streetல இரண்டு நாளா drainage overflow ஆகுது.",
            "translation": "Drainage has been overflowing on our street for two days.",
            "language": "Tamil + English",
            "confidence": 96,
            "status": "In Progress",
            "submittedAt": "2026-11-29T08:30:00Z",
            "updatedAt": "2026-11-29T10:00:00Z",
            "assignedOfficerId": "SAN-001",
        },
        {
            "trackingId": "CIV-2026-4818",
            "citizenId": "CIT-002",
            "citizenName": "Arun Nair",
            "category": "Street light",
            "description": "Street lights are not working in the ward.",
            "duration": "3 days",
            "location": "Ward 12, Kochi",
            "urgency": "High",
            "department": "Electricity Board",
            "transcript": "ഞങ്ങളുടെ wardil 3 ദിവസമായി street light work ചെയ്യുന്നില്ല.",
            "translation": "The street light in our ward has not been working for three days.",
            "language": "Malayalam + English",
            "confidence": 94,
            "status": "Under Review",
            "submittedAt": "2026-11-28T10:15:00Z",
            "updatedAt": "2026-11-29T10:00:00Z",
            "assignedOfficerId": "ELC-001",
        },
        {
            "trackingId": "CIV-2026-4815",
            "citizenId": "CIT-003",
            "citizenName": "Rohan Sharma",
            "category": "Water supply",
            "description": "No water supply in Sector 4 since yesterday.",
            "duration": "1 day",
            "location": "Sector 4, Gurugram",
            "urgency": "High",
            "department": "Water Supply & Drainage",
            "transcript": "हमारे sector 4 में कल से water supply नहीं आ रही है.",
            "translation": "There has been no water supply in our Sector 4 since yesterday.",
            "language": "Hindi + English",
            "confidence": 98,
            "status": "Registered",
            "submittedAt": "2026-11-28T07:45:00Z",
            "updatedAt": "2026-11-28T07:45:00Z",
        },
        {
            "trackingId": "CIV-2026-4809",
            "citizenId": "CIT-001",
            "citizenName": "Meera Krishnan",
            "category": "Road damage",
            "description": "Large pothole at the bus stop creates a safety hazard.",
            "duration": "1 week",
            "location": "T. Nagar, Chennai",
            "urgency": "High",
            "department": "Roads & PWD",
            "transcript": "எங்க bus stop பக்கத்துல பெரிய pothole இருக்கு, ஒரு வாரமா repair பண்ணல.",
            "translation": "There is a large pothole near our bus stop that has not been repaired for a week.",
            "language": "Tamil + English",
            "confidence": 93,
            "status": "Resolved",
            "submittedAt": "2026-11-26T09:00:00Z",
            "updatedAt": "2026-11-29T10:00:00Z",
            "assignedOfficerId": "PWD-001",
        },
        {
            "trackingId": "CIV-2026-4804",
            "citizenId": "CIT-002",
            "citizenName": "Arun Nair",
            "category": "Waste collection",
            "description": "Garbage has not been collected from the market.",
            "duration": "4 days",
            "location": "Palayam Market, Thiruvananthapuram",
            "urgency": "Normal",
            "department": "Municipal Sanitation",
            "transcript": "marketil 4 ദിവസമായി garbage collect ചെയ്യുന്നില്ല.",
            "translation": "Garbage has not been collected from the market for four days.",
            "language": "Malayalam + English",
            "confidence": 95,
            "status": "Assigned to Field Team",
            "submittedAt": "2026-11-25T06:20:00Z",
            "updatedAt": "2026-11-29T10:00:00Z",
            "assignedOfficerId": "SAN-001",
        },
        {
            "trackingId": "CIV-2026-4798",
            "citizenId": "CIT-003",
            "citizenName": "Rohan Sharma",
            "category": "Public health",
            "description": "Mosquito breeding in stagnant water near the park.",
            "duration": "5 days",
            "location": "Lajpat Nagar, New Delhi",
            "urgency": "Urgent",
            "department": "Public Health",
            "transcript": "हमारे park के पास 5 दिन से पानी जमा है और mosquitoes बहुत हैं।",
            "translation": "Water has been stagnant near our park for five days and there are many mosquitoes.",
            "language": "Hindi + English",
            "confidence": 91,
            "status": "Resolved",
            "submittedAt": "2026-11-24T11:30:00Z",
            "updatedAt": "2026-11-29T10:00:00Z",
            "assignedOfficerId": "PHL-001",
        },
    ]
    result = []
    for row in rows:
        audit = [
            {
                "status": "Registered",
                "remark": "Grievance registered and routed to the department.",
                "officerName": "JanVaani Assistant",
                "timestamp": row["submittedAt"],
            }
        ]
        if row["status"] != "Registered":
            audit.append({
                "status": row["status"],
                "remark": (
                    "Issue resolved and verified on site"
                    if row["status"] == "Resolved"
                    else "Field crew dispatched for inspection"
                    if row["status"] == "In Progress"
                    else "Complaint received. Department review is underway."
                ),
                "officerName": "Department Officer",
                **({"officerId": row["assignedOfficerId"]} if "assignedOfficerId" in row else {}),
                "timestamp": "2026-11-29T10:00:00Z",
            })
        result.append({**row, "verified": row["status"] == "Resolved", "audit": audit})
    return result


class Store:
    def __init__(self, path: str):
        self.path = path
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as conn:
            conn.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY, token_hash TEXT NOT NULL,
                    revision INTEGER NOT NULL, body TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS grievances (
                    tracking_id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL UNIQUE REFERENCES sessions(id),
                    body TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    role TEXT NOT NULL,
                    identifier TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    name TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    department TEXT,
                    ward TEXT,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS auth_sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL REFERENCES users(id),
                    role TEXT NOT NULL,
                    expires_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS portal_grievances (
                    tracking_id TEXT PRIMARY KEY,
                    citizen_id TEXT,
                    department TEXT NOT NULL,
                    status TEXT NOT NULL,
                    submitted_at TEXT NOT NULL,
                    body TEXT NOT NULL
                );
            """)
            for row in _seed_users():
                conn.execute(
                    "INSERT OR IGNORE INTO users (id, role, identifier, name, password_hash, department, ward, created_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    row,
                )

    @contextmanager
    def connect(self):
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def seed_portal_grievances(self):
        with self.connect() as conn:
            count = conn.execute("SELECT COUNT(*) FROM portal_grievances").fetchone()[0]
            if count == 0:
                for row in _seed_portal_grievances():
                    conn.execute(
                        "INSERT INTO portal_grievances (tracking_id, citizen_id, department, status, submitted_at, body) "
                        "VALUES (?, ?, ?, ?, ?, ?)",
                        (
                            row["trackingId"],
                            row.get("citizenId"),
                            row["department"],
                            row["status"],
                            row["submittedAt"],
                            json.dumps(row, ensure_ascii=False),
                        ),
                    )

    @staticmethod
    def _public_user(row) -> dict:
        if row["role"] == "citizen":
            return {
                "id": row["id"],
                "role": "citizen",
                "identifier": row["identifier"],
                "name": row["name"],
                "ward": row["ward"] or "",
            }
        return {
            "id": row["id"],
            "role": "admin",
            "officerId": row["identifier"],
            "name": row["name"],
            "department": row["department"] or PORTAL_DEPARTMENTS[0],
        }

    def _issue_auth_token(self, conn, user_id: str, role: str) -> str:
        token = secrets.token_urlsafe(32)
        expires = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
        conn.execute(
            "INSERT INTO auth_sessions (token_hash, user_id, role, expires_at) VALUES (?, ?, ?, ?)",
            (token_hash(token), user_id, role, expires),
        )
        return token

    def register_citizen(self, request: RegisterUserRequest) -> tuple[dict, str]:
        with self.connect() as conn:
            existing = conn.execute(
                "SELECT id FROM users WHERE identifier = ? COLLATE NOCASE", (request.identifier,)
            ).fetchone()
            if existing:
                raise HTTPException(409, "An account with this email or phone already exists.")
            rows = conn.execute("SELECT id FROM users WHERE role = 'citizen'").fetchall()
            next_num = max([3, *(int(r["id"].split("-")[-1]) for r in rows if r["id"].split("-")[-1].isdigit())]) + 1
            user_id = f"CIT-{next_num:03d}"
            created_at = now()
            conn.execute(
                "INSERT INTO users (id, role, identifier, name, password_hash, department, ward, created_at) "
                "VALUES (?, 'citizen', ?, ?, ?, NULL, ?, ?)",
                (user_id, request.identifier, request.name, password_hash(request.password), request.ward.strip(), created_at),
            )
            user = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            token = self._issue_auth_token(conn, user_id, "citizen")
            return self._public_user(user), token

    def login_user(self, request: LoginRequest) -> tuple[dict, str]:
        with self.connect() as conn:
            if request.role == "admin":
                if not request.department:
                    raise HTTPException(422, "Department is required for admin login.")
                row = conn.execute(
                    "SELECT * FROM users WHERE role = 'admin' AND department = ? AND identifier = ? COLLATE NOCASE",
                    (request.department, request.identifier),
                ).fetchone()
                err_msg = "Invalid officer ID, password, or department."
            else:
                row = conn.execute(
                    "SELECT * FROM users WHERE role = 'citizen' AND identifier = ? COLLATE NOCASE",
                    (request.identifier,),
                ).fetchone()
                err_msg = "Invalid email/phone or password."

            if row is None or not secrets.compare_digest(row["password_hash"], password_hash(request.password)):
                raise HTTPException(401, err_msg)
            token = self._issue_auth_token(conn, row["id"], row["role"])
            return self._public_user(row), token

    def authenticate_user(self, token: str) -> dict:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT u.*, s.expires_at FROM auth_sessions s JOIN users u ON s.user_id = u.id WHERE s.token_hash = ?",
                (token_hash(token),),
            ).fetchone()
            if row is None:
                raise HTTPException(401, "Invalid or missing authentication token")
            if datetime.fromisoformat(row["expires_at"]) <= datetime.now(timezone.utc):
                conn.execute("DELETE FROM auth_sessions WHERE token_hash = ?", (token_hash(token),))
                raise HTTPException(401, "Authentication token expired")
            return self._public_user(row)

    def logout_user(self, token: str):
        with self.connect() as conn:
            conn.execute("DELETE FROM auth_sessions WHERE token_hash = ?", (token_hash(token),))

    def list_portal_grievances(self, user: dict) -> list[dict]:
        with self.connect() as conn:
            if user["role"] == "citizen":
                rows = conn.execute(
                    "SELECT body FROM portal_grievances WHERE citizen_id = ? ORDER BY submitted_at DESC",
                    (user["id"],),
                ).fetchall()
            elif user["department"] == PORTAL_DEPARTMENTS[0]:
                rows = conn.execute(
                    "SELECT body FROM portal_grievances ORDER BY submitted_at DESC"
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT body FROM portal_grievances WHERE department = ? ORDER BY submitted_at DESC",
                    (user["department"],),
                ).fetchall()
            return [json.loads(r["body"]) for r in rows]

    def get_portal_grievance(self, tracking_id: str, user: dict) -> dict | None:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT body FROM portal_grievances WHERE tracking_id = ? COLLATE NOCASE",
                (tracking_id.strip(),),
            ).fetchone()
            if row is None:
                return None
            grievance = json.loads(row["body"])
            if user["role"] == "citizen" and grievance.get("citizenId") != user["id"]:
                raise HTTPException(404, "Session or grievance not found")
            if (
                user["role"] == "admin"
                and user["department"] != PORTAL_DEPARTMENTS[0]
                and grievance.get("department") != user["department"]
            ):
                raise HTTPException(403, "Access denied for another department's grievance")
            return grievance

    def create_portal_grievance(self, user: dict, request: PortalCreateGrievanceRequest) -> dict:
        if user["role"] != "citizen":
            raise HTTPException(403, "Only signed-in citizens can submit grievances")
        with self.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            rows = conn.execute("SELECT tracking_id FROM portal_grievances").fetchall()
            max_num = max(
                [
                    4821,
                    *(
                        int(r["tracking_id"].split("-")[-1])
                        for r in rows
                        if r["tracking_id"].startswith("CIV-") and r["tracking_id"].split("-")[-1].isdigit()
                    ),
                ]
            )
            tracking_id = f"CIV-2026-{max_num + 1}"
            submitted_at = now()
            grievance = {
                **request.fields.model_dump(),
                "trackingId": tracking_id,
                "citizenId": user["id"],
                "citizenName": user["name"],
                "transcript": request.transcript,
                "translation": request.translation,
                "language": request.language,
                "confidence": request.confidence,
                "submittedAt": submitted_at,
                "updatedAt": submitted_at,
                "status": "Registered",
                "verified": False,
                "audit": [
                    {
                        "status": "Registered",
                        "remark": "Confirmed by citizen. Routed to the department via backend API.",
                        "officerName": "JanVaani Assistant",
                        "timestamp": submitted_at,
                    }
                ],
            }
            conn.execute(
                "INSERT INTO portal_grievances (tracking_id, citizen_id, department, status, submitted_at, body) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (
                    tracking_id,
                    user["id"],
                    grievance["department"],
                    grievance["status"],
                    submitted_at,
                    json.dumps(grievance, ensure_ascii=False),
                ),
            )
            return grievance

    def update_portal_grievance_status(
        self, tracking_id: str, update: PortalStatusUpdateRequest, admin_user: dict | None = None
    ) -> dict:
        with self.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT body FROM portal_grievances WHERE tracking_id = ?", (tracking_id,)
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Grievance not found")
            grievance = json.loads(row["body"])
            if (
                admin_user is not None
                and admin_user["department"] != PORTAL_DEPARTMENTS[0]
                and grievance["department"] != admin_user["department"]
            ):
                raise HTTPException(403, "Cannot update grievances belonging to another department")
            timestamp = now()
            officer_name = (
                admin_user["name"]
                if admin_user is not None
                else (update.officerName or "Department Officer")
            )
            officer_id = admin_user["officerId"] if admin_user is not None else None
            grievance["status"] = update.status
            grievance["verified"] = update.status == "Resolved"
            grievance["updatedAt"] = timestamp
            if officer_id:
                grievance["assignedOfficerId"] = officer_id
            grievance["audit"].append({
                "status": update.status,
                "remark": update.remark,
                "officerName": officer_name,
                **({"officerId": officer_id} if officer_id else {}),
                "timestamp": timestamp,
            })
            conn.execute(
                "UPDATE portal_grievances SET status = ?, body = ? WHERE tracking_id = ?",
                (update.status, json.dumps(grievance, ensure_ascii=False), tracking_id),
            )
            return grievance

    def create(self, language: str) -> tuple[Session, str]:
        token = secrets.token_urlsafe(32)
        session = Session(id=secrets.token_hex(16), token_hash=token_hash(token), language=language,
                          created_at=now(), expires_at=(datetime.now(timezone.utc) + timedelta(days=7)).isoformat())
        with self.connect() as conn:
            conn.execute("INSERT INTO sessions VALUES (?, ?, ?, ?)",
                         (session.id, session.token_hash, session.revision, session.model_dump_json()))
        return session, token

    @staticmethod
    def authorize(row, token: str) -> Session:
        if row is None or not secrets.compare_digest(row["token_hash"], token_hash(token)):
            raise HTTPException(404, "Session or grievance not found")
        session = Session.model_validate_json(row["body"])
        if datetime.fromisoformat(session.expires_at) <= datetime.now(timezone.utc):
            raise HTTPException(401, "Access token expired")
        return session

    def get(self, session_id: str, token: str) -> Session:
        with self.connect() as conn:
            row = conn.execute("SELECT * FROM sessions WHERE id=?", (session_id,)).fetchone()
            return self.authorize(row, token)

    @staticmethod
    def check_editable(session: Session, revision: int):
        if session.state in {"submitted", "cancelled"}:
            raise HTTPException(409, "This session cannot be edited")
        if revision != session.revision:
            raise HTTPException(409, "Stale revision; fetch the session again before changing it")

    def save(self, session: Session, previous_revision: int):
        with self.connect() as conn:
            result = conn.execute("UPDATE sessions SET revision=?, body=? WHERE id=? AND revision=?",
                                  (session.revision, session.model_dump_json(), session.id, previous_revision))
            if result.rowcount != 1:
                raise HTTPException(409, "Session changed during this request; fetch it again")

    def submit(self, session_id: str, token: str, revision: int) -> dict:
        with self.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT * FROM sessions WHERE id=?", (session_id,)).fetchone()
            session = self.authorize(row, token)
            # A session is the idempotency boundary: retrying never creates a second complaint.
            if session.state == "submitted":
                return json.loads(conn.execute("SELECT body FROM grievances WHERE session_id=?",
                                               (session_id,)).fetchone()["body"])
            self.check_editable(session, revision)
            session.draft = normalize(session.draft)
            missing = missing_fields(session.draft)
            if missing:
                raise HTTPException(422, {"message": "Required fields are missing", "fields": missing})
            if session.state != "ready":
                raise HTTPException(409, "Draft must be ready for confirmation")
            tracking_id = "SIM-" + secrets.token_hex(10).upper()
            timestamp = now()
            grievance = dict(
                tracking_id=tracking_id, simulated=True, status="registered", version=1,
                template_version=VERSION, submitted_revision=session.revision,
                department=DEPARTMENTS[session.draft.category], draft=session.draft.model_dump(),
                created_at=timestamp, updated_at=timestamp,
                consent={"confirmed": True, "consent_to_store": True, "at": timestamp},
                history=[dict(status="registered", at=timestamp, actor="citizen",
                              note="Registered in the prototype database only", resolution_evidence=None)],
            )
            conn.execute("INSERT INTO grievances VALUES (?, ?, ?)",
                         (tracking_id, session.id, json.dumps(grievance, ensure_ascii=False)))
            session.state = "submitted"
            session.tracking_id = tracking_id
            session.revision += 1
            conn.execute("UPDATE sessions SET revision=?, body=? WHERE id=?",
                         (session.revision, session.model_dump_json(), session.id))
            return grievance

    def grievance(self, tracking_id: str, token: str) -> dict:
        with self.connect() as conn:
            row = conn.execute("SELECT * FROM grievances WHERE tracking_id=?", (tracking_id,)).fetchone()
            if not row:
                raise HTTPException(404, "Session or grievance not found")
            owner = conn.execute("SELECT * FROM sessions WHERE id=?", (row["session_id"],)).fetchone()
            self.authorize(owner, token)
            return json.loads(row["body"])

    def status_update(self, tracking_id: str, update: StatusRequest) -> dict:
        with self.connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT body FROM grievances WHERE tracking_id=?", (tracking_id,)).fetchone()
            if not row:
                raise HTTPException(404, "Grievance not found")
            grievance = json.loads(row["body"])
            if update.expected_version != grievance["version"]:
                raise HTTPException(409, "Stale grievance version")
            if update.status not in TRANSITIONS[grievance["status"]]:
                raise HTTPException(409, "Invalid status transition")
            if update.status in {"resolved", "closed"} and not update.resolution_evidence:
                raise HTTPException(422, "Resolution or closure requires an evidence note")
            timestamp = now()
            grievance["status"] = update.status
            grievance["updated_at"] = timestamp
            grievance["version"] += 1
            grievance["history"].append(dict(status=update.status, note=update.note,
                                             resolution_evidence=update.resolution_evidence,
                                             at=timestamp, actor="demo_operator"))
            conn.execute("UPDATE grievances SET body=? WHERE tracking_id=?",
                         (json.dumps(grievance, ensure_ascii=False), tracking_id))
            return grievance
