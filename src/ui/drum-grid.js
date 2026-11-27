import { DRUMS } from '../core/sounds.js';

// toggle cells for the sequencer pattern, with a playhead
export const mountDrumGrid = (container, drums) => {
  const cells = DRUMS.map((name, kind) => {
    const row = document.createElement('div');
    row.className = 'drum-row';
    const label = document.createElement('span');
    label.className = 'drum-label';
    label.textContent = name;
    row.append(label);
    const buttons = drums.pattern[kind].map((_, step) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'drum-cell';
      cell.setAttribute('aria-label', `${name} step ${step + 1}`);
      cell.addEventListener('click', () => drums.toggle(kind, step));
      row.append(cell);
      return cell;
    });
    container.append(row);
    return buttons;
  });

  const render = () =>
    cells.forEach((row, kind) =>
      row.forEach((cell, step) =>
        cell.setAttribute('aria-pressed', drums.pattern[kind][step])
      )
    );
  drums.addEventListener('change', render);
  drums.addEventListener('step', ({ detail }) =>
    cells.forEach(row =>
      row.forEach((cell, step) => cell.classList.toggle('playhead', step === detail.step))
    )
  );
  render();
};
