"""Fills the development database with one pool for each state a user can see.

Run from backend/: `uv run python -m scripts.seed_demo "Puneet"`. It can be run again: demo pools
are replaced, and every other pool is left alone. Sellers in the sample reports are made up.
"""

import sys
from datetime import timedelta

from sqlalchemy import delete, select

from app.db import SessionLocal, utcnow
from app.models import (
    Category,
    Membership,
    Message,
    MessageKind,
    Pool,
    PoolStatus,
    ReportStatus,
    SellerReport,
    User,
)

NAMES = ["Rohan", "Aditi", "Neha", "Sameer", "Sneha", "Dev", "Manish", "Kavya", "Isha", "Tarun"]
SOURCE = "https://example.com/demo"
DEMO_PREFIX = "demo-"

now = utcnow()


def hours_ago(hours: float):
    return now - timedelta(hours=hours)


def sample_seller(name: str, area: str, rating: float, price: str | None) -> dict:
    return {
        "name": name,
        "kind": "Sample dealer",
        "area": area,
        "website": None,
        "ratings": [
            {
                "platform": "Sample Reviews",
                "value": rating,
                "scale": 5,
                "review_count": 240,
                "same_location": True,
                "source_url": SOURCE,
            }
        ],
        "prices": [
            {"item": "Sample item", "amount": price, "note": "Made up for this demo", "scope": "seller", "source_url": SOURCE}
        ]
        if price
        else [],
        "praise": [{"point": "Reviewers say delivery was on time", "seller_site": False, "source_url": SOURCE}],
        "complaints": [{"point": "Some reviewers mention slow replies", "seller_site": False, "source_url": SOURCE}],
    }


