// "Copy" buttons on commands and snippets: one is added to every `[data-copyable]` box (without
// JavaScript there is no button that does nothing). Where the clipboard is refused, the text is
// selected instead, ready for the visitor's own copy.

/** Tells screen readers; the button's own text tells everybody else. */
type Announce = (message: string) => void;

const SHOWN_MS = 1600;

async function copy(box: HTMLElement, button: HTMLButtonElement, say: Announce): Promise<void> {
  const code = box.querySelector('code');
  if (!code) return;
  let done = 'Copied';
  try {
    await navigator.clipboard.writeText(code.textContent ?? '');
  } catch {
    getSelection()?.selectAllChildren(code);
    done = 'Selected';
  }
  button.textContent = done;
  say(done === 'Copied' ? 'Copied to the clipboard' : 'Text selected, copy it with your keyboard');
  setTimeout(() => {
    button.textContent = 'Copy';
  }, SHOWN_MS);
}

export function addCopyButtons(root: ParentNode, say: Announce): void {
  for (const box of root.querySelectorAll<HTMLElement>('[data-copyable]')) {
    if (box.querySelector('.copy')) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'copy';
    button.textContent = 'Copy';
    button.addEventListener('click', () => void copy(box, button, say));
    box.append(button);
  }
}
