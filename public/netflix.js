document.querySelectorAll('input[name="netflix-metric"]').forEach(input => {
  input.addEventListener('change', () => {
    if (!input.checked) return;
    document.querySelectorAll('[data-netflix-panel]').forEach(panel => {
      panel.hidden = panel.dataset.netflixPanel !== input.value;
    });
  });
});
