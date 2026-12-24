from sqlalchemy.orm import Session

from app.models import AuditLog, Notification, NotificationType, User


def log_audit(db: Session, actor_id: int | None, action: str, entity_type: str, entity_id: int | None, details: dict | None = None):
    db.add(AuditLog(actor_user_id=actor_id, action=action, entity_type=entity_type, entity_id=entity_id, details=details or {}))


def notify_user(db: Session, user_id: int, ntype: NotificationType, title: str, message: str, link: str | None = None):
    db.add(Notification(user_id=user_id, type=ntype, title=title, message=message, link=link))


def notify_org(db: Session, organization_id: int, ntype: NotificationType, title: str, message: str, link: str | None = None):
    users = db.query(User).filter(User.organization_id == organization_id, User.is_active.is_(True)).all()
    for user in users:
        notify_user(db, user.id, ntype, title, message, link)


def notify_admins(db: Session, ntype: NotificationType, title: str, message: str, link: str | None = None):
    admins = db.query(User).filter(User.role == "admin", User.is_active.is_(True)).all()
    for admin in admins:
        notify_user(db, admin.id, ntype, title, message, link)
