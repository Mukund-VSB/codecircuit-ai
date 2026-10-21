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


def create_project(request: ProjectCreate) -> ProjectDetail:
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
                updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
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
            ),
        )

        row = connection.execute(
            "SELECT * FROM projects WHERE id = ?",
            (project_id,),
        ).fetchone()

        return ProjectDetail.model_validate(dict(row))


def list_projects() -> list[ProjectSummary]:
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
            ORDER BY updated_at DESC, id ASC
            LIMIT 100
            """
        ).fetchall()

        return [
            ProjectSummary.model_validate(dict(row))
            for row in rows
        ]


def get_project(project_id: str) -> ProjectDetail | None:
    with database() as connection:
        row = connection.execute(
            "SELECT * FROM projects WHERE id = ?",
            (project_id,),
        ).fetchone()

        if row is None:
            return None

        return ProjectDetail.model_validate(dict(row))


def update_project(
    project_id: str,
    request: ProjectUpdate,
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
            WHERE id = ? AND version = ?
            """,
            (
                request.name,
                request.language,
                request.code,
                request.stdin,
                utc_timestamp(),
                project_id,
                request.expected_version,
            ),
        )

        if cursor.rowcount == 0:
            existing = connection.execute(
                "SELECT id FROM projects WHERE id = ?",
                (project_id,),
            ).fetchone()

            if existing is None:
                return None

            raise ProjectConflictError(
                "This project has a newer saved version. "
                "Reopen it before updating, or save your current work "
                "as a new project."
            )

        row = connection.execute(
            "SELECT * FROM projects WHERE id = ?",
            (project_id,),
        ).fetchone()

        return ProjectDetail.model_validate(dict(row))