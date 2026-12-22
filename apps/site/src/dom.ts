// Small DOM helpers the page modules share: a required element, and the line screen readers hear.

export function must<T extends HTMLElement = HTMLElement>(
  sel: string,
  root: ParentNode = document,
): T {
  const node = root.querySelector<T>(sel);
  if (!node) throw new Error(`page markup is missing ${sel}`);
  return node;
}

/** Say `message` in the page's status region (nothing visible changes). */
export function announce(message: string): void {
  must('[data-announce]').textContent = message;
}
