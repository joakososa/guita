// Builds the screens as text, escaping by itself everything that is not already HTML made here.

class Html {
  constructor(text) {
    this.text = text;
  }
}

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function toText(value) {
  if (value instanceof Html) return value.text;
  if (Array.isArray(value)) return value.map(toText).join("");
  if (value === null || value === undefined || value === false) return "";
  return String(value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

/** html`<b>${text}</b>`: lists are joined, and null and false leave nothing. */
export const html = (parts, ...values) => new Html(parts.reduce((result, part, i) => result + toText(values[i - 1]) + part));

export const put = (element, content) => {
  element.innerHTML = toText(content);
};
