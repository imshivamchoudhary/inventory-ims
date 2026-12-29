"""Unit Conversion Engine for Universal IMS.

Supports:
1. Product-specific bulk_unit <-> base_unit conversions via `conversion_factor`
   (e.g., 1 sack = 50 kg, 1 box = 24 pieces, 1 tray = 30 pieces).
2. Standard metric and count sub-unit conversions within compatible families:
   - Mass: mg <-> g <-> kg
   - Volume: ml <-> litres (l)
   - Count: pieces (pcs, unit, units) <-> dozen
"""

UNIT_ALIASES = {
    "kilogram": "kg",
    "kilograms": "kg",
    "kgs": "kg",
    "gram": "g",
    "grams": "g",
    "gm": "g",
    "gms": "g",
    "milligram": "mg",
    "milligrams": "mg",
    "litre": "litres",
    "liter": "litres",
    "liters": "litres",
    "l": "litres",
    "ltr": "litres",
    "millilitre": "ml",
    "milliliter": "ml",
    "milliliters": "ml",
    "millilitres": "ml",
    "piece": "pieces",
    "pcs": "pieces",
    "pc": "pieces",
    "unit": "pieces",
    "units": "pieces",
    "doz": "dozen",
    "dozens": "dozen",
    "packet": "packets",
    "pack": "packets",
    "packs": "packets",
    "box": "boxes",
    "carton": "cartons",
    "sack": "sacks",
    "bag": "bags",
    "tray": "trays",
    "bottle": "bottles",
    "tin": "tins",
    "strip": "strips",
    "bundle": "bundles",
}

# Family -> (unit -> factor relative to canonical smallest family unit)
METRIC_FAMILIES = {
    "mass": {"mg": 1.0, "g": 1000.0, "kg": 1_000_000.0},
    "volume": {"ml": 1.0, "litres": 1000.0},
    "count": {"pieces": 1.0, "dozen": 12.0},
}


class UnitConversionError(ValueError):
    pass


def normalize_unit(unit: str | None) -> str:
    if not unit:
        return "pieces"
    cleaned = unit.strip().lower()
    return UNIT_ALIASES.get(cleaned, cleaned)


def _find_family(unit: str) -> tuple[str, float] | None:
    norm = normalize_unit(unit)
    for fam_name, mapping in METRIC_FAMILIES.items():
        if norm in mapping:
            return fam_name, mapping[norm]
    return None


def convert_to_base_unit(
    quantity: float,
    from_unit: str | None,
    base_unit: str,
    bulk_unit: str | None = None,
    conversion_factor: float = 1.0,
) -> float:
    """Convert `quantity` in `from_unit` into `base_unit`.

    Raises UnitConversionError if `from_unit` is incompatible with `base_unit`/`bulk_unit`.
    """
    if quantity < 0:
        raise UnitConversionError("Quantity cannot be negative")
    if conversion_factor <= 0:
        raise UnitConversionError("conversion_factor must be positive")

    norm_base = normalize_unit(base_unit)
    norm_from = normalize_unit(from_unit or base_unit)
    norm_bulk = normalize_unit(bulk_unit) if bulk_unit else None

    if norm_from == norm_base:
        return round(float(quantity), 6)

    if norm_bulk and norm_from == norm_bulk:
        return round(float(quantity) * float(conversion_factor), 6)

    # Check metric / count family conversion to base_unit
    from_fam = _find_family(norm_from)
    base_fam = _find_family(norm_base)
    if from_fam and base_fam and from_fam[0] == base_fam[0]:
        ratio = from_fam[1] / base_fam[1]
        return round(float(quantity) * ratio, 6)

    # Check if from_unit is in the same metric family as bulk_unit (e.g. 0.5 bulk)
    if norm_bulk:
        bulk_fam = _find_family(norm_bulk)
        if from_fam and bulk_fam and from_fam[0] == bulk_fam[0]:
            bulk_qty = float(quantity) * (from_fam[1] / bulk_fam[1])
            return round(bulk_qty * float(conversion_factor), 6)

    raise UnitConversionError(
        f"Cannot convert from '{from_unit}' to product base unit '{base_unit}'"
    )


def allowed_units_for_product(base_unit: str, bulk_unit: str | None = None) -> list[str]:
    """Return all units accepted for input/deduction on a product."""
    norm_base = normalize_unit(base_unit)
    units = [norm_base]

    base_fam = _find_family(norm_base)
    if base_fam:
        for u in METRIC_FAMILIES[base_fam[0]].keys():
            if u not in units:
                units.append(u)

    if bulk_unit:
        norm_bulk = normalize_unit(bulk_unit)
        if norm_bulk not in units:
            units.append(norm_bulk)

    return units
