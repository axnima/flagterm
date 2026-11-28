import { stdin, stdout } from 'node:process';
import { clearScreenDown, cursorTo, emitKeypressEvents, moveCursor } from 'node:readline';
import type { ReadStream, WriteStream } from 'node:tty';

export class MenuCancelled extends Error {}

export function chooseOption<T>(
  question: string,
  options: readonly T[],
  label: (option: T) => string = String,
  input: ReadStream = stdin,
  output: WriteStream = stdout
): Promise<T> {
  const labels = options.map(label);
  let selected = 0;
  let drawn = 0;

  function draw() {
    if (drawn) moveCursor(output, 0, -drawn);
    cursorTo(output, 0);
    clearScreenDown(output);
    const capacity = Math.max(1, (output.rows || 24) - 5);
    const start = Math.min(Math.max(0, selected - capacity + 1), Math.max(0, labels.length - capacity));
    const width = Math.max(1, (output.columns || 80) - 4);
    const rows = labels.slice(start, start + capacity).map((item, index) =>
      (start + index === selected ? '❯ ' : '  ') + item.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, width)
    );
    output.write(rows.join('\n') + '\n');
    drawn = rows.length;
  }

  output.write(`\n${question}\nUse ↑/↓ to move, Enter to select, Esc to cancel.\n`);
  const wasRaw = input.isRaw;
  emitKeypressEvents(input);
  input.setRawMode(true);
  draw();

  return new Promise((resolve, reject) => {
    function cleanup() {
      input.off('keypress', onKey);
      input.off('end', onEnd);
      input.setRawMode(Boolean(wasRaw));
      input.pause();
    }

    function onEnd() {
      cleanup();
      reject(new MenuCancelled());
    }

    function onKey(_value: string, key: { name?: string; ctrl?: boolean } = {}) {
      if (key.name === 'escape' || (key.ctrl && ['c', 'd'].includes(key.name ?? ''))) {
        onEnd();
      } else if (key.name === 'return' || key.name === 'enter') {
        cleanup();
        resolve(options[selected]);
      } else if (key.name === 'up' || key.name === 'down') {
        selected = (selected + (key.name === 'up' ? -1 : 1) + options.length) % options.length;
        draw();
      }
    }
    input.on('end', onEnd);
    input.on('keypress', onKey);
    input.resume();
  });
}
