/** Type `text` at the cursor: keeps undo working and fires the box's input handler. */
export function insertText(box: HTMLTextAreaElement, text: string): void {
  box.focus();
  if (document.execCommand("insertText", false, text)) return;
  box.setRangeText(text, box.selectionStart, box.selectionEnd, "end");
  box.dispatchEvent(new Event("input", { bubbles: true }));
}
