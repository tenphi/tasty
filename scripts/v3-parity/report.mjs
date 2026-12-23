/** Compares what the two sides rendered, and prints the differences. */

const SHOWN_PER_OUTPUT = 5;

/** Characters of an item, and of the text on each side of a difference. */
const ITEM_LENGTH = 300;
const CONTEXT_LENGTH = 60;

export class Report {
  #sides;
  #outputs = new Map();

  constructor(sides) {
    this.#sides = sides;
  }

  /** One for each kind of output: its size, and the items that differ. */
  get outputs() {
    return [...this.#outputs.values()];
  }

  get differences() {
    return this.outputs.reduce(
      (total, { differences }) => total + differences.length,
      0,
    );
  }

  /** Takes a list of `{ output, item, text }` from each side. */
  compare(...results) {
    const [expected, actual] = results.map((texts, index) =>
      indexTexts(texts, this.#sides[index]),
    );

    for (const key of new Set([...expected.keys(), ...actual.keys()])) {
      const { output: name, item } = expected.get(key) ?? actual.get(key);
      const texts = [expected.get(key)?.text, actual.get(key)?.text];

      const output = this.#getOutput(name);
      output.texts += 1;
      output.characters += texts[0]?.length ?? 0;
      if (texts[0] !== texts[1]) output.differences.push({ item, texts });
    }
  }

  print() {
    for (const { name, differences } of this.outputs) {
      for (const { item, texts } of differences.slice(0, SHOWN_PER_OUTPUT)) {
        console.log(`\n${name}: ${shorten(item, ITEM_LENGTH)}`);
        this.#printDifference(...texts);
      }
      const hidden = differences.length - SHOWN_PER_OUTPUT;
      if (hidden > 0) console.log(`\n${name}: ${hidden} more`);
    }

    console.log();
    for (const { name, texts, characters, differences } of this.outputs) {
      console.log(
        name.padEnd(26),
        `${texts} texts`.padStart(12),
        `${(characters / 1e6).toFixed(1)} MB`.padStart(9),
        `${differences.length} differences`.padStart(18),
      );
    }
  }

  #getOutput(name) {
    let output = this.#outputs.get(name);
    if (!output) {
      output = { name, texts: 0, characters: 0, differences: [] };
      this.#outputs.set(name, output);
    }
    return output;
  }

  /** Each side's text around the first character that differs. */
  #printDifference(expected, actual) {
    let start = 0;
    if (expected !== undefined && actual !== undefined) {
      while (expected[start] === actual[start]) start += 1;
    }

    for (const [side, text] of [
      [this.#sides[0], expected],
      [this.#sides[1], actual],
    ]) {
      const excerpt = text?.slice(
        Math.max(0, start - CONTEXT_LENGTH),
        start + CONTEXT_LENGTH,
      );
      console.log(
        `  ${side.name.padEnd(8)}`,
        excerpt === undefined ? '(not rendered)' : JSON.stringify(excerpt),
      );
    }
  }
}

/** Texts by output and item. Only the names of the packages may differ. */
function indexTexts(texts, { packages }) {
  return new Map(
    texts.map(({ output, item, text }) => [
      `${output}\n${item}`,
      {
        output,
        item,
        text: packages.reduce(
          (result, name) => result.replaceAll(name, '<package>'),
          text,
        ),
      },
    ]),
  );
}

function shorten(text, length) {
  return text.length > length ? `${text.slice(0, length)}…` : text;
}
