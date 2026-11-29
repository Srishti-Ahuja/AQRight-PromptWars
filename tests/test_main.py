from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    json = response.json()
    assert json["status"] == "healthy"
    assert "service" in json
    assert "version" in json


def test_root_endpoint():
    response = client.get("/")
    assert response.status_code == 200
    json = response.json()
    assert "AQRight" in json["service"]
    assert json["version"] == "1.0.0"
    assert "documentation" in json
    assert json["endpoints"]["telemetry"].endswith("/telemetry")