def main(name: str) -> None:
    with SessionLocal() as db:
        me = db.scalar(select(User).where(User.name == name).order_by(User.id))
        if me is None:
            raise SystemExit(f"No user named {name}. Sign in to the app first.")

        db.execute(delete(Pool).where(Pool.share_code.like(f"{DEMO_PREFIX}%")))
        people = {}
        for index, person in enumerate(NAMES):
            phone = f"+9190000{index:05d}"
            user = db.scalar(select(User).where(User.phone == phone))
            if user is None:
                user = User(phone=phone, name=person)
                db.add(user)
            people[person] = user
        db.flush()
        crowd = list(people.values())

        def pool(code, title, category, city, target, creator, members, days=None, status=PoolStatus.open, age=72):
            created = hours_ago(age)
            item = Pool(
                title=title,
                category=category,
                city=city,
                target_size=target,
                creator_id=creator.id,
                share_code=f"{DEMO_PREFIX}{code}",
                status=status,
                deadline=now + timedelta(days=days) if days is not None else None,
                created_at=created,
            )
            db.add(item)
            db.flush()
            unique = list({member.id: member for member in [creator, *members]}.values())
            for offset, member in enumerate(unique):
                joined = created + timedelta(minutes=offset)
                db.add(Membership(pool_id=item.id, user_id=member.id, joined_at=joined))
            return item

        def say(item, body, who=None, hours=1.0, kind=MessageKind.chat, reply_to=None, report=None):
            message = Message(
                pool_id=item.id,
                user_id=who.id if who else None,
                is_ai=who is None,
                kind=kind,
                body=body,
                reply_to_user_id=reply_to,
                report_id=report,
                created_at=hours_ago(hours),
            )
            db.add(message)
            db.flush()
            return message

        def report(item, summary, sellers, hours):
            row = SellerReport(
                pool_id=item.id,
                status=ReportStatus.ready,
                summary=summary,
                sellers=sellers,
                created_at=hours_ago(hours),
                finished_at=hours_ago(hours),
            )
            db.add(row)
            db.flush()
            say(item, summary, hours=hours, kind=MessageKind.report, report=row.id)

        # Joined, filling up, with an AI answer and a sample report.
        nexon = pool(
            "nexon", "Tata Nexon EV, group of 20", Category.car, "Pune", 20, people["Rohan"], [me, *crowd[:9]], days=9
        )
        say(nexon, "Puneet joined", me, 20, MessageKind.join)
        say(nexon, "Has anyone asked the Baner showroom about a group price yet?", people["Aditi"], 18)
        say(nexon, "@ai what should we ask dealers when 20 of us buy together?", me, 17)
        say(
            nexon,
            "For a group of 20, ask each dealer for:\n• A per-car price in writing\n• Free accessories or "
            "extended warranty\n• Itemised insurance and on-road charges\n• Delivery timelines for all 20 cars",
            hours=16.9,
            reply_to=me.id,
        )
        report(
            nexon,
            "Sample report with made-up sellers. One lists a price, and the other asks buyers to call.",
            [
                sample_seller("Sample Motors (demo)", "Baner", 4.3, "₹14.5 lakh"),
                sample_seller("Example Auto (demo)", "Wakad", 2.9, None),
            ],
            hours=2,
        )
        last_read = say(nexon, "Neha joined", people["Neha"], 1.5, MessageKind.join)
        say(nexon, "Sharing the link in my society group now", people["Neha"], 0.1)

        # Started by this user and full, so the seller draft shows.
        solar = pool(
            "solar", "Rooftop solar panels, Whitefield", Category.other, "Bengaluru", 8, me, crowd, age=140,
            status=PoolStatus.ready,
        )
        say(solar, f"{len(crowd) + 1} buyers reached the target. I've drafted a message for {name} to send to sellers.",
            hours=3, kind=MessageKind.ready)
        report(
            solar,
            "Sample report with made-up sellers. Both have good ratings, and neither lists a price online.",
            [
                sample_seller("Sample Solar (demo)", "Whitefield", 4.6, None),
                sample_seller("Demo Sun Energy (demo)", "Marathahalli", 4.1, None),
            ],
            hours=2.5,
        )
        say(solar, f"Amazing! {name}, maybe send it to both installers?", people["Aditi"], 0.5)

        # Joined, with a mention and a quiet-pool check-in.
        flats = pool(
            "flats", "2BHK flats, Sector 150 Noida", Category.flat, "Noida", 10, people["Manish"],
            [me, *crowd[1:5]], days=21, age=200,
        )
        say(flats, f"@{name} I'll check with the site office on Saturday.", people["Manish"], 130)
        say(
            flats,
            "It's been quiet here. You're 4 buyers away from the target.\n\nA few ideas to get moving:\n• Share "
            "the link in your office or society groups\n• Ask me to list questions to put to the builder",
            hours=8,
            kind=MessageKind.nudge,
        )

        # Joined, with a deadline close.
        vitara = pool(
            "vitara", "Maruti Grand Vitara bulk deal", Category.car, "Bengaluru", 15, people["Sneha"],
            [me, *crowd[4:10]], days=2,
        )
        say(vitara, "Test drives on Sunday, anyone free?", people["Sneha"], 20)

        # Just started by this user.
        kitchen = pool("kitchen", "Modular kitchens for 3BHK flats", Category.other, "Pune", 12, me, [], days=30, age=1)
        say(
            kitchen,
            f"Welcome! This pool is for: {kitchen.title}. The goal is 12 buyers in Pune. Share the link with "
            "people who might want the same thing. Mention @ai any time you need help.",
            hours=1,
        )

        # Closed, so the chat is read-only.
        elevate = pool(
            "elevate", "Honda Elevate group", Category.car, "Mumbai", 6, people["Dev"], [me, *crowd[:3]],
            status=PoolStatus.closed, age=300,
        )
        say(elevate, "Closing this one, thanks everyone.", people["Dev"], 100)

        # Not joined yet: the first two fill the Almost full row.
        pool("xuv", "Mahindra XUV700 group", Category.car, "Pune", 12, people["Kavya"], crowd[:9], days=15)
        pool("cement", "Cement and TMT bars for 12 homes", Category.materials, "Hyderabad", 12, people["Isha"], crowd[:9], days=15)
        pool("creta", "Hyundai Creta SX automatic", Category.car, "Gurugram", 10, people["Tarun"], crowd[:3], days=15)
        pool("tiles", "Bathroom tiles for 40 flats", Category.materials, "Chennai", 40, people["Aditi"], crowd[:6])
        # Its deadline has passed, so nobody can join.
        pool("steel", "Steel for 5 homes", Category.materials, "Kolkata", 5, people["Sameer"], crowd[:2], days=-1)

        db.flush()
        membership = db.get(Membership, (nexon.id, me.id))
        membership.last_read_id = last_read.id - 1
        db.commit()
        print(f"Added demo pools for {name}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "Puneet")
