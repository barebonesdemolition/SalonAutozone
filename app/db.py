import os
from sqlalchemy import create_engine, func, inspect, select, text
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import declarative_base, sessionmaker
from app.config import get_settings

settings = get_settings()

# Read DATABASE_URL from environment, fall back to SQLite for local dev
DATABASE_URL = os.getenv("DATABASE_URL", settings.DATABASE_URL)

# Render provides postgres:// URLs that need to become postgresql+asyncpg://
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+asyncpg://", 1)
elif DATABASE_URL.startswith("postgresql://") and "+asyncpg" not in DATABASE_URL:
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+asyncpg://", 1)

# Hosted Postgres (Neon, Supabase, ...) gives URLs ending in ?sslmode=require&channel_binding=require.
# asyncpg doesn't understand those words: take them out of the async URL and ask for TLS directly.
# The sync engine (psycopg) understands them, so it keeps the original URL.
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

def split_async_url(url: str):
    """Return (url for asyncpg, connect_args) for a postgresql+asyncpg:// URL."""
    args = {}
    if not url.startswith("postgresql+asyncpg://"):
        return url, args
    parts = urlsplit(url)
    query = dict(parse_qsl(parts.query))
    sslmode = query.pop("sslmode", None)
    query.pop("channel_binding", None)
    if sslmode and sslmode != "disable":
        args["ssl"] = "require" if sslmode in ("require", "prefer", "allow") else True
    if "-pooler." in (parts.hostname or ""):
        # Neon's pooled address (PgBouncer) can't keep prepared statements between queries.
        args["statement_cache_size"] = 0
    return urlunsplit(parts._replace(query=urlencode(query))), args


_ORIGINAL_URL = DATABASE_URL
DATABASE_URL, _async_connect_args = split_async_url(DATABASE_URL)
if DATABASE_URL.startswith("postgresql+asyncpg://"):
    _async_connect_args.setdefault("timeout", 10)  # give up on a dead database quickly instead of after 60s


def _db_down_types():
    import sqlalchemy.exc as sa_exc
    types = [sa_exc.OperationalError, sa_exc.InterfaceError, ConnectionError, TimeoutError, OSError]
    try:
        import asyncpg
        types += [asyncpg.exceptions.CannotConnectNowError, asyncpg.exceptions.ConnectionDoesNotExistError,
                  asyncpg.exceptions.InvalidAuthorizationSpecificationError, asyncpg.exceptions.InvalidCatalogNameError,
                  asyncpg.exceptions.TooManyConnectionsError, asyncpg.exceptions.InvalidPasswordError]
    except ImportError:
        pass
    return tuple(types)


DB_DOWN_TYPES = _db_down_types()


def is_db_down(exc: BaseException) -> bool:
    """True when an error means the database can't be reached (not a bug in a query)."""
    import sqlalchemy.exc as sa_exc
    seen = set()
    while exc is not None and id(exc) not in seen:
        seen.add(id(exc))
        if isinstance(exc, sa_exc.DBAPIError) and exc.connection_invalidated:
            return True
        if isinstance(exc, (sa_exc.OperationalError, sa_exc.InterfaceError)):
            # SQLite "database is locked" etc. are not outages.
            return "sqlite" not in type(getattr(exc, "orig", None)).__module__
        if isinstance(exc, DB_DOWN_TYPES) and not isinstance(exc, (sa_exc.OperationalError, sa_exc.InterfaceError)):
            return True
        exc = getattr(exc, "orig", None) or exc.__cause__ or exc.__context__
    return False

print(f"[db.py] Using database: {DATABASE_URL.split('@')[-1].split('?')[0] if '@' in DATABASE_URL else DATABASE_URL}")

# Tests open several event loops; pooled asyncpg connections can't cross them.
_engine_kwargs = {"pool_pre_ping": True}  # free databases sleep when idle; check a connection before using it
if _async_connect_args:
    _engine_kwargs["connect_args"] = _async_connect_args
if os.getenv("DB_NULLPOOL", "false").lower() == "true":
    from sqlalchemy.pool import NullPool
    _engine_kwargs["poolclass"] = NullPool
engine = create_async_engine(DATABASE_URL, echo=False, **_engine_kwargs)
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

sync_database_url = _ORIGINAL_URL
if sync_database_url.startswith("postgresql+asyncpg://"):
    sync_database_url = sync_database_url.replace("postgresql+asyncpg://", "postgresql://", 1)
elif sync_database_url.startswith("sqlite+aiosqlite://"):
    sync_database_url = sync_database_url.replace("sqlite+aiosqlite://", "sqlite://", 1)

