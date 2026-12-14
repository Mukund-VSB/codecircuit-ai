from runner.hosted_runner import provider_info as execution_provider_info
from backend.ai_provider import provider_info
from pathlib import Path
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware
from urllib.parse import urlsplit
from backend.settings import settings
from backend.attempt_service import save_attempt, list_attempts
import asyncio
import logging
from threading import Lock
from typing import Literal
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.responses import JSONResponse
from backend import auth_service as auth

from backend.ai_service import GeneratedCode, generate_code
from backend.chat_service import ChatRequest, ChatReply, chat_reply
from backend.chat_models import InstalledModels, list_chat_models
from backend.document_service import PdfText, extract_pdf
from backend.practice_models import (
    PracticeQuestion,
    PracticeResult,
    PracticeSubmission,
    QuestionSummary,
)
from backend.practice_questions import get_question, list_questions
from backend.question_builder import QuestionCreate, QuestionConflictError, create_question
from backend.practice_service import evaluate_submission
from backend.project_models import (
    ProjectCreate,
    ProjectDetail,
    ProjectSummary,
    ProjectUpdate,
)
from backend.project_service import (
    ProjectConflictError,
    create_project,
    get_project,
    list_projects,
    update_project,
)
from backend.readiness_service import ReadinessResult, get_readiness
from backend.review_models import ReviewExecution, ReviewRequest, ReviewResult
from backend.review_service import review_code
from runner.java_runner import run_java
from runner.native_runner import run_native
from runner.python_runner import run_python


logger = logging.getLogger("uvicorn.error")

execution_lock = Lock()
ai_lock = asyncio.Lock()
pdf_lock = asyncio.Lock()

