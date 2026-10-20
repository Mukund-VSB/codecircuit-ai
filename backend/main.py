import asyncio
import logging
from threading import Lock
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from backend.ai_service import GeneratedCode, generate_code
from backend.practice_models import (
    PracticeQuestion,
    PracticeResult,
    PracticeSubmission,
    QuestionSummary,
)
from backend.practice_questions import get_question, list_questions
from backend.practice_service import evaluate_submission
from backend.readiness_service import ReadinessResult, get_readiness
from backend.review_models import ReviewRequest, ReviewResult
from backend.review_service import review_code
from runner.java_runner import run_java
from runner.native_runner import run_native
from runner.python_runner import run_python


logger = logging.getLogger("uvicorn.error")

execution_lock = Lock()
ai_lock = asyncio.Lock()

app = FastAPI(
    title="LocalCodeAI API",
    description="Local backend for the coding workspace.",
    version="0.1.0",
)


class ExecutionRequest(BaseModel):
    language: Literal["python", "c", "cpp", "java"] = "python"
    code: str = Field(min_length=1, max_length=20000)
    stdin: str = Field(default="", max_length=10000)


class ExecutionResult(BaseModel):
    status: Literal[
        "completed",
        "compile_error",
        "runtime_error",
        "timeout",
        "output_limit",
        "memory_limit",
    ]
    stage: Literal[
        "compilation",
        "execution",
        "container",
    ] = "execution"
    exit_code: int | None
    stdout: str
    stderr: str
    output_limited: bool
    compiler_output: str = ""


class GenerationRequest(BaseModel):
    language: Literal["python", "c", "cpp", "java"] = "python"
    prompt: str = Field(min_length=1, max_length=3000)


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "LocalCodeAI backend",
        "version": "0.1.0",
    }


@app.get("/api/readiness", response_model=ReadinessResult)
async def readiness():
    return await get_readiness()


@app.post("/api/execute", response_model=ExecutionResult)
def execute(request: ExecutionRequest):
    if not request.code.strip():
        raise HTTPException(
            status_code=422,
            detail="Please enter some code before running.",
        )

    if not execution_lock.acquire(blocking=False):
        raise HTTPException(
            status_code=409,
            detail="Another execution or practice submission is running.",
        )

    try:
        if request.language == "python":
            return run_python(request.code, request.stdin)

        if request.language == "java":
            return run_java(request.code, request.stdin)

        return run_native(
            request.language,
            request.code,
            request.stdin,
        )

    except RuntimeError as error:
        logger.exception("Code execution failed")
        raise HTTPException(
            status_code=503,
            detail=str(error),
        ) from error

    except Exception as error:
        logger.exception("Unexpected execution failure")
        raise HTTPException(
            status_code=500,
            detail="Execution failed unexpectedly. Check the backend terminal.",
        ) from error

    finally:
        execution_lock.release()


@app.post("/api/generate", response_model=GeneratedCode)
async def generate(request: GenerationRequest):
    if not request.prompt.strip():
        raise HTTPException(
            status_code=422,
            detail="Please describe the code you want to generate.",
        )

    if ai_lock.locked():
        raise HTTPException(
            status_code=409,
            detail="The AI is busy. Try again shortly.",
        )

    async with ai_lock:
        try:
            return await generate_code(
                request.language,
                request.prompt.strip(),
            )

        except RuntimeError as error:
            logger.exception("AI generation failed")
            raise HTTPException(
                status_code=503,
                detail=str(error),
            ) from error

        except Exception as error:
            logger.exception("Unexpected AI generation failure")
            raise HTTPException(
                status_code=500,
                detail="AI generation failed unexpectedly. Check the backend terminal.",
            ) from error


@app.post("/api/review", response_model=ReviewResult)
async def review(request: ReviewRequest):
    if not request.code.strip():
        raise HTTPException(
            status_code=422,
            detail="Please enter some code to review.",
        )

    if ai_lock.locked():
        raise HTTPException(
            status_code=409,
            detail="The AI is busy. Try again shortly.",
        )

    async with ai_lock:
        try:
            return await review_code(request)

        except Exception as error:
            logger.exception("Unexpected review failure")
            raise HTTPException(
                status_code=500,
                detail="Review failed unexpectedly. Check the backend terminal.",
            ) from error


@app.get(
    "/api/practice/questions",
    response_model=list[QuestionSummary],
)
def practice_questions():
    return list_questions()


@app.get(
    "/api/practice/questions/{question_id}",
    response_model=PracticeQuestion,
)
def practice_question(question_id: str):
    question = get_question(question_id)

    if question is None:
        raise HTTPException(
            status_code=404,
            detail="Question not found.",
        )

    return question


@app.post(
    "/api/practice/submit",
    response_model=PracticeResult,
)
def practice_submit(request: PracticeSubmission):
    question = get_question(request.question_id)

    if question is None:
        raise HTTPException(
            status_code=404,
            detail="Question not found.",
        )

    if not request.code.strip():
        raise HTTPException(
            status_code=422,
            detail="Please enter a solution before submitting.",
        )

    if request.language not in question.supported_languages:
        raise HTTPException(
            status_code=422,
            detail="This language is unavailable for the question.",
        )

    if not execution_lock.acquire(blocking=False):
        raise HTTPException(
            status_code=409,
            detail="Another execution or practice submission is running.",
        )

    try:
        return evaluate_submission(request)

    except RuntimeError as error:
        logger.exception("Practice execution failed")
        raise HTTPException(
            status_code=503,
            detail=str(error),
        ) from error

    except Exception as error:
        logger.exception("Unexpected practice failure")
        raise HTTPException(
            status_code=500,
            detail="Practice evaluation failed unexpectedly. Check the backend terminal.",
        ) from error

    finally:
        execution_lock.release()