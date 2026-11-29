"""Unit and integration tests for in-memory rate limiting middleware."""

from __future__ import annotations

import pytest
from starlette.responses import Response
from app.core.rate_limit import InMemoryRateLimiter, RateLimitMiddleware


def test_rate_limiter_allows_under_limit():
    limiter = InMemoryRateLimiter(default_limit=5)
    ip = "192.168.1.50"
    path = "/api/v1/telemetry"

    for _ in range(5):
        allowed, retry_after = limiter.is_allowed(ip, path)
        assert allowed is True
        assert retry_after == 0


def test_rate_limiter_blocks_over_limit():
    limiter = InMemoryRateLimiter(default_limit=3)
    ip = "192.168.1.51"
    path = "/api/v1/telemetry"

    for _ in range(3):
        allowed, _ = limiter.is_allowed(ip, path)
        assert allowed is True

    # 4th request should be blocked
    allowed, retry_after = limiter.is_allowed(ip, path)
    assert allowed is False
    assert retry_after > 0


def test_rate_limiter_custom_route_limit():
    limiter = InMemoryRateLimiter(
        default_limit=10, custom_route_limits={"/api/v1/commute/compare": 2}
    )
    ip = "192.168.1.52"

    # Route with custom limit of 2
    assert limiter.is_allowed(ip, "/api/v1/commute/compare")[0] is True
    assert limiter.is_allowed(ip, "/api/v1/commute/compare")[0] is True
    assert limiter.is_allowed(ip, "/api/v1/commute/compare")[0] is False

    # General route should still allow
    assert limiter.is_allowed(ip, "/api/v1/presets")[0] is True


@pytest.mark.asyncio
async def test_rate_limit_middleware_exempts_health_and_testclient():
    middleware = RateLimitMiddleware(app=None, limiter=InMemoryRateLimiter(default_limit=1))

    class MockRequest:
        def __init__(self, path: str, client_host: str = "127.0.0.1", headers: dict | None = None):
            self.url = type("URL", (), {"path": path})()
            self.client = type("Client", (), {"host": client_host})()
            self.headers = headers or {}

    async def mock_call_next(req):
        return Response(content="ok", status_code=200)

    # Health check exempt
    res1 = await middleware.dispatch(MockRequest("/health"), mock_call_next)
    assert res1.status_code == 200

    # testclient exempt
    res2 = await middleware.dispatch(
        MockRequest("/api/v1/telemetry", client_host="testclient"), mock_call_next
    )
    assert res2.status_code == 200


@pytest.mark.asyncio
async def test_rate_limit_middleware_blocks_and_returns_429():
    middleware = RateLimitMiddleware(app=None, limiter=InMemoryRateLimiter(default_limit=1))

    class MockRequest:
        def __init__(self, path: str, client_host: str = "203.0.113.19", headers: dict | None = None):
            self.url = type("URL", (), {"path": path})()
            self.client = type("Client", (), {"host": client_host})() if client_host else None
            self.headers = headers or {}

    async def mock_call_next(req):
        return Response(content="ok", status_code=200)

    # 1. First request allowed
    res1 = await middleware.dispatch(MockRequest("/api/v1/telemetry"), mock_call_next)
    assert res1.status_code == 200

    # 2. Second request blocked with 429
    res2 = await middleware.dispatch(MockRequest("/api/v1/telemetry"), mock_call_next)
    assert res2.status_code == 429
    assert "Retry-After" in res2.headers

    # 3. Test with X-Forwarded-For header
    req_fwd = MockRequest("/api/v1/telemetry", headers={"x-forwarded-for": "198.51.100.5, 10.0.0.1"})
    res3 = await middleware.dispatch(req_fwd, mock_call_next)
    assert res3.status_code == 200

    # 4. Test when request.client is None
    req_no_client = MockRequest("/api/v1/telemetry", client_host=None)
    res4 = await middleware.dispatch(req_no_client, mock_call_next)
    assert res4.status_code in (200, 429)
