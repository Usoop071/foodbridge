"""Refresh only the fictional demo data so its deadlines are relative to now.

Real (non-demo) organizations, accounts, listings, and verification records are preserved.
Usage: python -m app.refresh_demo
"""
from sqlalchemy import text

from app.db.session import SessionLocal
from app.seed import seed_demo_data


def refresh_demo_data() -> bool:
    with SessionLocal() as db:
        demo_orgs = "(SELECT id FROM organizations WHERE is_demo = 1)"
        demo_users = "(SELECT id FROM users WHERE email LIKE '%@demo.foodbridge')"
        demo_listings = f"(SELECT id FROM food_listings WHERE organization_id IN {demo_orgs})"
        demo_assignments = (
            f"(SELECT id FROM collection_assignments WHERE listing_id IN {demo_listings} "
            f"OR volunteer_id IN {demo_users})"
        )

        statements = [
            f"DELETE FROM delivery_records WHERE assignment_id IN {demo_assignments}",
            f"DELETE FROM waste_processing_records WHERE listing_id IN {demo_listings}",
            f"DELETE FROM collection_assignments WHERE id IN {demo_assignments}",
            f"DELETE FROM route_plans WHERE volunteer_id IN {demo_users}",
            f"DELETE FROM donation_matches WHERE listing_id IN {demo_listings}",
            f"DELETE FROM donation_requests WHERE listing_id IN {demo_listings}",
            f"DELETE FROM listing_reports WHERE listing_id IN {demo_listings}",
            f"DELETE FROM food_listings WHERE organization_id IN {demo_orgs}",
            f"DELETE FROM surplus_history WHERE organization_id IN {demo_orgs}",
            f"DELETE FROM waste_predictions WHERE organization_id IN {demo_orgs}",
            f"DELETE FROM donor_profiles WHERE organization_id IN {demo_orgs}",
            f"DELETE FROM recipient_profiles WHERE organization_id IN {demo_orgs}",
            f"DELETE FROM volunteer_profiles WHERE user_id IN {demo_users}",
            f"DELETE FROM notifications WHERE user_id IN {demo_users}",
            f"DELETE FROM audit_logs WHERE actor_user_id IN {demo_users} "
            "OR action LIKE 'seed.%' OR details LIKE '%demo_seed%'",
            "DELETE FROM users WHERE email LIKE '%@demo.foodbridge'",
            "DELETE FROM organizations WHERE is_demo = 1",
        ]
        for statement in statements:
            db.execute(text(statement))
        db.commit()
        return seed_demo_data(db, force=True)


if __name__ == "__main__":
    refreshed = refresh_demo_data()
    print("Demo data refreshed." if refreshed else "Nothing to refresh.")
