"""Strict JSON trip validation with an injected UTC clock; no provider access."""

import math
import re
from datetime import UTC, datetime, timedelta

from rest_framework import serializers


class StrictSerializer(serializers.Serializer):
    def to_internal_value(self, data: object) -> dict:
        if not isinstance(data, dict):
            raise serializers.ValidationError(
                {"non_field_errors": ["Expected an object."]}
            )
        unknown = data.keys() - self.fields.keys()
        if unknown:
            raise serializers.ValidationError(
                {key: ["Unknown field."] for key in sorted(unknown)}
            )
        return super().to_internal_value(data)


class JsonInteger(serializers.IntegerField):
    def to_internal_value(self, data: object) -> int:
        if type(data) is not int:
            self.fail("invalid")
        return super().to_internal_value(data)


class Coordinates(serializers.Field):
    def to_internal_value(self, data: object) -> tuple[float, float]:
        if (
            not isinstance(data, list)
            or len(data) != 2
            or any(
                type(n) not in (int, float)
                or (type(n) is float and not math.isfinite(n))
                for n in data
            )
            or not -180 <= data[0] <= 180
            or not -90 <= data[1] <= 90
        ):
            raise serializers.ValidationError("Use finite [longitude, latitude].")
        return (float(data[0]), float(data[1]))

    def to_representation(self, value: tuple[float, float]) -> list[float]:
        return list(value)


class PlaceSerializer(StrictSerializer):
    label = serializers.CharField(max_length=200, allow_blank=False)
    coordinates = Coordinates()

    def to_internal_value(self, data: object) -> dict:
        if (
            isinstance(data, dict)
            and "label" in data
            and not isinstance(data["label"], str)
        ):
            raise serializers.ValidationError({"label": ["Use a text label."]})
        return super().to_internal_value(data)

    def validate_label(self, value: str) -> str:
        return value.strip()


class Departure(serializers.Field):
    def to_internal_value(self, data: object) -> datetime:
        if not isinstance(data, str) or not re.fullmatch(
            r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?"
            r"(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)",
            data,
        ):
            raise serializers.ValidationError("Use an ISO timestamp with a UTC offset.")
        try:
            return datetime.fromisoformat(data).astimezone(UTC)
        except (ValueError, OverflowError):
            raise serializers.ValidationError("Invalid departure timestamp.") from None

    def to_representation(self, value: datetime) -> str:
        return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


class TripSerializer(StrictSerializer):
    origin = PlaceSerializer()
    destination = PlaceSerializer()
    departure_time = Departure()
    load_weight_lb = JsonInteger(min_value=0, max_value=100_000)
    checkpoint_interval_miles = JsonInteger(default=25)

    def validate_checkpoint_interval_miles(self, value: int) -> int:
        if value not in (10, 25, 50):
            raise serializers.ValidationError("Choose 10, 25 or 50 miles.")
        return value

    def validate_departure_time(self, value: datetime) -> datetime:
        now: datetime = self.context["now"]
        if now.utcoffset() is None:
            raise ValueError("The injected clock must be timezone-aware.")
        if not now <= value <= now + timedelta(hours=48):
            raise serializers.ValidationError(
                "Choose a departure from now to 48h ahead."
            )
        return value

    def validate(self, attrs: dict) -> dict:
        if attrs["origin"]["coordinates"] == attrs["destination"]["coordinates"]:
            raise serializers.ValidationError(
                {"destination": ["Choose a destination different from the origin."]}
            )
        return attrs
