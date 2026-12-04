import hmac

from fastapi import Header, HTTPException

from api import config


def require_admin(authorization: str | None = Header(default=None)) -> None:
    """Operator-only routes. The token is read from the Authorization header only, never from a body."""
    expected = config.admin_token()
    supplied = (authorization or "").removeprefix("Bearer ").strip()
    if not expected or not supplied or not hmac.compare_digest(supplied.encode(), expected.encode()):
        raise HTTPException(status_code=403, detail="Forbidden")


def require_demo_operator(authorization: str | None = Header(default=None)) -> None:
    if config.public_demo():
        require_admin(authorization)
