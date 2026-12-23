
import json
import re
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
LOCALES_DIR = ROOT / "src" / "i18n" / "locales"

LOCALES = ["en", "ru", "de", "fr", "es", "zh-CN"]

PLACEHOLDER_PATTERN = re.compile(
    r"\{\{.*?\}\}|\{[a-zA-Z_][a-zA-Z0-9_]*\}|\$\{.*?\}|%[sdif]"
)


class DuplicateKeyError(ValueError):
    pass


def detect_duplicate_keys(pairs):
    result = {}

    for key, value in pairs:
        if key in result:
            raise DuplicateKeyError(f"Duplicate key: {key}")
        result[key] = value

    return result


def load_locale(locale):
    path = LOCALES_DIR / f"{locale}.json"

    if not path.exists():
        print(f"[ERROR] Missing file: {path}")
        return None

    try:
        with path.open("r", encoding="utf-8") as file:
            data = json.load(
                file,
                object_pairs_hook=detect_duplicate_keys
            )

        if not isinstance(data, dict):
            print(f"[ERROR] {locale}.json must contain a JSON object")
            return None

        return data

    except DuplicateKeyError as error:
        print(f"[ERROR] {locale}.json: {error}")
    except json.JSONDecodeError as error:
        print(
            f"[ERROR] {locale}.json: "
            f"Invalid JSON at line {error.lineno}, column {error.colno}: "
            f"{error.msg}"
        )
    except OSError as error:
        print(f"[ERROR] Cannot read {locale}.json: {error}")

    return None


def get_placeholders(value):
    return sorted(PLACEHOLDER_PATTERN.findall(value))


def main():
    print("=" * 60)
    print("EO3 LOCALIZATION CHECK")
    print("=" * 60)

    dictionaries = {}
    errors = 0
    warnings = 0

    # Load all locale files.
    print("\n[1] Checking JSON files...")

    for locale in LOCALES:
        data = load_locale(locale)

        if data is not None:
            dictionaries[locale] = data
            print(f"[OK] {locale}.json")
        else:
            errors += 1

    if "en" not in dictionaries:
        print("\n[FATAL] English dictionary is unavailable.")
        sys.exit(1)

    english = dictionaries["en"]
    english_keys = set(english.keys())

    # Compare locale keys with English.
    print("\n[2] Checking translation keys...")

    for locale, data in dictionaries.items():
        if locale == "en":
            continue

        locale_keys = set(data.keys())
        missing = sorted(english_keys - locale_keys)
        extra_keys = locale_keys - english_keys

        # Russian requires additional plural forms that English does not use.
        if locale == "ru":
            extra_keys = {
                key
                for key in extra_keys
                if not (
                    key.endswith((".few", ".many"))
                    and (
                        f"{key.rsplit('.', 1)[0]}.one" in english_keys
                        or f"{key.rsplit('.', 1)[0]}.other" in english_keys
                    )
                )
            }

        extra = sorted(extra_keys)

        if missing:
            print(f"\n[WARNING] {locale}: missing {len(missing)} keys")
            for key in missing:
                print(f"  Missing: {key}")
            warnings += len(missing)

        if extra:
            print(f"\n[WARNING] {locale}: {len(extra)} unknown keys")
            for key in extra:
                print(f"  Extra: {key}")
            warnings += len(extra)

        if not missing and not extra:
            print(f"[OK] {locale}: keys match English")

    # Check empty translations and placeholders.
    print("\n[3] Checking translation values...")

    for locale, data in dictionaries.items():
        if locale == "en":
            continue

        for key in sorted(english_keys & set(data.keys())):
            english_value = english[key]
            translated_value = data[key]

            if not isinstance(english_value, str):
                continue

            if not isinstance(translated_value, str):
                print(
                    f"[WARNING] {locale}: non-string value for key '{key}'"
                )
                warnings += 1
                continue

            if not translated_value.strip():
                print(f"[WARNING] {locale}: empty translation for '{key}'")
                warnings += 1
                continue

            english_placeholders = get_placeholders(english_value)
            translated_placeholders = get_placeholders(translated_value)

            if english_placeholders != translated_placeholders:
                print(f"\n[ERROR] {locale}: placeholder mismatch in '{key}'")
                print(f"  English:    {english_placeholders}")
                print(f"  Translation: {translated_placeholders}")
                errors += 1

    # Summary.
    print("\n" + "=" * 60)
    print("SUMMARY")
    print("=" * 60)
    print(f"Loaded dictionaries: {len(dictionaries)}/{len(LOCALES)}")
    print(f"Errors:   {errors}")
    print(f"Warnings: {warnings}")

    if errors:
        print("\n[FAILED] Localization check found errors.")
        sys.exit(1)

    if warnings:
        print("\n[WARNING] Check completed with warnings.")
        sys.exit(0)

    print("\n[SUCCESS] All checks passed.")


if __name__ == "__main__":
    main()
