"""One disk policy for launch admission, warnings and maintenance."""

from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class DiskPolicy(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)

    mode: Literal["used_percent", "free_gib"]
    warning: int = Field(ge=1, le=1048576)
    danger: int = Field(ge=1, le=1048576)
    critical: int = Field(ge=1, le=1048576)

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.mode == "used_percent":
            if not self.warning < self.danger < self.critical <= 100:
                raise ValueError("Require increasing percentages up to 100")
        elif not self.warning > self.danger > self.critical:
            raise ValueError("Require decreasing amounts of free space")
        return self

    def state(self, used_percent: float, free_bytes: int) -> str:
        for level, threshold in (
            ("CRITICAL", self.critical),
            ("RED", self.danger),
            ("YELLOW", self.warning),
        ):
            if self.mode == "free_gib":
                if free_bytes <= threshold * 1024**3:
                    return level
            elif used_percent >= threshold:
                return level
        return "GREEN"


DEFAULT_DISK_POLICY = DiskPolicy(mode="used_percent", warning=70, danger=85, critical=92)
