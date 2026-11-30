from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

FIXTURES = Path(__file__).parent / "fixtures"


def make_client(tmp_path, **overrides):
    settings = Settings(database_path=str(tmp_path / "portal.sqlite3"), seed_demo=True, **overrides)
    return TestClient(create_app(settings))


def test_portal_auth_and_three_user_department_isolation(tmp_path):
    with make_client(tmp_path) as client:
        # Register 3 distinct citizens and submit 1 grievance each across 3 departments.
        tokens = []
        created_ids = []
        submissions = [
            ("User One", "u1@janvaani.in", "pass111", "Drainage overflow", "Municipal Sanitation"),
            ("User Two", "u2@janvaani.in", "pass222", "Street light", "Electricity Board"),
            ("User Three", "u3@janvaani.in", "pass333", "Road damage", "Roads & PWD"),
        ]
        for name, identifier, password, category, department in submissions:
            reg = client.post("/v1/auth/register", json={
                "name": name, "identifier": identifier, "password": password, "ward": "Ward 1",
            })
            assert reg.status_code == 201
            token = reg.json()["access_token"]
            headers = {"Authorization": f"Bearer {token}"}
            tokens.append(headers)

            # Explicit confirmation required at API boundary.
            unconfirmed = client.post("/v1/grievances", headers=headers, json={
                "fields": {
                    "category": category, "description": f"{category} issue",
                    "duration": "2 days", "location": "Main Street", "urgency": "High",
                    "department": department,
                },
                "confirmed": False,
            })
            assert unconfirmed.status_code == 422

            created = client.post("/v1/grievances", headers=headers, json={
                "fields": {
                    "category": category, "description": f"{category} issue",
                    "duration": "2 days", "location": "Main Street", "urgency": "High",
                    "department": department,
                },
                "transcript": f"{category} issue on Main Street",
                "translation": f"{category} issue on Main Street",
                "language": "English",
                "confidence": 96,
                "confirmed": True,
            })
            assert created.status_code == 201
            created_ids.append(created.json()["trackingId"])

        # Each citizen sees only their own grievance.
        for headers, tracking_id in zip(tokens, created_ids):
            rows = client.get("/v1/grievances", headers=headers).json()["grievances"]
            assert [g["trackingId"] for g in rows] == [tracking_id]

        # Global Admin sees all 6 seeded + 3 new = 9 grievances.
        admin_login = client.post("/v1/auth/login", json={
            "role": "admin", "department": "All Departments - Admin",
            "identifier": "ADMIN-001", "password": "admin123",
        })
        assert admin_login.status_code == 200
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
        all_rows = client.get("/v1/grievances", headers=admin_headers).json()["grievances"]
        assert len(all_rows) == 9
        assert set(created_ids) <= {g["trackingId"] for g in all_rows}

        # Department Admin sees ONLY its own department's grievances.
        elec_login = client.post("/v1/auth/login", json={
            "role": "admin", "department": "Electricity Board",
            "identifier": "ELC-001", "password": "elc123",
        })
        assert elec_login.status_code == 200
        elec_headers = {"Authorization": f"Bearer {elec_login.json()['access_token']}"}
        elec_rows = client.get("/v1/grievances", headers=elec_headers).json()["grievances"]
        elec_ids = {g["trackingId"] for g in elec_rows}
        assert created_ids[1] in elec_ids
        assert created_ids[0] not in elec_ids
        assert created_ids[2] not in elec_ids
        assert all(g["department"] == "Electricity Board" for g in elec_rows)

        # Department Admin cannot update another department's grievance.
        forbidden = client.post(
            f"/v1/grievances/{created_ids[0]}/status",
            headers=elec_headers,
            json={"status": "In Progress", "remark": "Wrong department"},
        )
        assert forbidden.status_code == 403

        # Department Admin can update its own grievance and citizen sees updated status & audit.
        updated = client.post(
            f"/v1/grievances/{created_ids[1]}/status",
            headers=elec_headers,
            json={"status": "In Progress", "remark": "Line technician dispatched"},
        )
        assert updated.status_code == 200
        assert updated.json()["status"] == "In Progress"
        citizen_view = client.get("/v1/grievances", headers=tokens[1]).json()["grievances"][0]
        assert citizen_view["status"] == "In Progress"
        assert citizen_view["audit"][-1]["remark"] == "Line technician dispatched"


def test_stt_transcribe_uses_local_ggml_model_when_configured(tmp_path, monkeypatch):
    fake_model = tmp_path / "ggml-large-v3-code-switch-q5_0-mixed.bin"
    fake_model.write_bytes(b"ggml")

    monkeypatch.setattr(
        "app.stt.LocalWhisperSTT.transcribe_sync",
        lambda self, audio, language="auto": "drainage overflow on anna nagar street",
    )

    with make_client(tmp_path, stt_model_path=str(fake_model)) as client:
        health = client.get("/health").json()
        assert health["stt_ready"] is True
        assert health["stt_mode"] == "local-ggml"
        assert health["stt_model"] == "ggml-large-v3-code-switch-q5_0-mixed.bin"

        wav_bytes = (FIXTURES / "synthetic-grievance.wav").read_bytes()
        resp = client.post(
            "/v1/stt/transcribe?language=auto",
            headers={"Content-Type": "audio/wav"},
            content=wav_bytes,
        )
        assert resp.status_code == 200
        assert resp.json()["text"] == "drainage overflow on anna nagar street"
        assert resp.json()["model"] == "ggml-large-v3-code-switch-q5_0-mixed.bin"