connect_args = {"check_same_thread": False} if sync_database_url.startswith("sqlite") else {}
sync_engine = create_engine(sync_database_url, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(bind=sync_engine, autoflush=False, autocommit=False, expire_on_commit=False)
Base = declarative_base()


async def ensure_vehicle_listing_columns():
    """Add gearbox/fuel columns to vehicle_listings tables created before they existed."""
    async with engine.begin() as connection:
        def get_columns(sync_connection):
            inspector = inspect(sync_connection)
            if not inspector.has_table("vehicle_listings"):
                return None
            return {column["name"] for column in inspector.get_columns("vehicle_listings")}

        existing = await connection.run_sync(get_columns)
        if existing is None:
            return
        for column in ("fuel_type", "transmission", "vin_check", "vin_checked_as", "vin_check_note"):
            if column not in existing:
                await connection.execute(text(f"ALTER TABLE vehicle_listings ADD COLUMN {column} VARCHAR"))


CORE_TABLES = ("users", "businesses", "vehicle_listings", "part_listings", "supplier_catalog",
               "inquiries", "import_requests", "saved_listings", "garage")


async def ensure_core_tables():
    """Create the marketplace tables that are missing (existing tables are left alone).

    A brand-new database used to start with none of them, and the delivery,
    driver and photo tables (which point at users) then failed to create too.
    """
    from sqlalchemy.sql.ddl import sort_tables
    from app import models  # noqa: F401  (registers the model classes)

    tables = {}
    for mapper in Base.registry.mappers:
        table = mapper.class_.__table__
        if table.name in CORE_TABLES:
            tables[table.name] = table
    ordered = sort_tables(tables.values())
    async with engine.begin() as connection:
        await connection.run_sync(lambda c: [t.create(c, checkfirst=True) for t in ordered])


async def drop_wrong_listing_foreign_keys():
    """Enquiries and saved items can point at a part or a car, but older tables had a
    foreign key to vehicle_listings only, so saving or asking about a PART failed."""
    if engine.dialect.name != "postgresql":
        return
    async with engine.begin() as connection:
        for table in ("inquiries", "saved_listings"):
            await connection.execute(text(f"ALTER TABLE IF EXISTS {table} DROP CONSTRAINT IF EXISTS {table}_listing_id_fkey"))


async def ensure_business_contact_columns():
    """Add business storefront fields to databases created by the older ORM model."""
    async with engine.begin() as connection:
        def get_business_columns(sync_connection):
            inspector = inspect(sync_connection)
            if not inspector.has_table("businesses"):
                return None
            return {column["name"] for column in inspector.get_columns("businesses")}

        existing = await connection.run_sync(get_business_columns)
        if existing is None:
            return

        additions = {
            "whatsapp": "VARCHAR",
            "email": "VARCHAR",
            "logo_url": "VARCHAR",
            "subscription_tier": "VARCHAR NOT NULL DEFAULT 'free'",
        }
        for column, definition in additions.items():
            if column not in existing:
                await connection.execute(text(f"ALTER TABLE businesses ADD COLUMN {column} {definition}"))


def _seed_legacy_schema():
    """Create the legacy compatibility tables and seed a minimal data set expected by the tests."""
    import sys

    module = sys.modules.get("app.models")
    if module is None or not hasattr(module, "User"):
        return
    if os.getenv("SEED_DEMO_DATA", "false").lower() != "true":
        return

    from app.models import User, Vehicle, Part, Supplier, SupplierPart, PartFitment, Listing, ListingPhoto, Order, OrderItem

    if __import__("os").getenv("AUTO_CREATE_TABLES", "false").lower() == "true":
            Base.metadata.create_all(bind=sync_engine)

    with SessionLocal() as session:
        user_count = session.execute(select(func.count()).select_from(User)).scalar() or 0
        if user_count == 0:
            user = User(
                id=1,
                full_name="Demo Seller",
                phone="+23276123001",
                email="seller@example.com",
                hashed_password="test",
                role="seller",
                is_active=True,
            )
            session.add(user)

            vehicle = Vehicle(
                id="veh-1",
                make="Toyota",
                model="Corolla",
                year_from=2003,
                year_to=2008,
                body_type="sedan",
                engine="1.8L",
                transmission="automatic",
                drivetrain="front-wheel-drive",
                is_active=True,
            )
            session.add(vehicle)

            part = Part(
                id="part-1",
                part_number="04465-02220",
                brand="Toyota",
                name="Front brake pad set",
                category="brakes",
                part_type="oem",
                description="OEM front brake pads",
                is_active=True,
            )
            session.add(part)

            supplier = Supplier(
                id="supplier-1",
                name="Freetown Auto Parts",
                location_address="Freetown, Wellington",
                city="Freetown",
                contact_phone="+23278300001",
                contact_email="sales@freetownautoparts.sl",
                allows_pickup=True,
                is_active=True,
            )
            session.add(supplier)

            session.flush()

            part_fitment = PartFitment(
                id="fitment-1",
                part_id="part-1",
                vehicle_id="veh-1",
                year_from=2003,
                year_to=2008,
                fitment_notes="Fits Corolla 2003-2008",
            )
            session.add(part_fitment)

            supplier_part = SupplierPart(
                id="sp-1",
                supplier_id="supplier-1",
                part_id="part-1",
                price=480.00,
                currency_code="NLE",
                stock=6,
                lead_time_days=0,
            )
            session.add(supplier_part)

            listing = Listing(
                id="listing-1",
                seller_id=1,
                vehicle_id="veh-1",
                vin="JTDBR32E173000001",
                title="2007 Toyota Corolla",
                price=95000.00,
                currency_code="NLE",
                condition="used",
                mileage_km=168000,
                description="Well maintained",
                status="active",
                is_featured=False,
            )
            session.add(listing)

            session.flush()

            listing_photo = ListingPhoto(
                id="photo-1",
                listing_id="listing-1",
                url="https://example.com/car.jpg",
                position=0,
                is_hero=True,
            )
            session.add(listing_photo)

            order = Order(
                id="order-1",
                buyer_id=1,
                status="completed",
                payment_method="mobile_money",
                payment_status="paid",
                delivery_address="Freetown",
                total_amount=480.00,
                currency_code="NLE",
            )
            session.add(order)

            order_item = OrderItem(
                id="order-item-1",
                order_id="order-1",
                item_type="part",
                supplier_part_id="sp-1",
                quantity=1,
                unit_price=480.00,
                currency_code="NLE",
                estimated_delivery=None,
                fulfillment_status="delivered",
            )
            session.add(order_item)

            session.commit()


_seed_legacy_schema()


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session
