import sys
from pathlib import Path
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import create_app
from app.database import Base, SessionFactory, SessionLocal, create_db_engine


@pytest.fixture()
def test_db(tmp_path):
    db_file = tmp_path / "test_ims.db"
    eng = create_db_engine(f"sqlite:///{db_file.as_posix()}")
    Base.metadata.create_all(bind=eng)
    SessionFactory.configure(bind=eng)
    SessionLocal.remove()
    yield eng
    SessionLocal.remove()
    eng.dispose()


@pytest.fixture()
def client(test_db):
    app = create_app({"TESTING": True})
    with app.test_client() as c:
        yield c
