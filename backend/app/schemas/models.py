from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Id = Annotated[int, Field(gt=0, le=9999999999)]
Quantity = Annotated[int, Field(gt=0, le=999999999)]
Name = Annotated[str, Field(min_length=1, max_length=100)]
Email = Annotated[str, Field(max_length=150, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")]
Flag = Literal["Y", "N"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Product(Input):
    category_id: Id
    sku: Annotated[str, Field(min_length=1, max_length=30)]
    name: Name
    price: Annotated[Decimal, Field(gt=0, max_digits=10, decimal_places=2)]
    active: Flag = "Y"


class Category(Input):
    name: Annotated[str, Field(min_length=1, max_length=80)]
    department: Literal["Clothing", "Accessories", "Household"]


class Customer(Input):
    name: Name
    email: Email
    phone: Annotated[str, Field(max_length=30)] | None = None


class Employee(Input):
    name: Name
    email: Email
    role: Annotated[str, Field(min_length=1, max_length=60)]
    active: Flag = "Y"


class Discount(Input):
    product_id: Id
    percentage: Annotated[Decimal, Field(gt=0, le=100, max_digits=5, decimal_places=2)]
    starts_on: date
    ends_on: date
    active: Flag = "Y"

    @model_validator(mode="after")
    def validate_dates(self):
        if self.ends_on < self.starts_on:
            raise ValueError("The end date must be on or after the start date.")
        return self


class Replenishment(Input):
    quantity: Quantity


class SaleLine(Input):
    product_id: Id
    quantity: Quantity


class Checkout(Input):
    customer_id: Id
    employee_id: Id
    items: Annotated[list[SaleLine], Field(min_length=1, max_length=100)]

    @model_validator(mode="after")
    def unique_items(self):
        if len({item.product_id for item in self.items}) != len(self.items):
            raise ValueError("Each product may appear once per sale.")
        return self


class ReturnInput(Input):
    sale_id: Id
    product_id: Id
    quantity: Quantity
    reason: Literal["Wrong size", "Changed mind", "Damaged", "Wrong item", "Other"]
    resellable: Flag
