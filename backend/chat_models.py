from backend import ai_provider
import httpx
from pydantic import BaseModel

from backend.ai_service import MODEL


class InstalledModels(BaseModel):
    models: list[str]
    default_model: str = MODEL


async def list_chat_models() -> InstalledModels:
    if ai_provider.PROVIDER == 'gemini':
        if not ai_provider.GEMINI_API_KEY:
            raise RuntimeError('Cloud AI is not configured. The server needs GEMINI_API_KEY.')
        return InstalledModels(models=[ai_provider.GEMINI_MODEL],default_model=ai_provider.GEMINI_MODEL)
    try:
        async with httpx.AsyncClient(timeout=5, trust_env=False) as client:
            response = await client.get("http://127.0.0.1:11434/api/tags")
            response.raise_for_status()
            data = response.json()
        if not isinstance(data, dict) or not isinstance(data.get("models"), list):
            raise ValueError("Invalid model list")
        names = set()
        for item in data["models"]:
            if not isinstance(item, dict):
                continue
            name = item.get("name")
            if (not isinstance(name, str) or not name.strip() or len(name) > 128
                or item.get("remote_host") or item.get("remote_model") or "cloud" in name.lower()):
                continue
            capabilities = item.get("capabilities")
            if isinstance(capabilities, list) and "completion" not in capabilities:
                continue
            names.add(name)
        return InstalledModels(models=sorted(names))
    except (httpx.HTTPError, ValueError) as error:
        raise RuntimeError("Could not list local models. Check Ollama is running, then refresh.") from error
