from datetime import date
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    model_validator,
)

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=90)]
Phone = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\+?[0-9 ()-]{7,22}$")]
Password = Annotated[str, StringConstraints(min_length=10, max_length=128)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Status = Literal["published", "rejected", "pending", "inactive"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Credentials(Strict):
    email: EmailStr
    password: Password


class Registration(Credentials):
    name: Name
    role: Literal["buyer", "seller"] = "buyer"
    phone: Phone | None = None


class Profile(Strict):
    name: Name
    phone: Phone | None = None
    bio: str | None = Field(None, max_length=1000)


class PasswordChange(Strict):
    current: Password
    password: Password


class Filters(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)
    q: str | None = Field(None, max_length=120)
    district: Short | None = None
    microdistrict: Short | None = None
    price_min: int | None = Field(None, ge=0, le=10**14)
    price_max: int | None = Field(None, ge=0, le=10**14)
    area_min: float | None = Field(None, ge=0, le=10**6)
    area_max: float | None = Field(None, ge=0, le=10**6)
    rooms: int | None = Field(None, ge=1, le=100)
    floor: int | None = Field(None, ge=1, le=300)
    floors: int | None = Field(None, ge=1, le=300)
    year: int | None = Field(None, ge=1800, le=2200)
    building: Short | None = None
    renovation: Short | None = None
    source: Literal["csv", "seller"] | None = None
    seller_id: int | None = Field(None, ge=1, le=2147483647)
    below_median: bool | None = None
    sort: Literal["new", "low", "high", "area", "ppm_low", "ppm_high"] = "new"
    page: int = Field(1, ge=1, le=1000000)
    size: int = Field(12, ge=1, le=48)

    @model_validator(mode="after")
    def ranges(self):
        for lo, hi in ((self.price_min, self.price_max), (self.area_min, self.area_max)):
            if lo is not None and hi is not None and lo > hi:
                raise ValueError("Минимум не может быть больше максимума")
        return self


class Listing(Strict):
    title: str = Field(min_length=4, max_length=160)
    description: str | None = Field(None, max_length=6000)
    price: int = Field(gt=0, le=10**13)
    rooms: int = Field(ge=1, le=100)
    area: float = Field(gt=0, le=100000)
    year: int | None = Field(None, ge=1800, le=date.today().year + 10)
    floor: int | None = Field(None, ge=1, le=300)
    floors: int | None = Field(None, ge=1, le=300)
    district: Short | None = None
    microdistrict: Short | None = None
    address: str | None = Field(None, max_length=220)
    building: Short | None = None
    renovation: Short | None = None
    furniture: Short | None = None
    bathroom: Short | None = None
    mortgage: Short | None = None
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    keep: list[int] = Field(default_factory=list, max_length=12)
    main: int = Field(0, ge=0, le=11)
    revision: int | None = Field(None, gt=0)


class Action(Strict):
    status: Status
    note: str | None = Field(None, max_length=500)
    revision: int = Field(gt=0)


class Message(Strict):
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=1600)]


class Account(Strict):
    enabled: bool


class Reply(Strict):
    status: Literal["answered", "closed", "new"]
    reply: str | None = Field(None, max_length=1600)


class SiteOptions(Strict):
    support_email: EmailStr | None = None
    notice: str | None = Field(None, max_length=250)
