import { Validator } from "@cfworker/json-schema";

import schema from "../contract/deck.schema.json" with { type: "json" };

/** @typedef {{path: string, message: string}} DeckError */
/** @typedef {{valid: boolean, errors: DeckError[]}} DeckVerdict */
/** @typedef {{type: string, number: number, caveat?: string}} SlidePosition */

const deckSchema = /** @type {import("@cfworker/json-schema").Schema} */ (
  /** @type {unknown} */ (schema)
);
const validator = new Validator(deckSchema, "2020-12", false);
const sequence = schema.properties.slides["x-slideSequence"];
const errorWrappers = new Set(["$ref", "allOf", "if", "items", "properties"]);

/**
 * Validate a decoded JSON deck and return reasons with JSON Pointer paths.
 * @param {unknown} candidate
 * @returns {DeckVerdict}
 */
export function checkDeck(candidate) {
  const result = validator.validate(candidate);
  if (!result.valid) {
    const errors = result.errors
      .filter(({ keyword }) => !errorWrappers.has(keyword))
      .map(({ instanceLocation, keyword, error }) => {
        const path = instanceLocation.slice(1);
        if (keyword === "required") {
          // The validator reports the containing object and names the missing field in its message.
          const field = /^Instance does not have required property "(.+)"[.]$/.exec(error)?.[1];
          if (field) {
            const token = field.replaceAll("~", "~0").replaceAll("/", "~1");
            return { path: `${path}/${token}`, message: `'${field}' is required.` };
          }
        }
        return { path, message: error };
      });
    return { valid: false, errors };
  }

  const { slides } = /** @type {{slides: SlidePosition[]}} */ (candidate);
  /** @type {DeckError[]} */
  const errors = [];
  if (slides[0]?.type !== sequence.firstType) {
    errors.push({
      path: "/slides",
      message: `A deck must start with a ${sequence.firstType} slide.`,
    });
  }
  if (slides.at(-1)?.type !== sequence.lastType) {
    errors.push({
      path: "/slides",
      message: `A deck must end with an ${sequence.lastType} slide.`,
    });
  }
  if (!slides.some((slide) => slide.type === sequence.requiredType) && !slides.at(-1)?.caveat) {
    errors.push({
      path: "/slides",
      message: `A deck must include a ${sequence.requiredType} slide or a caveat in the outro.`,
    });
  }
  for (const [index, slide] of slides.entries()) {
    const number = sequence.firstNumber + index;
    if (slide.number !== number) {
      errors.push({
        path: `/slides/${index}/number`,
        message: `Expected slide number ${number}.`,
      });
    }
  }
  return { valid: errors.length === 0, errors };
}
