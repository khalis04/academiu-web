"""Append-only audit log writes."""
from datetime import datetime, timezone
from uuid import uuid4


def write_audit(db, admin_user_id: str, admin_email: str, action: str, details: str = "", severity: str = "info"):
    return db.table("audit_log").insert({
        "log_id": str(uuid4()),
        "admin_user_id": admin_user_id,
        "admin_email": admin_email,
        "action": action,
        "details": details,
        "severity": severity,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }).execute().data
