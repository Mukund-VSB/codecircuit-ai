import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from backend.project_models import (
    ProjectCreate,
    ProjectDetail,
    ProjectSummary,
    ProjectUpdate,
)


PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATABASE_PATH = PROJECT_ROOT / "runtime" / "projects.sqlite3"


class ProjectConflictError(Exception):
    """The project changed after the client opened it."""


@contextmanager
def database():
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)

    connection = sqlite3.connect(
        str(DATABASE_PATH),
        timeout=5,
    )
    connection.row_factory = sqlite3.Row

    try:
        connection.execute("BEGIN IMMEDIATE")
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                language TEXT NOT NULL,
                code TEXT NOT NULL,
                stdin TEXT NOT NULL,
                version INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )

        columns = {row["name"] for row in connection.execute("PRAGMA table_info(projects)")}
        if "owner_id" not in columns:
            connection.execute("ALTER TABLE projects ADD COLUMN owner_id TEXT")
        connection.execute("CREATE INDEX IF NOT EXISTS projects_owner ON projects(owner_id)")
        with connection:
            yield connection

    except sqlite3.Error as error:
        raise RuntimeError(
            "The project database could not complete the request."
        ) from error

    finally:
        connection.close()


def utc_timestamp() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_project(request: ProjectCreate, owner_id: str | None = None) -> ProjectDetail:
    project_id = str(uuid4())
    timestamp = utc_timestamp()

    with database() as connection:
        connection.execute(
            """
            INSERT INTO projects (
                id,
                name,
                language,
                code,
                stdin,
                version,
                created_at,
                updated_at,
                owner_id
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                project_id,
                request.name,
                request.language,
                request.code,
                request.stdin,
                1,
                timestamp,
                timestamp,
                owner_id,
            ),
        )

        row = connection.execute(
            "SELECT * FROM projects WHERE id = ? AND owner_id IS ?",
            (project_id, owner_id),
        ).fetchone()

        return ProjectDetail.model_validate(dict(row))


def list_projects(owner_id: str | None = None) -> list[ProjectSummary]:
    with database() as connection:
        rows = connection.execute(
            """
            SELECT
                id,
                name,
                language,
                version,
                created_at,
                updated_at
            FROM projects
            WHERE owner_id IS ?
            ORDER BY updated_at DESC, id ASC
            LIMIT 100
            """, (owner_id,),
        ).fetchall()

        return [
            ProjectSummary.model_validate(dict(row))
            for row in rows
        ]


def get_project(project_id: str, owner_id: str | None = None) -> ProjectDetail | None:
    with database() as connection:
        row = connection.execute(
            "SELECT * FROM projects WHERE id = ? AND owner_id IS ?",
            (project_id, owner_id),
        ).fetchone()

        if row is None:
            return None

        return ProjectDetail.model_validate(dict(row))


def update_project(
    project_id: str,
    request: ProjectUpdate,
    owner_id: str | None = None,
) -> ProjectDetail | None:
    with database() as connection:
        cursor = connection.execute(
            """
            UPDATE projects
            SET
                name = ?,
                language = ?,
                code = ?,
                stdin = ?,
                version = version + 1,
                updated_at = ?
            WHERE id = ? AND version = ? AND owner_id IS ?
            """,
            (
                request.name,
                request.language,
                request.code,
                request.stdin,
                utc_timestamp(),
                project_id,
                request.expected_version,
                owner_id,
            ),
        )

        if cursor.rowcount == 0:
            existing = connection.execute(
                "SELECT id FROM projects WHERE id = ? AND owner_id IS ?",
                (project_id, owner_id),
            ).fetchone()

            if existing is None:
                return None

            raise ProjectConflictError(
                "This project has a newer saved version. "
                "Reopen it before updating, or save your current work "
                "as a new project."
            )

        row = connection.execute(
            "SELECT * FROM projects WHERE id = ? AND owner_id IS ?",
            (project_id, owner_id),
        ).fetchone()

        return ProjectDetail.model_validate(dict(row))