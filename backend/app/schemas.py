"""Shared Pydantic models. JSON is camelCase to match the frontend; Python stays snake_case."""
from datetime import date

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class RegisterRequest(CamelModel):
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=6, max_length=72)
    confirm_password: str

    @field_validator("password")
    @classmethod
    def bcrypt_limit(cls, value: str) -> str:
        if len(value.encode()) > 72:
            raise ValueError("Password is too long")
        return value


class LoginRequest(CamelModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=72)


class UserOut(CamelModel):
    name: str
    email: str
    role: str
    is_guest: bool
    provider: str


class AuthResponse(CamelModel):
    token: str
    user: UserOut


class AdminStepResponse(CamelModel):
    step: str
    pending_token: str


class GoogleLoginRequest(CamelModel):
    id_token: str = Field(min_length=10)


class AdminVerifyRequest(CamelModel):
    pending_token: str = Field(min_length=10)
    id_token: str = Field(min_length=10)


class MeResponse(CamelModel):
    user: UserOut
    total_stars: int
    win_streak: int
    loss_streak: int
    tier: str
    next_tier: str | None
    progress_pct: int


class Tier(CamelModel):
    name: str = Field(min_length=1, max_length=50)
    min: int = Field(ge=0)


class ConfigUpdate(CamelModel):
    pass_target: int = Field(ge=10, le=100)
    win_streak_trigger: int = Field(ge=2)
    loss_streak_trigger: int = Field(ge=2)
    min_questions: int = Field(ge=5)
    countdown_minutes: int = Field(ge=1)
    announcement: str = ""
    maintenance_mode: bool = False
    tiers: list[Tier] = Field(min_length=1)

    @field_validator("tiers")
    @classmethod
    def tiers_ordered(cls, value: list[Tier]) -> list[Tier]:
        if value[0].min != 0:
            raise ValueError("First tier must start at 0")
        for previous, current in zip(value, value[1:]):
            if current.min - previous.min < 5:
                raise ValueError("Tier minimums must increase by at least 5")
        return value


class SeasonCreate(CamelModel):
    name: str = Field(min_length=1, max_length=100)
    duration_years: int = Field(ge=0)
    duration_months: int = Field(ge=0, le=11)

    @model_validator(mode="after")
    def duration_positive(self) -> "SeasonCreate":
        if self.duration_years + self.duration_months <= 0:
            raise ValueError("Season duration must be greater than zero")
        return self


class SubjectCreate(CamelModel):
    name: str = Field(min_length=1, max_length=100)
    credit_hours: int | None = Field(default=None, gt=0)


SKILLS = {"calculation", "language", "problem_solving", "memorization"}


class GeneratedQuestion(CamelModel):
    question: str = Field(min_length=1)
    options: list[str] | None = None
    correct_answer: str = Field(min_length=1)
    explanation: str = ""
    skill_tested: str

    @model_validator(mode="after")
    def check(self) -> "GeneratedQuestion":
        if self.skill_tested not in SKILLS:
            raise ValueError(f"skillTested must be one of {sorted(SKILLS)}")
        if self.options is not None and (len(self.options) != 4 or self.correct_answer not in "ABCD"):
            raise ValueError("MCQ questions need exactly 4 options and an A-D answer")
        return self


class GeneratedQuestions(CamelModel):
    questions: list[GeneratedQuestion] = Field(min_length=1)


class DrillAnswer(CamelModel):
    question_id: str
    answer: str = ""


class DrillSubmit(CamelModel):
    answers: list[DrillAnswer]
    time_spent_seconds: int = Field(ge=0)
    auto_submitted: bool = False


class ExamResultCreate(CamelModel):
    subject_name: str = Field(min_length=1, max_length=200)
    score: float = Field(ge=0)
    max_score: float = Field(gt=0)
    exam_date: str = Field(min_length=8)
    source: str

    @field_validator("source")
    @classmethod
    def valid_source(cls, value: str) -> str:
        if value not in ("previous", "system"):
            raise ValueError("source must be previous or system")
        return value

    @field_validator("exam_date")
    @classmethod
    def valid_date(cls, value: str) -> str:
        date.fromisoformat(value)
        return value

    @model_validator(mode="after")
    def score_below_max(self) -> "ExamResultCreate":
        if self.score > self.max_score:
            raise ValueError("score must not be above maxScore")
        return self


class WeaknessRecordCreate(CamelModel):
    subject_id: str | None = None
    subject_name: str | None = None
    type: str
    validated: bool = False

    @field_validator("type")
    @classmethod
    def valid_type(cls, value: str) -> str:
        if value not in SKILLS:
            raise ValueError(f"type must be one of {sorted(SKILLS)}")
        return value

    @model_validator(mode="after")
    def has_subject(self) -> "WeaknessRecordCreate":
        if not self.subject_id and not (self.subject_name or "").strip():
            raise ValueError("subjectId or subjectName is required")
        return self


class WeaknessRecordUpdate(CamelModel):
    type: str | None = None
    validated: bool | None = None

    @field_validator("type")
    @classmethod
    def valid_type(cls, value: str | None) -> str | None:
        if value is not None and value not in SKILLS:
            raise ValueError(f"type must be one of {sorted(SKILLS)}")
        return value


class AdminUserUpdate(CamelModel):
    role: str | None = None
    status: str | None = None

    @field_validator("role")
    @classmethod
    def valid_role(cls, value: str | None) -> str | None:
        if value is not None and value not in ("admin", "student"):
            raise ValueError("role must be admin or student")
        return value

    @field_validator("status")
    @classmethod
    def valid_status(cls, value: str | None) -> str | None:
        if value is not None and value not in ("active", "suspended"):
            raise ValueError("status must be active or suspended")
        return value

    @model_validator(mode="after")
    def not_empty(self) -> "AdminUserUpdate":
        if self.role is None and self.status is None:
            raise ValueError("Provide role or status")
        return self


class ProfileUpdate(CamelModel):
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(min_length=3, max_length=254)


class PasswordUpdate(CamelModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=6, max_length=72)


class PreferencesUpdate(CamelModel):
    default_format: str
    default_timer: bool
    daily_reminder: bool
