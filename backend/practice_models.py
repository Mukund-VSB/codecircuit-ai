from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


Language = Literal["python", "c", "cpp", "java"]

Verdict = Literal[
    "accepted",
    "wrong_answer",
    "compile_error",
    "runtime_error",
    "timeout",
    "output_limit",
    "memory_limit",
]


class Example(BaseModel):
    stdin: str
    expected_output: str
    explanation: str


class QuestionSummary(BaseModel):
    id: str
    title: str
    difficulty: Literal["easy", "medium", "hard"]
    topic: str


class PracticeQuestion(QuestionSummary):
    statement: str
    input_format: str
    output_format: str
    constraints: list[str]
    examples: list[Example]
    supported_languages: list[Language]


class PracticeSubmission(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(min_length=1, max_length=100)
    language: Language = "python"
    code: str = Field(min_length=1, max_length=20000)
    mode: Literal["samples", "submit"] = "samples"


class TestOutcome(BaseModel):
    number: int
    verdict: Verdict
    sample: bool


class PracticeResult(BaseModel):
    question_id: str
    language: Language
    mode: Literal["samples", "submit"]
    verdict: Verdict
    passed_tests: int
    total_tests: int
    passed_percentage: float
    tests: list[TestOutcome]
    feedback: str