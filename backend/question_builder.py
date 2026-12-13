import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from backend.practice_models import Example, PracticeQuestion, QuestionSummary, Language

DATABASE_PATH = Path(__file__).resolve().parent.parent / "runtime" / "practice.sqlite3"


class AuthoredTest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    stdin: str = Field(default="", max_length=10000)
    expected_output: str = Field(max_length=10000)
    explanation: str = Field(default="", max_length=500)


class QuestionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: UUID
    title: str = Field(min_length=1, max_length=120)
    difficulty: Literal["easy", "medium", "hard"] = "easy"
    topic: str = Field(min_length=1, max_length=80)
    statement: str = Field(min_length=1, max_length=6000)
    input_format: str = Field(min_length=1, max_length=2000)
    output_format: str = Field(min_length=1, max_length=2000)
    constraints: list[str] = Field(min_length=1, max_length=20)
    supported_languages: list[Language] = Field(min_length=1, max_length=4)
    samples: list[AuthoredTest] = Field(min_length=1, max_length=3)
    hidden_tests: list[AuthoredTest] = Field(min_length=1, max_length=7)

    @field_validator("title", "topic", "statement", "input_format", "output_format")
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError("Required fields cannot contain only whitespace.")
        return value.strip()

    @model_validator(mode="after")
    def check_limits(self):
        if len(set(self.supported_languages)) != len(self.supported_languages):
            raise ValueError("Languages must be unique.")
        if any(not item.strip() or len(item) > 300 for item in self.constraints):
            raise ValueError("Each constraint must contain 1 to 300 characters.")
        if len(self.model_dump_json()) > 50000:
            raise ValueError("Question and tests exceed the total 50,000-character limit.")
        return self


class QuestionConflictError(Exception):
    pass


@contextmanager
def database():
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(DATABASE_PATH), timeout=5)
    connection.row_factory = sqlite3.Row
    try:
        connection.execute("CREATE TABLE IF NOT EXISTS authored_questions (id TEXT PRIMARY KEY, body TEXT NOT NULL)")
        with connection:
            yield connection
    except sqlite3.Error as error:
        raise RuntimeError("The local practice database is unavailable.") from error
    finally:
        connection.close()


def public_question(question_id: str, value: QuestionCreate) -> PracticeQuestion:
    return PracticeQuestion(id=question_id, title=value.title, difficulty=value.difficulty, topic=value.topic,
        statement=value.statement, input_format=value.input_format, output_format=value.output_format,
        constraints=value.constraints, supported_languages=value.supported_languages,
        examples=[Example(stdin=test.stdin, expected_output=test.expected_output, explanation=test.explanation) for test in value.samples])


def create_question(value: QuestionCreate) -> PracticeQuestion:
    question_id = "custom-" + str(value.request_id)
    body = json.dumps(value.model_dump(mode="json"), sort_keys=True)
    with database() as connection:
        connection.execute("BEGIN IMMEDIATE")
        existing = connection.execute("SELECT body FROM authored_questions WHERE id = ?", (question_id,)).fetchone()
        if existing:
            if existing["body"] != body:
                raise QuestionConflictError("This publish request already exists with different contents. Preview again to create a new question.")
            return public_question(question_id, value)
        if connection.execute("SELECT COUNT(*) FROM authored_questions").fetchone()[0] >= 100:
            raise ValueError("The local question limit of 100 has been reached.")
        connection.execute("INSERT INTO authored_questions (id, body) VALUES (?, ?)", (question_id, body))
    return public_question(question_id, value)


def get_authored(question_id: str) -> QuestionCreate | None:
    with database() as connection:
        row = connection.execute("SELECT body FROM authored_questions WHERE id = ?", (question_id,)).fetchone()
    return QuestionCreate.model_validate_json(row["body"]) if row else None


def list_authored() -> list[QuestionSummary]:
    with database() as connection:
        rows = connection.execute("SELECT id, body FROM authored_questions ORDER BY rowid DESC LIMIT 100").fetchall()
    result = []
    for row in rows:
        question = QuestionCreate.model_validate_json(row["body"])
        result.append(QuestionSummary(id=row["id"], title=question.title, difficulty=question.difficulty, topic=question.topic))
    return result
