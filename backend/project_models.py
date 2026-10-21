from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


Language = Literal["python", "c", "cpp", "java"]


class ProjectContent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=100)
    language: Language
    code: str = Field(max_length=20000)
    stdin: str = Field(default="", max_length=10000)

    @field_validator("name", mode="before")
    @classmethod
    def clean_name(cls, value):
        if isinstance(value, str):
            return value.strip()

        return value


class ProjectCreate(ProjectContent):
    pass


class ProjectUpdate(ProjectContent):
    # Prevent an older open copy from overwriting a newer saved version.
    expected_version: int = Field(ge=1)


class ProjectSummary(BaseModel):
    id: str
    name: str
    language: Language
    version: int
    created_at: datetime
    updated_at: datetime


class ProjectDetail(ProjectSummary):
    code: str
    stdin: str