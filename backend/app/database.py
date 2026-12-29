from contextlib import contextmanager
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker, scoped_session
from app.config import Config


class Base(DeclarativeBase):
    pass


def _is_sqlite(url: str) -> bool:
    return url.startswith("sqlite")


def create_db_engine(db_url: str | None = None):
    url = db_url or Config.SQLALCHEMY_DATABASE_URI
    connect_args = {}
    if _is_sqlite(url):
        connect_args = {"check_same_thread": False, "timeout": 15}

    eng = create_engine(
        url,
        connect_args=connect_args,
        pool_pre_ping=True,
        future=True,
    )

    if _is_sqlite(url):
        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA synchronous=NORMAL;")
            cursor.execute("PRAGMA busy_timeout=10000;")
            cursor.close()

    return eng


engine = create_db_engine()
SessionFactory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
SessionLocal = scoped_session(SessionFactory)


def init_db(target_engine=None):
    from app import models  # noqa: F401
    Base.metadata.create_all(bind=target_engine or engine)


def is_sqlite_session(session) -> bool:
    return session.bind.dialect.name == "sqlite"


@contextmanager
def atomic_transaction(session=None):
    """Execute a block inside an ACID transaction.

    On SQLite, acquires an immediate write lock (`BEGIN IMMEDIATE`) so concurrent
    stock mutations serialize cleanly without read-then-write race conditions.
    On PostgreSQL, pairs with `with_for_update()` row-level locks inside `BEGIN`.
    """
    own_session = session is None
    sess = session or SessionLocal()
    try:
        if sess.in_transaction():
            # Already inside an explicit transaction (e.g., nested test fixture)
            yield sess
            if own_session:
                sess.commit()
        else:
            if is_sqlite_session(sess):
                sess.execute(text("BEGIN IMMEDIATE"))
            yield sess
            sess.commit()
    except Exception:
        sess.rollback()
        raise
    finally:
        if own_session:
            sess.close()
