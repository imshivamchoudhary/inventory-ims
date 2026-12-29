import pytest
from app.services.unit_converter import (
    UnitConversionError,
    allowed_units_for_product,
    convert_to_base_unit,
)


def test_bulk_sack_to_kg_and_grams_deduction():
    # 1 Sack = 50 kg
    in_kg = convert_to_base_unit(1, "sack", base_unit="kg", bulk_unit="sack", conversion_factor=50.0)
    assert in_kg == 50.0

    # Deduct 500 g -> 0.5 kg
    d1 = convert_to_base_unit(500, "g", base_unit="kg", bulk_unit="sack", conversion_factor=50.0)
    assert d1 == 0.5

    # Deduct 1.5 kg -> 1.5 kg
    d2 = convert_to_base_unit(1.5, "kg", base_unit="kg", bulk_unit="sack", conversion_factor=50.0)
    assert d2 == 1.5

    assert round(in_kg - d1 - d2, 4) == 48.0


def test_litres_to_ml_and_boxes_to_pieces():
    assert convert_to_base_unit(2.5, "litres", base_unit="ml", bulk_unit="litres", conversion_factor=1000) == 2500.0
    assert convert_to_base_unit(2, "box", base_unit="pieces", bulk_unit="boxes", conversion_factor=24) == 48.0
    assert convert_to_base_unit(2, "dozen", base_unit="pieces", bulk_unit="boxes", conversion_factor=24) == 24.0


def test_incompatible_unit_raises():
    with pytest.raises(UnitConversionError):
        convert_to_base_unit(1, "litres", base_unit="kg", bulk_unit="sacks", conversion_factor=50)


def test_allowed_units():
    units = allowed_units_for_product("kg", "sack")
    assert "kg" in units
    assert "g" in units
    assert "sacks" in units
