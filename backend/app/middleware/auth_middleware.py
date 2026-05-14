"""Reusable auth dependencies.

The actual JWT decoding + user lookup lives in `app.core.dependencies` so it can
be imported as a FastAPI dependency. This module re-exports those helpers under
the conceptual "middleware" namespace.
"""

from app.core.dependencies import get_current_user, require_roles

__all__ = ["get_current_user", "require_roles"]
