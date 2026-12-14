from runner.hosted_runner import remote_enabled
from backend import ai_provider
import asyncio

import docker
import httpx
from docker.errors import DockerException, ImageNotFound
from pydantic import BaseModel
from typing import Literal

from backend.ai_service import MODEL


class ServiceCheck(BaseModel):
    id: str
    label: str
    status: Literal["ready", "unavailable", "missing"]
    detail: str


class ReadinessResult(BaseModel):
    checks: list[ServiceCheck]


def check_docker() -> ServiceCheck:
    if remote_enabled():
        return ServiceCheck(id='execution',label='Hosted execution',status='ready',detail='Wandbox is configured. Live availability and provider limits were not tested.')
    client = None

    try:
        client = docker.from_env(timeout=3)
        client.ping()

        required_images = [
            "python:3.13-slim",
            "localcodeai-native:1",
            "localcodeai-java:1",
        ]

        missing = []

        for image in required_images:
            try:
                client.images.get(image)
            except ImageNotFound:
                missing.append(image)

        if missing:
            return ServiceCheck(
                id="docker",
                label="Docker runner",
                status="missing",
                detail="Missing images: " + ", ".join(missing),
            )

        return ServiceCheck(
            id="docker",
            label="Docker runner",
            status="ready",
            detail=(
                "Docker is reachable and all three execution images "
                "are installed. This check does not execute a program."
            ),
        )

    except DockerException:
        return ServiceCheck(
            id="docker",
            label="Docker runner",
            status="unavailable",
            detail="Docker is unavailable. Open Docker Desktop.",
        )

    finally:
        if client is not None:
            client.close()


async def check_ollama() -> list[ServiceCheck]:
    if ai_provider.PROVIDER == 'gemini':
        configured = bool(ai_provider.GEMINI_API_KEY)
        return [ServiceCheck(id='gemini',label='Google Gemini',status='ready' if configured else 'missing',detail='Server key configured. Generation and free-tier quota were not tested.' if configured else 'The server needs GEMINI_API_KEY.'),ServiceCheck(id='model',label='Coding model',status='ready' if configured else 'missing',detail=f'{ai_provider.GEMINI_MODEL} is configured; availability was not tested.')]
    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(5.0, connect=3.0),
            trust_env=False,
        ) as client:
            response = await client.get(
                "http://127.0.0.1:11434/api/tags"
            )
            response.raise_for_status()
            data = response.json()

        if not isinstance(data, dict):
            raise ValueError("Invalid Ollama response")

        models = data.get("models")

        if not isinstance(models, list):
            raise ValueError("Invalid Ollama model list")

        installed = {
            item.get("name")
            for item in models
            if isinstance(item, dict)
            and isinstance(item.get("name"), str)
        }

        model_available = MODEL in installed

        return [
            ServiceCheck(
                id="ollama",
                label="Ollama service",
                status="ready",
                detail="The local Ollama API is reachable.",
            ),
            ServiceCheck(
                id="model",
                label="Coding model",
                status="ready" if model_available else "missing",
                detail=(
                    f"{MODEL} is installed. Generation was not tested."
                    if model_available
                    else f"Download the model using: ollama pull {MODEL}"
                ),
            ),
        ]

    except (httpx.HTTPError, ValueError):
        return [
            ServiceCheck(
                id="ollama",
                label="Ollama service",
                status="unavailable",
                detail="Could not read the local Ollama API. Check Ollama.",
            ),
            ServiceCheck(
                id="model",
                label="Coding model",
                status="unavailable",
                detail=(
                    "Model availability could not be checked "
                    "because Ollama is unavailable."
                ),
            ),
        ]


async def get_readiness() -> ReadinessResult:
    docker_check, ollama_checks = await asyncio.gather(
        asyncio.to_thread(check_docker),
        check_ollama(),
    )

    return ReadinessResult(
        checks=[
            ServiceCheck(
                id="backend",
                label="Backend API",
                status="ready",
                detail="The LocalCodeAI backend is responding.",
            ),
            *ollama_checks,
            docker_check,
        ]
    )