app = FastAPI(
    dependencies=[Depends(auth.require_application_account)],
    docs_url=None if settings.production else "/docs",
    redoc_url=None if settings.production else "/redoc",
    openapi_url=None if settings.production else "/openapi.json",
    title="CodeCircuit.AI API",
    description="Local backend for the coding workspace.",
    version="1.0.0",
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
        "service": "CodeCircuit.AI backend",
        "version": "1.0.0",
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
def practice_submit(request: PracticeSubmission, account: auth.Account = Depends(auth.require_account)):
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
        result = evaluate_submission(request)
        save_attempt(account.id, result)
        return result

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


@app.get(
    "/api/projects",
    response_model=list[ProjectSummary],
)
def projects_list(account: auth.Account = Depends(auth.require_account)):
    try:
        return list_projects(account.id)
    except RuntimeError as error:
        logger.exception("Could not list projects")
        raise HTTPException(
            status_code=503,
            detail=str(error),
        ) from error


@app.post(
    "/api/projects",
    response_model=ProjectDetail,
    status_code=201,
)
def projects_create(request: ProjectCreate, account: auth.Account = Depends(auth.require_account)):
    try:
        return create_project(request, account.id)
    except RuntimeError as error:
        logger.exception("Could not create project")
        raise HTTPException(
            status_code=503,
            detail=str(error),
        ) from error


@app.get(
    "/api/projects/{project_id}",
    response_model=ProjectDetail,
)
def projects_get(project_id: UUID, account: auth.Account = Depends(auth.require_account)):
    try:
        project = get_project(str(project_id), account.id)
    except RuntimeError as error:
        logger.exception("Could not load project")
        raise HTTPException(
            status_code=503,
            detail=str(error),
        ) from error

    if project is None:
        raise HTTPException(
            status_code=404,
            detail="Project not found.",
        )

    return project


@app.put(
    "/api/projects/{project_id}",
    response_model=ProjectDetail,
)
def projects_update(project_id: UUID, request: ProjectUpdate, account: auth.Account = Depends(auth.require_account)):
    try:
        project = update_project(str(project_id), request, account.id)

    except ProjectConflictError as error:
        raise HTTPException(
            status_code=409,
            detail=str(error),
        ) from error

    except RuntimeError as error:
        logger.exception("Could not update project")
        raise HTTPException(
            status_code=503,
            detail=str(error),
        ) from error

    if project is None:
        raise HTTPException(
            status_code=404,
            detail="Project not found.",
        )

    return project

@app.post("/api/chat", response_model=ChatReply)
async def personal_chat(request: ChatRequest):
    if ai_lock.locked():
        raise HTTPException(status_code=409, detail="The AI is busy. Try again shortly.")
    async with ai_lock:
        try:
            return await chat_reply(request)
        except RuntimeError as error:
            logger.exception("Personal AI request failed")
            raise HTTPException(status_code=503, detail=str(error)) from error
        except Exception as error:
            logger.exception("Unexpected Personal AI failure")
            raise HTTPException(status_code=500, detail="Chat failed unexpectedly. Check the backend terminal.") from error


@app.post("/api/documents/pdf", response_model=PdfText)
async def extract_document(request: Request):
    if request.headers.get("content-type", "").split(";")[0].lower() != "application/pdf":
        raise HTTPException(status_code=415, detail="Send a PDF document.")
    if pdf_lock.locked():
        raise HTTPException(status_code=409, detail="Another PDF is being processed. Try again shortly.")
    async with pdf_lock:
        data = bytearray()
        async for chunk in request.stream():
            data.extend(chunk)
            if len(data) > 1024 * 1024:
                raise HTTPException(status_code=413, detail="PDF exceeds the 1 MB limit.")
        try:
            return await asyncio.to_thread(extract_pdf, bytes(data))
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        except RuntimeError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error


@app.get("/api/chat/models", response_model=InstalledModels)
async def chat_models():
    try:
        return await list_chat_models()
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@app.post("/api/review/run", response_model=ReviewResult)
async def run_and_review(request: ReviewRequest):
    if not request.code.strip():
        raise HTTPException(status_code=422, detail="Please enter some code to review.")
    if ai_lock.locked():
        raise HTTPException(status_code=409, detail="The AI is busy. Try again shortly.")
    async with ai_lock:
        if not execution_lock.acquire(blocking=False):
            raise HTTPException(status_code=409, detail="Another program or practice submission is running.")
        execution = None
        execution_error = ""
        try:
            if request.language == "python":
                raw = await asyncio.to_thread(run_python, request.code, request.stdin)
            elif request.language == "java":
                raw = await asyncio.to_thread(run_java, request.code, request.stdin)
            else:
                raw = await asyncio.to_thread(run_native, request.language, request.code, request.stdin)
            execution = ReviewExecution.model_validate(raw)
        except RuntimeError as error:
            execution_error = str(error)
        finally:
            execution_lock.release()
        return await review_code(request, execution=execution, execution_error=execution_error, run_requested=True)


@app.post("/api/practice/questions", response_model=PracticeQuestion, status_code=201)
def publish_local_question(request: QuestionCreate, account: auth.Account = Depends(auth.require_admin)):
    try:
        return create_question(request)
    except QuestionConflictError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@app.exception_handler(RequestValidationError)
async def safe_auth_validation(request: Request, error: RequestValidationError):
    if request.url.path.startswith("/api/auth/"):
        return JSONResponse(status_code=422, content={"detail": "Use a username of 3-32 letters, digits or underscores and a password of 12-128 characters. Extra fields are not accepted."})
    return await request_validation_exception_handler(request, error)


@app.middleware("http")
async def private_cache_headers(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


def issue_session(response: Response, account: auth.Account, old_token: str | None):
    token, csrf = auth.create_session(account, old_token)
    # Secure cookies are mandatory in production; HTTP is supported only for local development.
    response.set_cookie(auth.COOKIE, token, httponly=True, samesite="strict", secure=settings.production,
                        max_age=auth.SESSION_SECONDS, path="/api")
    return {"user": account.model_dump(), "csrf_token": csrf}


@app.post("/api/auth/register", status_code=201)
def register_account(body: auth.Credentials, request: Request, response: Response):
    auth.check_origin(request)
    auth.rate_limit(request.client.host if request.client else "local")
    account = auth.create_account(body)
    return issue_session(response, account, request.cookies.get(auth.COOKIE))


@app.post("/api/auth/login")
def login_account(body: auth.Credentials, request: Request, response: Response):
    auth.check_origin(request)
    auth.rate_limit(request.client.host if request.client else "local")
    return issue_session(response, auth.authenticate(body), request.cookies.get(auth.COOKIE))


@app.get("/api/auth/session")
def current_account(request: Request):
    account, csrf = auth.session_context(request)
    return {"user": account.model_dump(), "csrf_token": csrf}


@app.post("/api/auth/logout", status_code=204)
def logout_account(request: Request, response: Response, account: auth.Account = Depends(auth.require_account)):
    auth.revoke(request.cookies.get(auth.COOKIE))
    response.delete_cookie(auth.COOKIE, path="/api", httponly=True, samesite="strict", secure=settings.production)


@app.get('/api/practice/attempts')
def practice_attempts(account: auth.Account = Depends(auth.require_account)):
    try:
        return list_attempts(account.id)
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@app.get('/api/ai/provider')
def ai_provider_settings():
    return provider_info()


@app.get('/api/execution/provider')
def execution_provider_settings():
    return execution_provider_info()


if settings.production:
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=sorted({urlsplit(origin).hostname for origin in settings.origins}))

if settings.serve_frontend:
    frontend_dist = Path(__file__).resolve().parent.parent / 'frontend' / 'dist'
    if not (frontend_dist / 'index.html').is_file():
        raise RuntimeError('Build the frontend before enabling CODECIRCUIT_SERVE_FRONTEND.')
    app.mount('/', StaticFiles(directory=str(frontend_dist), html=True), name='website')
