from backend import ai_provider
import json
from typing import Literal

import httpx
from pydantic import BaseModel, Field, ValidationError


Language = Literal["python", "c", "cpp", "java"]

MODEL = ai_provider.default_model()
OLLAMA_URL = "http://127.0.0.1:11434/api/chat"


class GeneratedCode(BaseModel):
    code: str = Field(min_length=1, max_length=20000)
    explanation: str = Field(min_length=1, max_length=12000)


async def generate_code(language: Language, prompt: str) -> GeneratedCode:
    schema = GeneratedCode.model_json_schema()

    system_message = (
        "You are a coding assistant for a local single-file editor. "
        f"Generate code only for this language: {language}. "
        "Return a JSON object containing code and explanation. "
        "The code field must contain plain source code, without Markdown fences. "
        "Use only the language standard library. "
        "Read program input from standard input and write results to standard output. "
        "For Java, use public class Main without a package declaration. "
        "For C, target C17. For C++, target C++17. "
        "Explain the solution and any assumptions briefly. "
        "Do not claim the code has been executed or tested. "
        "You have no tools and cannot access files or run commands. "
        "Keep the solution concise. "
        f"Required response schema: {json.dumps(schema)}"
    )

    if ai_provider.PROVIDER == 'gemini':
        data = await ai_provider.gemini_response(system_message, [{'role':'user','content':prompt}], schema=schema)
    else:
        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(180.0, connect=5.0),
                trust_env=False,
            ) as client:
                response = await client.post(
                    OLLAMA_URL,
                    json={
                        "model": MODEL,
                        "stream": False,
                        "format": schema,
                        "messages": [
                            {
                                "role": "system",
                                "content": system_message,
                            },
                            {
                                "role": "user",
                                "content": prompt,
                            },
                        ],
                        "options": {
                            "temperature": 0.1,
                            "num_ctx": 4096,
                            "num_predict": 2048,
                        },
                    },
                )

                if response.status_code == 404:
                    raise RuntimeError(
                        "The coding model was not found. "
                        "Check qwen2.5-coder:7b is installed in Ollama."
                    )

                response.raise_for_status()
                data = response.json()

        except httpx.TimeoutException as error:
            raise RuntimeError(
                "The local AI took too long to respond. "
                "Try a shorter request."
            ) from error

        except httpx.ConnectError as error:
            raise RuntimeError(
                "Could not connect to Ollama. Open Ollama and try again."
            ) from error

        except httpx.HTTPError as error:
            raise RuntimeError(
                "Ollama could not complete the generation request."
            ) from error

        except ValueError as error:
            raise RuntimeError(
                "Ollama returned an unreadable response."
            ) from error

    if not isinstance(data, dict) or data.get("done") is not True:
        raise RuntimeError("Ollama returned an incomplete response.")

    if data.get("done_reason") == "length":
        raise RuntimeError(
            "The generated response reached its length limit. "
            "Ask for a smaller program."
        )

    message = data.get("message")

    if not isinstance(message, dict):
        raise RuntimeError("Ollama returned no generated message.")

    content = message.get("content")

    if not isinstance(content, str):
        raise RuntimeError("Ollama returned no generated text.")

    try:
        result = GeneratedCode.model_validate_json(content)
    except ValidationError as error:
        raise RuntimeError(
            "The model returned an invalid code response. Try again."
        ) from error

    if not result.code.strip() or not result.explanation.strip():
        raise RuntimeError(
            "The model returned empty code or an empty explanation."
        )

    return result